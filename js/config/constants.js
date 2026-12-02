// Admin UIDs that have write access
export const ADMIN_UIDS = ['ZPyHfPGUI4elNvRN2Q30ZqfzT6X2'];

// Firebase plan feature switches — Blaze (paid-tier) is the primary branch (`main`),
// while `free-tier` (Spark) is kept as the fallback branch (see docs/free-tier-plan.md).
// AI recommendations now call Firebase AI Logic (`gemini-4-hydrogen`) directly
// from the browser on both Blaze and Spark, protected by Auth + App Check.
//   Blaze (main / paid-tier): {STEAM_SYNC: true, SCHEDULED_SYNC: true, APP_CHECK: true}
//   Spark (free-tier):        {STEAM_SYNC: false, SCHEDULED_SYNC: false, APP_CHECK: false}
export const FEATURES = {
    // Manual Steam sync via the `syncSteamData` Cloud Function.
    STEAM_SYNC: true,
    // Every-2-days 04:00 `scheduledSteamSync` run by Cloud Scheduler (`0 4 */2 * *`).
    // Requires STEAM_SYNC: without Cloud Functions there is nothing to schedule.
    SCHEDULED_SYNC: true,
    // App Check (reCAPTCHA Enterprise). Enabled on Blaze (`main`), requiring
    // access to www.google.com/recaptcha. Keep false on `free-tier` (Spark) or
    // when mainland networks cannot reach Google reCAPTCHA.
    APP_CHECK: true,
};

// Guard against a half-flipped config (e.g. enabling the schedule while the
// callable stays off), which would silently skip every sync.
if (FEATURES.SCHEDULED_SYNC && !FEATURES.STEAM_SYNC) {
    throw new Error('FEATURES.SCHEDULED_SYNC requires FEATURES.STEAM_SYNC');
}

// Unified platform metadata table — single source of truth for all platform
// mappings below. Adding a new platform only requires one entry here.
// Fields:
//   type:       item.type value
//   label:      display label (TYPE_MAP value)
//   costLabel:  label for cost charts
//   costTypes:  item.type(s) included in this cost group
//   timeLabel:  label for time charts (null = exclude from time chart)
//   timeTypes:  item.type(s) included in this time group
//   colorKey:   key into PLATFORM_COLORS
//   isHardware: true if hardware category
// NOTE: previously some labels here were written as \uXXXX escapes on the very
// same lines that used literal UTF-8 — a tool artifact that made the "single
// source of truth" the least readable file in the repo. All literals now.
export const PLATFORM_META = [
    { type: 'hardware', label: '硬件', costLabel: '硬件设备', costTypes: ['hardware'], timeLabel: null, timeTypes: [], trendKey: 'hardware', trendLabel: '硬件', colorKey: 'hardware', isHardware: true },
    { type: 'physical', label: 'Switch 实体', costLabel: 'Switch 实体', costTypes: ['physical'], timeLabel: 'Switch', timeTypes: ['physical', 'digital'], trendKey: 'switch_physical', trendLabel: 'Switch 实体', colorKey: 'switch_physical' },
    { type: 'digital', label: 'Switch 数字', costLabel: 'Switch 数字', costTypes: ['digital'], timeLabel: 'Switch', timeTypes: ['physical', 'digital'], trendKey: 'switch_digital', trendLabel: 'Switch 数字', colorKey: 'switch_digital' },
    { type: 'steam', label: 'Steam', costLabel: 'Steam 游戏', costTypes: ['steam'], timeLabel: 'Steam', timeTypes: ['steam'], trendKey: 'steam', trendLabel: 'Steam', colorKey: 'steam' },
    { type: 'epic', label: 'Epic', costLabel: 'Epic 游戏', costTypes: ['epic'], timeLabel: 'Epic', timeTypes: ['epic'], trendKey: 'epic', trendLabel: 'Epic', colorKey: 'epic' },
    { type: 'ubi', label: 'Uplay', costLabel: 'Uplay 游戏', costTypes: ['ubi'], timeLabel: 'Uplay', timeTypes: ['ubi'], trendKey: 'ubi', trendLabel: 'Uplay', colorKey: 'ubi' },
    { type: 'gog', label: 'GOG', costLabel: 'GOG 游戏', costTypes: ['gog'], timeLabel: 'GOG', timeTypes: ['gog'], trendKey: 'gog', trendLabel: 'GOG', colorKey: 'gog' },
    { type: 'ps', label: 'PlayStation', costLabel: 'PlayStation 游戏', costTypes: ['ps'], timeLabel: 'PlayStation', timeTypes: ['ps'], trendKey: 'ps', trendLabel: 'PlayStation', colorKey: 'ps' },
    { type: 'xbox', label: 'Xbox/MS Store', costLabel: 'Xbox/MS 游戏', costTypes: ['xbox', 'ms'], timeLabel: 'Xbox/MS', timeTypes: ['xbox', 'ms'], trendKey: 'xbox', trendLabel: 'Xbox/MS', colorKey: 'xbox' },
    { type: 'ms', label: 'Xbox/MS Store', costLabel: 'Xbox/MS 游戏', costTypes: ['xbox', 'ms'], timeLabel: 'Xbox/MS', timeTypes: ['xbox', 'ms'], trendKey: 'xbox', trendLabel: 'Xbox/MS', colorKey: 'ms' },
    { type: 'appstore', label: 'App Store', costLabel: 'App Store 游戏', costTypes: ['appstore'], timeLabel: 'App Store', timeTypes: ['appstore'], trendKey: 'appstore', trendLabel: 'App Store', colorKey: 'appstore' },
    { type: 'googleplay', label: 'Google Play', costLabel: 'Google Play 游戏', costTypes: ['googleplay'], timeLabel: 'Google Play', timeTypes: ['googleplay'], trendKey: 'googleplay', trendLabel: 'Google Play', colorKey: 'googleplay' },
    { type: 'emulator', label: '模拟器', costLabel: '模拟器游戏', costTypes: ['emulator'], timeLabel: '模拟器', timeTypes: ['emulator'], trendKey: 'emulator', trendLabel: '模拟器', colorKey: 'emulator' },
    { type: 'other', label: 'Other', costLabel: 'Other 游戏', costTypes: ['other'], timeLabel: 'Other', timeTypes: ['other'], trendKey: 'other', trendLabel: 'Other', colorKey: 'other' },
    { type: 'drama', label: '剧', costLabel: '剧', costTypes: ['drama'], timeLabel: '剧', timeTypes: ['drama'], trendKey: 'drama', trendLabel: '剧', colorKey: 'drama' },
];

// Thin helper: get all unique entries for a given field (for derived maps)
const uniqueBy = (arr, key) => {
    const seen = new Set();
    return arr.filter(item => {
        const val = item[key];
        if (seen.has(val)) return false;
        seen.add(val);
        return true;
    });
};

// TYPE_MAP — display label per item.type (unchanged)
export const TYPE_MAP = Object.fromEntries(PLATFORM_META.map(p => [p.type, p.label]));

// COST_TYPE_MAP — cost chart grouping label -> types
export const COST_TYPE_MAP = Object.fromEntries(
    uniqueBy(PLATFORM_META.filter(p => p.costLabel), 'costLabel')
        .map(p => [p.costLabel, p.costTypes])
);

// COST_COLOR_MAP — cost chart label -> color key
export const COST_COLOR_MAP = Object.fromEntries(
    uniqueBy(PLATFORM_META.filter(p => p.costLabel), 'costLabel')
        .map(p => [p.costLabel, p.colorKey])
);

// TIME_TYPE_MAP — time chart grouping label -> types
export const TIME_TYPE_MAP = Object.fromEntries(
    uniqueBy(PLATFORM_META.filter(p => p.timeLabel), 'timeLabel')
        .map(p => [p.timeLabel, p.timeTypes])
);

// TIME_COLOR_MAP — time chart label -> color key
export const TIME_COLOR_MAP = Object.fromEntries(
    uniqueBy(PLATFORM_META.filter(p => p.timeLabel), 'timeLabel')
        .map(p => [p.timeLabel, p.colorKey])
);


// FROM_MAP (values unchanged — previously written as \uXXXX escapes)
export const FROM_MAP = {
    purchase: '购买', free: '免费', friend: '赠送', subscription: '订阅'
};

// STATUS_MAP (values unchanged)
export const STATUS_MAP = {
    playing: '进行中', backlog: '待玩', passed: '已完成',
    abandoned: '已放弃', empty: '空'
};

// Unified status metadata for highlights bar, tags, and drama display labels
export const STATUS_META = [
    { key: 'playing', label: '进行中', dramaLabel: '在追', color: '#52c41a' },
    { key: 'passed', label: '已通关', dramaLabel: '已看完', color: '#1677ff' },
    { key: 'backlog', label: '待玩', dramaLabel: '待看', color: '#faad14' },
    { key: 'abandoned', label: '已放弃', dramaLabel: '弃剧', color: '#ff4d4f' },
];

export const DRAMA_STATUS_MAP = Object.fromEntries(
    STATUS_META.map((s) => [s.key, s.dramaLabel]).concat([['empty', '空']])
);

// Central Ant Design 5 / AntV BI chart palette
export const ANTD_CHART_COLORS = {
    primary: '#1677ff',
    primaryFill: 'rgba(22, 119, 255, 0.08)',
    cyan: '#13c2c2',
    green: '#52c41a',
    gold: '#faad14',
    purple: '#722ed1',
    magenta: '#eb2f96',
    orange: '#fa8c16',
    geekblue: '#2f54eb',
    red: '#ff4d4f',
    neutral: '#bfbfbf',
    genrePalette: [
        '#1677ff', '#13c2c2', '#52c41a', '#faad14', '#722ed1',
        '#eb2f96', '#fa8c16', '#2f54eb', '#08979c', '#a0d911',
    ],
};

// PLATFORM_COLORS (Ant Design 5 / AntV BI qualitative palette)
export const PLATFORM_COLORS = {
    hardware: '#8c8c8c',
    switch_physical: '#ff4d4f',
    switch_digital: '#fa8c16',
    steam: '#1677ff',
    epic: '#595959',
    ubi: '#722ed1',
    gog: '#eb2f96',
    ps: '#2f54eb',
    xbox: '#52c41a',
    ms: '#52c41a',
    appstore: '#13c2c2',
    googleplay: '#73d13d',
    emulator: '#faad14',
    other: '#bfbfbf',
    drama: '#f759ab'
};

// --- Per-type lookups -------------------------------------------------------
// These replace the label maps that used to be duplicated inside each chart
// module (COST_LABELS / TIME_LABELS / PLATFORM_MAP / typeToKey). Charts import
// them, so adding a platform now only requires editing PLATFORM_META above.
// Declared after PLATFORM_COLORS because TREND_PLATFORM_KEYS dereferences it.
export const COST_LABEL_BY_TYPE = Object.fromEntries(
    PLATFORM_META.filter(p => p.costLabel).map(p => [p.type, p.costLabel])
);

export const TIME_LABEL_BY_TYPE = Object.fromEntries(
    PLATFORM_META.filter(p => p.timeLabel).map(p => [p.type, p.timeLabel])
);

// Monthly trend buckets are finer-grained than the cost/time charts (Switch
// physical and digital are separate series), hence their own key per type.
export const TREND_KEY_BY_TYPE = Object.fromEntries(
    PLATFORM_META.filter(p => p.trendKey).map(p => [p.type, p.trendKey])
);

// [{ label, key, color }] for the stacked platform bars, derived once.
export const TREND_PLATFORM_KEYS = uniqueBy(PLATFORM_META.filter(p => p.trendKey), 'trendKey')
    .map(p => ({ label: p.trendLabel, key: p.trendKey, color: PLATFORM_COLORS[p.colorKey] }));

// Zero-filled template for one month of trend data (plus the playtime series).
export const DEFAULT_TREND = Object.fromEntries(
    TREND_PLATFORM_KEYS.map(({ key }) => [key, 0]).concat([['playtime', 0], ['dramaPlaytime', 0]])
);
