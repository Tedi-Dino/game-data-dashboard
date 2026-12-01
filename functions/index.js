// functions/index.js — Firebase Cloud Functions
// Steam playtime & achievement sync (AI recommendations run via Firebase AI Logic)

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {logger} = require("firebase-functions");
const {defineSecret} = require("firebase-functions/params");
const fetch = require("node-fetch");
const admin = require("firebase-admin");
const {
  buildSnapshotChanges,
  // Existed and unit-tested but was never wired up, leaving the sync to use a
  // weaker inline check that skipped the `type` guard.
  canLinkSteamItem,
} = require("./steam-playtime.js");
// Matching lives in a dependency-free module so the Spark-plan local runner
// (tools/steam_sync/sync.mjs) produces byte-identical matches.
const {canReceiveSteamPlaytime, shouldFetchAchievements, fuzzyMatch} = require("./steam-sync-core.js");

admin.initializeApp();

// Define secrets
const STEAM_API_KEY = defineSecret("STEAM_API_KEY");

const STEAM_ID = "76561199530798696";

// Admin UIDs — must match js/config/constants.js
const ADMIN_UIDS = ["ZPyHfPGUI4elNvRN2Q30ZqfzT6X2"];

const FUNCTION_LIMITS = {
  steamSync: {cooldownMs: 10 * 60 * 1000, maxPerDay: 12},
};

// Every outbound request gets a ceiling of its own. The function timeout alone
// is not enough: a hung Steam socket would otherwise occupy the single
// instance (maxInstances: 1) until the platform kills it.
const STEAM_TIMEOUT_MS = 20 * 1000;

// `expiresAt` alone changes nothing: Firestore TTL policies are configured in the
// console, not in this repo. Delete expired quota counters here so they do not
// accumulate forever (one document per function per admin per day).
async function purgeExpiredRateLimits(db, olderThanMs = 3 * 24 * 60 * 60 * 1000) {
  const cutoff = admin.firestore.Timestamp.fromMillis(Date.now() - olderThanMs);
  const expired = await db.collection("functionRateLimits")
    .where("expiresAt", "<", cutoff)
    .limit(400)
    .get();
  if (expired.empty) return 0;
  const batch = db.batch();
  expired.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
  return expired.size;
}

async function claimFunctionQuota(name, uid) {
  const limit = FUNCTION_LIMITS[name];
  const nowMillis = Date.now();
  // Reset the daily quota at Asia/Shanghai midnight, matching the scheduled sync
  // timezone. toISOString() would make "today" start at 08:00 local time.
  const dayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(nowMillis));
  const ref = admin.firestore().doc(`functionRateLimits/${name}_${uid}_${dayKey}`);

  const result = await admin.firestore().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.exists ? snapshot.data() : {};
    const lastAllowedMillis = typeof data.lastAllowedAt?.toMillis === "function"
      ? data.lastAllowedAt.toMillis()
      : 0;
    const count = Number(data.count || 0);
    const retryAfterMs = Math.max(0, limit.cooldownMs - (nowMillis - lastAllowedMillis));

    if (retryAfterMs > 0) return {allowed: false, retryAfterMs, reason: "cooldown"};
    if (count >= limit.maxPerDay) return {allowed: false, retryAfterMs: 0, reason: "daily-limit"};

    transaction.set(ref, {
      functionName: name,
      uid,
      dayKey,
      count: count + 1,
      lastAllowedAt: admin.firestore.Timestamp.fromMillis(nowMillis),
      expiresAt: admin.firestore.Timestamp.fromMillis(nowMillis + 3 * 24 * 60 * 60 * 1000),
    }, {merge: true});
    return {allowed: true};
  });

  if (!result.allowed) {
    const message = result.reason === "daily-limit"
      ? "今日调用次数已达上限，请明天再试。"
      : `请求过于频繁，请在${Math.ceil(result.retryAfterMs / 1000)}秒后重试。`;
    throw new HttpsError("resource-exhausted", message, {
      reason: result.reason,
      retryAfterSeconds: Math.ceil(result.retryAfterMs / 1000),
    });
  }
}

// ============================================================
// Steam Sync — Playtime + Achievements
// (name matching lives in ./steam-sync-core.js, shared with the local runner)
// ============================================================

async function fetchGameAchievements(apiKey, appId) {
  const url = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${apiKey}&steamid=${STEAM_ID}&appid=${appId}&format=json`;
  const response = await fetch(url, {timeout: STEAM_TIMEOUT_MS});
  if (!response.ok) return null;
  const data = await response.json();
  const stats = data?.playerstats;
  if (!stats || !stats.achievements || stats.achievements.length === 0) return null;
  return stats.achievements;
}

/**
 * Run async tasks with a concurrency limit.
 * @param {Array} items - Items to process
 * @param {Function} fn - Async function(item) => result
 * @param {number} concurrency - Max parallel tasks
 * @returns {Promise<Array>} - Results in same order as items
 */
async function parallelLimit(items, fn, concurrency = 5) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const i = nextIndex++;
      try {
        results[i] = await fn(items[i]);
      } catch (err) {
        results[i] = {error: err};
      }
    }
  }

  const workers = Array.from({length: Math.min(concurrency, items.length)}, () => worker());
  await Promise.all(workers);
  return results;
}

async function fetchOwnedSteamGames(apiKey) {
  const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${apiKey}&steamid=${STEAM_ID}&include_appinfo=1&include_played_free_games=1&format=json`;
  const response = await fetch(url, {timeout: STEAM_TIMEOUT_MS});

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Steam API 返回错误 (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const steamGames = data?.response?.games;

  if (!steamGames || steamGames.length === 0) {
    throw new Error("Steam个人资料为私密状态或无游戏数据。请在Steam设置中将游戏详情设为公开。");
  }
  return steamGames.map((game) => ({
    appid: Number(game.appid),
    name: game.name || String(game.appid),
    playtime_forever: Math.max(0, Math.floor(Number(game.playtime_forever) || 0)),
  }));
}

const makeRunId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

async function claimSteamPlaytimeLock(db, runId) {
  const lockRef = db.doc("metadata/steamPlaytimeLock");
  const now = admin.firestore.Timestamp.now();
  const expiresAt = admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000);
  return db.runTransaction(async (transaction) => {
    const lockSnap = await transaction.get(lockRef);
    const lock = lockSnap.exists ? lockSnap.data() : null;
    const expiresMillis = typeof lock?.expiresAt?.toMillis === "function"
      ? lock.expiresAt.toMillis()
      : Number(lock?.expiresAt || 0);
    if (expiresMillis > now.toMillis()) return false;
    transaction.set(lockRef, {runId, startedAt: now, expiresAt});
    return true;
  });
}

async function releaseSteamPlaytimeLock(db, runId) {
  const lockRef = db.doc("metadata/steamPlaytimeLock");
  await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(lockRef);
    if (snap.exists && snap.data()?.runId === runId) transaction.delete(lockRef);
  });
}

async function commitBatchOperations(db, operations) {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    operations.slice(i, i + BATCH_LIMIT).forEach((operation) => operation(batch));
    await batch.commit();
  }
}

async function collectSteamPlaytimeSnapshot(apiKey, trigger = "manual", steamGames = null) {
  const db = admin.firestore();
  const runId = makeRunId();
  const acquired = await claimSteamPlaytimeLock(db, runId);
  if (!acquired) return {skipped: "already-running"};

  const trackingRef = db.doc("metadata/steamPlaytimeTracking");
  const observedAt = admin.firestore.Timestamp.now();
  try {
    const games = steamGames || await fetchOwnedSteamGames(apiKey);
    const trackingSnap = await trackingRef.get();
    const tracking = trackingSnap.exists ? trackingSnap.data() : {};
    const trackingInitialized = Boolean(tracking.initializedAt);
    const stateRefs = new Map();
    // One collection read instead of one document read per game — the Admin SDK
    // bypasses security rules, so there is no reason to fan out here.
    const stateSnaps = await db.collection("steamPlaytimeState").get();
    stateSnaps.forEach((snap) => { if (snap.exists) stateRefs.set(snap.id, snap.data()); });
    const changes = buildSnapshotChanges({games, states: stateRefs, trackingInitialized, observedAt});
    const operations = [];

    changes.stateChanges.forEach((state) => {
      operations.push((batch) => batch.set(db.doc(`steamPlaytimeState/${state.appId}`), state));
    });

    if (trackingInitialized && changes.month && Object.keys(changes.monthDeltas).length > 0) {
      const monthRef = db.doc(`steamPlaytimeMonths/${changes.month}`);
      const monthSnap = await monthRef.get();
      const existingMonth = monthSnap.exists ? monthSnap.data() : {};
      const minutesByApp = {...(existingMonth.minutesByApp || {})};
      if (!existingMonth.minutesByApp && monthSnap.exists) {
        const appSnapshot = await monthRef.collection("apps").get();
        appSnapshot.docs.forEach((appDoc) => {
          minutesByApp[appDoc.id] = Number(appDoc.data()?.minutes || 0);
        });
      }
      Object.entries(changes.monthDeltas).forEach(([appId, minutes]) => {
        minutesByApp[appId] = (minutesByApp[appId] || 0) + minutes;
      });
      const serializedSize = Buffer.byteLength(JSON.stringify(minutesByApp), "utf8");
      if (serializedSize < 750 * 1024) {
        const trackedTotalMinutes = Object.values(minutesByApp).reduce((sum, value) => sum + Number(value || 0), 0);
        operations.push((batch) => batch.set(monthRef, {
          month: changes.month,
          minutesByApp,
          trackedTotalMinutes,
          firstObservedAt: existingMonth.firstObservedAt || observedAt,
          lastObservedAt: observedAt,
          updatedAt: observedAt,
        }, {merge: true}));
      } else {
        logger.warn(`Steam month ${changes.month} is near Firestore size limit; using app subcollection`);
        const existingAppIds = Object.keys(minutesByApp);
        const trackedTotalMinutes = existingAppIds.reduce((sum, appId) => sum + Number(minutesByApp[appId] || 0), 0);
        operations.push((batch) => batch.set(monthRef, {
          month: changes.month,
          minutesByApp: admin.firestore.FieldValue.delete(),
          trackedTotalMinutes,
          firstObservedAt: existingMonth.firstObservedAt || observedAt,
          lastObservedAt: observedAt,
          updatedAt: observedAt,
        }, {merge: true}));
        existingAppIds.forEach((appId) => {
          operations.push((batch) => batch.set(db.doc(`steamPlaytimeMonths/${changes.month}/apps/${appId}`), {
            appId: Number(appId),
            minutes: minutesByApp[appId],
            updatedAt: observedAt,
          }, {merge: true}));
        });
      }
    }

    const metadata = {
      schemaVersion: 1,
      lastCompletedAt: observedAt,
      lastRunId: runId,
      coverage: trackingInitialized ? "active" : "partial-first-month",
      lastError: changes.anomalies.length ? `${changes.anomalies.length} Steam累计时长下降异常` : null,
      lastTrigger: trigger,
    };
    if (!trackingInitialized) metadata.initializedAt = observedAt;
    operations.push((batch) => batch.set(trackingRef, metadata, {merge: true}));
    await commitBatchOperations(db, operations);
    changes.anomalies.forEach((anomaly) => logger.warn("Steam playtime counter decreased", anomaly));
    return {
      runId,
      baseline: !trackingInitialized,
      sampledGames: games.length,
      month: changes.month,
      trackedMinutes: Object.values(changes.monthDeltas).reduce((sum, value) => sum + value, 0),
      anomalies: changes.anomalies.length,
    };
  } catch (error) {
    await trackingRef.set({schemaVersion: 1, lastError: error.message, lastRunId: runId}, {merge: true}).catch(() => {});
    throw error;
  } finally {
    await releaseSteamPlaytimeLock(db, runId).catch((error) => logger.warn("Failed to release Steam playtime lock", error));
  }
}

async function syncSteamItemsAndAchievements(apiKey, steamGames) {
  const db = admin.firestore();

  logger.info(`Steam API returned ${steamGames.length} games`);

  // 2. Read all items from Firestore
  const snapshot = await db.collection("items").get();
  const allItems = snapshot.docs.map(doc => ({fb_id: doc.id, ...doc.data()}));

  // Only items that may legitimately carry Steam playtime enter matching. Without
  // this, dramas/hardware get bound by Levenshtein and have their derived
  // playTime (episodeCount x episodeDuration) overwritten by Steam minutes.
  const existingItems = allItems.filter(canLinkSteamItem);

  // 3. Fuzzy match
  const {matched, unmatched} = fuzzyMatch(steamGames, existingItems);

  // 4. Fetch achievement data concurrently (with rate limit)
  //    Steam Web API allows ~100 requests per minute; use concurrency=5 to stay safe
  const itemsByFbId = new Map(allItems.map((it) => [it.fb_id, it]));
  const entries = [...matched.entries()];
  const achievementTargets = entries
    .map(([fbId, info]) => ({fbId, info, item: itemsByFbId.get(fbId)}))
    .filter(({item, info}) => shouldFetchAchievements(item, info));

  const achievementResults = await parallelLimit(
    achievementTargets,
    async ({fbId, info}) => {
      try {
        const achievements = await fetchGameAchievements(apiKey, info.app_id);
        return {fbId, achievements};
      } catch (err) {
        logger.warn(`Achievement fetch failed for appid ${info.app_id}: ${err.message}`);
        return {fbId, achievements: null, error: err.message};
      }
    },
    5 // concurrency limit — 5 parallel requests to avoid Steam API rate limits
  );

  // Build a lookup map: fbId => achievement result
  const achievementMap = new Map();
  for (const r of achievementResults) {
    achievementMap.set(r.fbId, r.achievements);
  }

  // 5. Batch update matched items (only items with actual field changes)
  let updated = 0;
  let achievementsChecked = 0;
  let fullyCompletedCount = 0;
  const pendingWrites = [];

  for (const [fbId, info] of entries) {
    const item = itemsByFbId.get(fbId);
    const steamPlaytimeHours = Math.round(info.playtime_minutes / 60 * 100) / 100;
    const updateData = {};
    let hasChange = false;

    if (item?.steam_app_id !== info.app_id) {
      updateData.steam_app_id = info.app_id;
      hasChange = true;
    }

    // Only write playTime for items allowed to receive Steam data. The matched
    // set is already filtered upstream; this keeps the write itself guarded
    // even for rows that already carry a stale steam_app_id.
    if (canReceiveSteamPlaytime(item) && steamPlaytimeHours > (item.playTime || 0)) {
      updateData.playTime = steamPlaytimeHours;
      updated++;
      hasChange = true;
    }

    // Apply pre-fetched achievement data
    const achievements = achievementMap.get(fbId);
    let effectiveFullyCompleted = item?.fullyCompleted === true;
    if (achievements !== null && achievements !== undefined) {
      achievementsChecked++;
      const allAchieved = achievements.length > 0 && achievements.every(a => a.achieved === 1);
      effectiveFullyCompleted = allAchieved;
      if (item?.fullyCompleted !== allAchieved) {
        updateData.fullyCompleted = allAchieved;
        hasChange = true;
      }
    }
    if (effectiveFullyCompleted) fullyCompletedCount++;

    if (hasChange) {
      updateData.steam_app_id = info.app_id;
      updateData.steam_last_sync = admin.firestore.FieldValue.serverTimestamp();
      pendingWrites.push({fbId, updateData});
    }
  }

  const BATCH_LIMIT = 400;
  for (let i = 0; i < pendingWrites.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    const chunk = pendingWrites.slice(i, i + BATCH_LIMIT);
    for (const {fbId, updateData} of chunk) {
      batch.set(db.doc(`items/${fbId}`), updateData, {merge: true});
    }
    await batch.commit();
  }

  // 6. Write sync metadata
  const unmatchedTop = unmatched.slice(0, 50);
  await db.doc("metadata/steamSync").set({
    lastSyncTime: admin.firestore.FieldValue.serverTimestamp(),
    matchedCount: matched.size,
    unmatchedCount: unmatched.length,
    unmatchedGames: unmatchedTop,
    achievementsChecked: achievementsChecked,
    fullyCompletedCount: fullyCompletedCount,
  }, {merge: true});

  logger.info(`Steam sync complete: matched=${matched.size}, updated=${updated}, unmatched=${unmatched.length}, achievements=${achievementsChecked}, fullyCompleted=${fullyCompletedCount}`);

  return {matched: matched.size, updated, unmatched: unmatchedTop, achievementsChecked, fullyCompletedCount};
}

async function performSteamSync(apiKey, trigger = "manual") {
  const steamGames = await fetchOwnedSteamGames(apiKey);
  const playtime = await collectSteamPlaytimeSnapshot(apiKey, trigger, steamGames);
  if (playtime.skipped) return playtime;
  const items = await syncSteamItemsAndAchievements(apiKey, steamGames);
  return {...items, playtime};
}

exports.syncSteamData = onCall({
  secrets: [STEAM_API_KEY],
  timeoutSeconds: 300,
  maxInstances: 1,
  concurrency: 1,
  // Enforce App Check with replay protection on Blaze (`main`).
  enforceAppCheck: true,
  consumeAppCheckToken: true,
}, async (request) => {
  // Admin-only access
  if (!request.auth || !ADMIN_UIDS.includes(request.auth.uid)) {
    throw new HttpsError("permission-denied", "只有管理员才能同步Steam数据。");
  }
  await claimFunctionQuota("steamSync", request.auth.uid);

  const apiKey = STEAM_API_KEY.value();
  if (!apiKey) {
    logger.error("STEAM_API_KEY secret is not set");
    return {error: "STEAM_API_KEY 未配置。请在 Firebase 中设置此密钥: firebase functions:secrets:set STEAM_API_KEY"};
  }

  try {
    const result = await performSteamSync(apiKey, "manual");
    return result;
  } catch (error) {
    logger.error("Error calling syncSteamData:", error.message, error.stack);
    return {error: `Steam同步失败: ${error.message}`};
  }
});

exports.scheduledSteamSync = onSchedule(
    {
      schedule: "0 4 */2 * *",
      timeZone: "Asia/Shanghai",
      secrets: [STEAM_API_KEY],
      timeoutSeconds: 300,
      maxInstances: 1,
      concurrency: 1,
    },
    async () => {
      const apiKey = STEAM_API_KEY.value();
      if (!apiKey) {
        logger.error("STEAM_API_KEY secret is not set");
        return;
      }
      try {
        await performSteamSync(apiKey, "scheduled");
      } catch (error) {
        logger.error("Scheduled Steam sync failed:", error.message);
      }

      try {
        const removed = await purgeExpiredRateLimits(admin.firestore());
        if (removed > 0) logger.info(`Purged ${removed} expired functionRateLimits documents`);
      } catch (error) {
        // Never let housekeeping fail the scheduled run
        logger.warn("functionRateLimits purge failed:", error.message);
      }
    },
);
