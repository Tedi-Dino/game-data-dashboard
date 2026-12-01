import { httpsCallable } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js';
import { doc, onSnapshot } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { functions, db } from '../config/firebase.js';
import { FEATURES } from '../config/constants.js';

// Track the metadata listener for cleanup
let steamMetadataUnsubscribe = null;

/**
 * Whether this build can trigger Steam sync from the browser.
 * False on the Spark plan, where Cloud Functions cannot be deployed.
 */
export const isSteamSyncAvailable = () => FEATURES.STEAM_SYNC === true;

/**
 * Trigger a Steam data sync via Cloud Function.
 * @returns {{ matched?: number, updated?: number, unmatched?: Array, error?: string }}
 */
export const triggerSteamSync = async () => {
    if (!isSteamSyncAvailable()) {
        return { error: '当前为 Firebase 免费套餐，无法从浏览器触发同步。请在本机运行 tools/steam_sync/sync.mjs。' };
    }
    try {
        const fn = httpsCallable(functions, 'syncSteamData', { limitedUseAppCheckTokens: FEATURES.APP_CHECK });
        const result = await fn();
        const data = result?.data;
        if (!data) return { error: 'Steam同步返回了空响应。' };
        if (data.error) return { error: data.error };
        return data;
    } catch (error) {
        let msg = 'Steam同步失败。';
        if (FEATURES.APP_CHECK && ['functions/failed-precondition', 'failed-precondition', 'functions/unauthenticated', 'unauthenticated'].includes(error?.code)) {
            msg = 'Steam同步失败：人机验证（App Check）未通过，请确认网络可访问 Google reCAPTCHA 后刷新重试。';
        } else if (error.code === 'unavailable') msg = '无法连接到服务器。';
        else if (error.message) msg = `Steam同步失败: ${error.message}`;
        return { error: msg };
    }
};

/**
 * Listen to Steam sync metadata changes in Firestore.
 * @param {(data: object|null) => void} onUpdate
 * @returns {() => void} unsubscribe function
 */
export const setupSteamSyncMetadataListener = (onUpdate) => {
    // Clean up previous listener if any
    if (steamMetadataUnsubscribe) {
        steamMetadataUnsubscribe();
        steamMetadataUnsubscribe = null;
    }

    if (!db) {
        console.error('Firestore db not initialized for Steam metadata listener');
        return () => {};
    }

    const ref = doc(db, 'metadata', 'steamSync');
    steamMetadataUnsubscribe = onSnapshot(ref, (snap) => {
        onUpdate(snap.exists() ? snap.data() : null);
    }, (error) => {
        console.error('Error fetching Steam sync metadata:', error);
        onUpdate(null);
    });

    return steamMetadataUnsubscribe;
};
