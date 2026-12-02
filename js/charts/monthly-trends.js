import { items, steamPlaytimeMonths, steamPlaytimeStates, steamPlaytimeTracking } from '../core/state.js';
import { PLATFORM_COLORS, DEFAULT_TREND, TREND_PLATFORM_KEYS, TREND_KEY_BY_TYPE, ANTD_CHART_COLORS } from '../config/constants.js';
import { formatCurrency, normalizeMonth, renderStars, escapeHTML, getStartDate, netCost, isUnsoldPhysical, parseLocalDateOnly } from '../core/utils.js';
import { createExternalTooltip, renderOrUpdateChart, setChartEmptyState } from './setup.js';


// Parse any date-like value. Date-only strings ('YYYY-MM-DD') must be read as
// LOCAL midnight — `new Date('YYYY-MM-DD')` is specified as UTC midnight, which
// shifts every stored date by the UTC offset and skews month attribution.
const asDate = (value) => {
    if (!value) return null;
    if (typeof value.toDate === 'function') return value.toDate();
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const localDate = parseLocalDateOnly(String(value).replace(/\//g, '-').split('T')[0]);
    if (localDate) return localDate;
    const date = new Date(String(value).replace(/\//g, '-'));
    return Number.isNaN(date.getTime()) ? null : date;
};

const toLocalMidnight = (date) => {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

export const calcAmortizedPlaytime = (totalHours, startDate, endDate, monthStart, monthEnd) => {
    const start = toLocalMidnight(asDate(startDate));
    const end = toLocalMidnight(asDate(endDate));
    const mStart = toLocalMidnight(asDate(monthStart));
    const mEnd = toLocalMidnight(asDate(monthEnd));
    if (!Number.isFinite(totalHours) || totalHours <= 0 || !start || !end || !mStart || !mEnd || start > end) return 0;
    if (!(start <= mEnd && end >= mStart)) return 0;
    const dayMs = 1000 * 60 * 60 * 24;
    const totalDays = Math.max(1, Math.round((end - start) / dayMs) + 1);
    const effectiveStart = start > mStart ? start : mStart;
    const effectiveEnd = end < mEnd ? end : mEnd;
    const days = Math.round((effectiveEnd - effectiveStart) / dayMs) + 1;
    return (totalHours / totalDays) * days;
};

const getTrackedState = (item) => {
    if (item.type === 'hardware' || item.type === 'drama' || item.steam_override === false || item.steam_app_id == null) return null;
    // `steam_app_id == null` already returned above, so this is never the null branch.
    return item.steam_app_id;
};

const getHistoryEndDate = (item, state) => {
    if (state?.firstSeenMode === 'new-after-tracking') return null;
    const initialDate = asDate(state?.initialObservedAt);
    const passDate = item.passDate ? asDate(item.passDate) : null;
    if (initialDate && passDate && passDate < initialDate) return passDate;
    return initialDate;
};

const getItemMonthlyPlaytime = (item, monthStart, monthEnd, monthKey) => {
    if (item.type === 'hardware') return {total: 0, tracked: 0, estimated: 0, source: 'local'};
    const appId = getTrackedState(item);
    const state = appId == null ? null : (steamPlaytimeStates.get(String(appId)) || null);
    if (appId != null && state) {
        const historyEnd = getHistoryEndDate(item, state);
        const historical = historyEnd
            ? calcAmortizedPlaytime((state.initialTotalMinutes || 0) / 60, getStartDate(item), historyEnd, monthStart, monthEnd)
            : 0;
        const monthData = steamPlaytimeMonths.get(monthKey);
        const tracked = Number(monthData?.minutesByApp?.[String(appId)] || monthData?.minutesByApp?.[appId] || 0) / 60;
        return {total: historical + tracked, tracked, estimated: historical, source: 'steam'};
    }
    if (!item.playTime || item.playTime <= 0 || !getStartDate(item)) return {total: 0, tracked: 0, estimated: 0, source: 'local'};
    const endDate = (item.status === 'passed' && item.passDate) ? item.passDate : new Date();
    const local = calcAmortizedPlaytime(item.playTime, getStartDate(item), endDate, monthStart, monthEnd);
    return {total: local, tracked: 0, estimated: local, source: 'local'};
};

export const buildTrends = (currentItems) => {
    const trends = {};
    const allMonths = new Set();

    // Map item.type to trend key — derived from PLATFORM_META
    const typeToKey = TREND_KEY_BY_TYPE;

    const stateByAppId = steamPlaytimeStates;

    // Include all tracked Steam minutes in the main line, including apps not yet bound to an item.
    steamPlaytimeMonths.forEach((monthData, month) => {
        allMonths.add(month);
        if (!trends[month]) trends[month] = { ...DEFAULT_TREND };
        const minutes = monthData?.minutesByApp || {};
        trends[month].playtime += Object.values(minutes).reduce((sum, value) => sum + Number(value || 0), 0) / 60;
    });

    currentItems.forEach(item => {
        const key = typeToKey[item.type] || item.type;

        // --- Cost processing ---
        // Purchase cost in the purchase month
        if (item.purchaseDate) {
            const purchaseMonth = normalizeMonth(item.purchaseDate);
            if (purchaseMonth) {
                allMonths.add(purchaseMonth);
                if (!trends[purchaseMonth]) trends[purchaseMonth] = { ...DEFAULT_TREND };
                const cost = isUnsoldPhysical(item) ? netCost(item) : (item.purchasePrice || 0);
                if (cost > 0 && trends[purchaseMonth][key] !== undefined) {
                    trends[purchaseMonth][key] += cost;
                }
            }
        }

        // Sell revenue in the sell month (reduces cost, can make month negative)
        if (item.sellDate) {
            const sellMonth = normalizeMonth(item.sellDate);
            if (sellMonth) {
                allMonths.add(sellMonth);
                if (!trends[sellMonth]) trends[sellMonth] = { ...DEFAULT_TREND };
                const revenue = item.sellPrice || 0;
                if (revenue > 0 && trends[sellMonth][key] !== undefined) {
                    trends[sellMonth][key] -= revenue;
                }
            }
        }

        // --- Playtime processing ---
        if (item.type !== 'hardware' && (((item.playTime || 0) > 0 && getStartDate(item)) || getTrackedState(item))) {
            const isDrama = item.type === 'drama';
            const playtimeKey = isDrama ? 'dramaPlaytime' : 'playtime';
            const appId = getTrackedState(item);
            const state = appId == null ? null : stateByAppId.get(String(appId));
            const effectiveItem = item;
            const startDay = toLocalMidnight(asDate(getStartDate(effectiveItem)));
            const endDay = toLocalMidnight(state ? getHistoryEndDate(effectiveItem, state) : ((item.status === 'passed' && item.passDate) ? asDate(item.passDate) : new Date()));
            const totalHours = state ? (state.initialTotalMinutes || 0) / 60 : item.playTime;
            if (startDay && endDay && startDay <= endDay && totalHours > 0) {
                let year = startDay.getFullYear();
                let month = startDay.getMonth();
                while (new Date(year, month, 1) <= endDay) {
                    const monthStart = new Date(year, month, 1);
                    const monthEnd = new Date(year, month + 1, 0);
                    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
                    const amount = calcAmortizedPlaytime(totalHours, startDay, endDay, monthStart, monthEnd);
                    if (amount > 0) {
                        allMonths.add(monthStr);
                        if (!trends[monthStr]) trends[monthStr] = { ...DEFAULT_TREND };
                        // Steam monthly increments are added from the aggregate collection above.
                        trends[monthStr][playtimeKey] += amount;
                    }
                    month += 1;
                    if (month > 11) { month = 0; year += 1; }
                }
            }
        }
    });

    return { trends, allMonths };
};

/**
 * Compute playtime amortized across days that fall within the given month bounds.
 * The window starts at getStartDate(item) — i.e. `startDate` when set, falling
 * back to `purchaseDate` — and ends at `passDate` (passed items) or today
 * (in-progress items).
 * Returns the portion (in hours) attributable to [monthStart, monthEnd].
 *
 * Thin pass-through to getItemMonthlyPlaytime; kept so the tooltip formatter has
 * a stable name to call.
 */
const calcMonthlyPlaytime = (item, monthStart, monthEnd, monthKey) =>
    getItemMonthlyPlaytime(item, monthStart, monthEnd, monthKey);

let monthlyRange = 'all'; // '12m' | '24m' | 'all'

export const getMonthlyRange = () => monthlyRange;
export const setMonthlyRange = (range) => {
    monthlyRange = (range === '12m' || range === '24m') ? range : 'all';
};

export const renderMonthlyTrendsChart = (isFullscreen = false) => {
    const canvasId = isFullscreen ? 'monthly-trends-chart-fullscreen' : 'monthly-trends-chart';
    const chartKey = isFullscreen ? 'monthlyTrendsFullscreen' : 'monthlyTrends';

    const excludeHardware = document.getElementById('exclude-hardware-checkbox')?.checked ?? false;
    const currentItems = excludeHardware ? items.filter(i => i.type !== 'hardware') : items;

    const { trends, allMonths } = buildTrends(currentItems);
    const fullMonths = Array.from(allMonths).sort();
    const sortedMonths = isFullscreen || monthlyRange === 'all'
        ? fullMonths
        : fullMonths.slice(monthlyRange === '12m' ? -12 : -24);

    // Platform datasets (stacked bars)
    const platformDatasets = TREND_PLATFORM_KEYS
        .filter(({ key }) => {
            const hasData = sortedMonths.some(m => (trends[m]?.[key] || 0) !== 0);
            return hasData;
        })
        .map(({ label, key, color }) => ({
            label,
            data: sortedMonths.map(m => trends[m]?.[key] || 0),
            backgroundColor: color,
            borderRadius: 2,
            yAxisID: 'y',
            order: 2
        }));

    // Playtime line dataset (games)
    const playtimeDataset = {
        label: '游戏时长',
        data: sortedMonths.map(m => trends[m]?.playtime || 0),
        borderColor: ANTD_CHART_COLORS.primary,
        backgroundColor: ANTD_CHART_COLORS.primary,
        type: 'line',
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 4,
        yAxisID: 'y1',
        order: 1
    };

    // Drama playtime line dataset
    const dramaPlaytimeDataset = {
        label: '剧集时长',
        data: sortedMonths.map(m => trends[m]?.dramaPlaytime || 0),
        borderColor: ANTD_CHART_COLORS.magenta,
        backgroundColor: ANTD_CHART_COLORS.magenta,
        borderDash: [4, 3],
        type: 'line',
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 4,
        yAxisID: 'y1',
        order: 1
    };

    // Total playtime area dataset (games + dramas)
    const totalPlaytimeDataset = {
        label: '合计时长',
        data: sortedMonths.map(m => (trends[m]?.playtime || 0) + (trends[m]?.dramaPlaytime || 0)),
        borderColor: 'transparent',
        backgroundColor: ANTD_CHART_COLORS.primaryFill,
        type: 'line',
        fill: true,
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 4,
        yAxisID: 'y1',
        order: 0
    };

    const el = document.getElementById(canvasId);
    if (!el) return;
    if (!isFullscreen) setChartEmptyState('monthly-trends-empty', sortedMonths.length === 0);
    el.setAttribute?.('aria-label', sortedMonths.length
        ? `月度消费与时间统计图，共 ${sortedMonths.length} 个月`
        : '月度消费与时间统计图：暂无数据');

    // No `view` argument needed: this chart's tooltip formatter only reads the
    // live `items` / `steamPlaytime*` imports from state.js, never a local.
    renderOrUpdateChart(chartKey, el, {
        type: 'bar',
        data: {
            labels: sortedMonths,
            datasets: [...platformDatasets, playtimeDataset, dramaPlaytimeDataset, totalPlaytimeDataset]
        },
        options: {
            indexAxis: 'x',
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                x: {
                    stacked: true,
                    ticks: {
                        callback: (v) => sortedMonths[v] ? sortedMonths[v].substring(2).replace('-', '/') : ''
                    }
                },
                y: {
                    stacked: true,
                    position: 'left',
                    title: { display: true, text: '支出 (¥)' },
                    ticks: { maxTicksLimit: isFullscreen ? 8 : 5 },
                    grid: { color: 'rgba(0, 0, 0, 0.06)' },
                    // Resale revenue can make a month net-negative; do not clip it.
                    beginAtZero: false
                },
                y1: {
                    position: 'right',
                    title: { display: true, text: '时长 (h)' },
                    ticks: { maxTicksLimit: isFullscreen ? 8 : 5 },
                    grid: { drawOnChartArea: false },
                    beginAtZero: true
                }
            },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        usePointStyle: true,
                        pointStyle: 'rectRounded',
                        boxWidth: 8,
                        boxHeight: 8,
                        padding: isFullscreen ? 8 : 6,
                        font: { size: 11 },
                        filter: (item) => {
                            return item.text !== '合计时长';
                        }
                    }
                },
                tooltip: {
                    enabled: false,
                    external: createExternalTooltip((tooltip) => {
                        if (!tooltip || !tooltip.body) return null;
                        const month = tooltip.title?.[0];
                        if (!month) return null;

                        const excludeHw = document.getElementById('exclude-hardware-checkbox')?.checked ?? false;
                        const tooltipItems = excludeHw ? items.filter(i => i.type !== 'hardware') : items;

                        // Items purchased this month
                        const purchaseItems = tooltipItems
                            .filter(i => normalizeMonth(i.purchaseDate) === month && (isUnsoldPhysical(i) ? netCost(i) : (i.purchasePrice || 0)) > 0)
                            .map(i => ({ name: i.name, value: isUnsoldPhysical(i) ? netCost(i) : (i.purchasePrice || 0), type: 'purchase' }));

                        // Items sold this month
                        const saleItems = tooltipItems
                            .filter(i => normalizeMonth(i.sellDate) === month && (i.sellPrice || 0) > 0)
                            .map(i => ({ name: i.name, value: -(i.sellPrice || 0), type: 'sale' }));

                        // Combined, sorted by absolute value
                        const allCostItems = [...purchaseItems, ...saleItems]
                            .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
                            .slice(0, 5);

                        // Top 5 playtimes for this month (amortized) - combined games and dramas
                        const [y, m] = month.split('-').map(Number);
                        const currentMonthStart = new Date(y, m - 1, 1);
                        const currentMonthEnd = new Date(y, m, 0);

                        // Compute each item's breakdown ONCE — this block runs on
                        // every hover, and the two lists below are just views of it.
                        const eligibleItems = items.filter(i => i.type !== 'hardware');
                        const breakdowns = eligibleItems.map(item => ({
                            item,
                            breakdown: calcMonthlyPlaytime(item, currentMonthStart, currentMonthEnd, month)
                        }));

                        const topPlaytimeItems = breakdowns
                            .filter(entry => entry.breakdown.total > 0.01)
                            .map(entry => ({ ...entry.item, monthlyBreakdown: entry.breakdown }))
                            .sort((a, b) => b.monthlyBreakdown.total - a.monthlyBreakdown.total)
                            .slice(0, 5);

                        const trackedHours = Object.values(steamPlaytimeMonths.get(month)?.minutesByApp || {})
                            .reduce((sum, value) => sum + Number(value || 0), 0) / 60;
                        const estimatedHours = breakdowns
                            .reduce((sum, entry) => sum + entry.breakdown.estimated, 0);

                        let html = `<div class="tip-head"><span>${month} 月报</span></div>`;
                        const initializedAt = asDate(steamPlaytimeTracking?.initializedAt);
                        if (initializedAt && normalizeMonth(initializedAt) === month) {
                            html += `<div class="tip-note">追踪于 ${String(initializedAt.getMonth() + 1).padStart(2, '0')}/${String(initializedAt.getDate()).padStart(2, '0')} 开始；本月包含切换前估算</div>`;
                        }
                        html += '<h4 class="tip-title">当月收支 Top 5</h4><ul class="text-sm">';
                        allCostItems.forEach(item => {
                            const icon = item.type === 'sale' ? '💰' : '';
                            const color = item.value < 0 ? 'tip-positive' : '';
                            html += `<li class="flex justify-between my-1"><span>${icon}${escapeHTML((item.name || '').substring(0, 20))}</span><strong class="${color}">${formatCurrency(item.value)}</strong></li>`;
                        });
                        if (allCostItems.length === 0) html += '<li class="tip-muted">无收支记录</li>';
                        html += '</ul>';

                        html += `<div class="tip-muted mt-2">Steam 实测：${Math.max(0, trackedHours).toFixed(1)}h；估算：${estimatedHours.toFixed(1)}h</div>`;
                        html += '<h4 class="tip-title">🎮📺 当月游戏/剧集 Top 5</h4><ul class="text-sm">';
                        topPlaytimeItems.forEach(item => {
                            const prefix = item.type === 'drama' ? '📺 ' : '';
                            const source = item.monthlyBreakdown.source === 'steam'
                                ? `${item.monthlyBreakdown.tracked > 0 ? `Steam 追踪 ${item.monthlyBreakdown.tracked.toFixed(1)}h` : ''}${item.monthlyBreakdown.estimated > 0 ? `${item.monthlyBreakdown.tracked > 0 ? ' + ' : ''}Steam 历史估算 ${item.monthlyBreakdown.estimated.toFixed(1)}h` : ''}`
                                : '本地估算';
                            html += `<li class="flex justify-between my-1"><span>${prefix}${escapeHTML((item.name || '').substring(0, 15))}<small class="ml-1 tip-muted">${source}</small></span><span class="flex items-center"><strong>${item.monthlyBreakdown.total.toFixed(1)}h</strong>${renderStars(item.rating)}</span></li>`;
                        });
                        if (topPlaytimeItems.length === 0) html += '<li class="tip-muted">无游玩记录</li>';
                        html += '</ul>';
                        return html;
                    })
                }
            }
        }
    });
};
