import { items } from '../core/state.js';
import { PLATFORM_META, PLATFORM_COLORS, TIME_LABEL_BY_TYPE, TYPE_MAP, ANTD_CHART_COLORS } from '../config/constants.js';
import { escapeHTML, formatCurrency, netCost } from '../core/utils.js';
import { isGameItem } from '../ui/table-utils.js';
import { createExternalTooltip, renderOrUpdateChart, setChartEmptyState } from './setup.js';

let insightsMode = 'rating'; // 'rating' | 'cph'

export const getInsightsMode = () => insightsMode;
export const setInsightsMode = (mode) => {
    insightsMode = mode === 'cph' ? 'cph' : 'rating';
};

export const RATING_BUCKETS = ['≤5', '6', '7', '8', '9', '10', '未评'];

const bucketForRating = (rating) => {
    if (!rating || rating <= 0) return '未评';
    if (rating <= 5.5) return '≤5';
    if (rating < 7) return '6';
    if (rating < 8) return '7';
    if (rating < 9) return '8';
    if (rating < 10) return '9';
    return '10';
};

/** Pure helper: group games and dramas into rating buckets. */
export const buildRatingDistribution = (list) => {
    const gameCounts = Object.fromEntries(RATING_BUCKETS.map((b) => [b, 0]));
    const dramaCounts = Object.fromEntries(RATING_BUCKETS.map((b) => [b, 0]));
    const topNames = Object.fromEntries(RATING_BUCKETS.map((b) => [b, []]));

    (list || []).forEach((item) => {
        if (!item || item.type === 'hardware') return;
        const b = bucketForRating(item.rating);
        if (item.type === 'drama') dramaCounts[b] += 1;
        else gameCounts[b] += 1;
        if (item.name && topNames[b].length < 4) {
            topNames[b].push(item.name);
        }
    });

    return { buckets: RATING_BUCKETS, gameCounts, dramaCounts, topNames };
};

/** Pure helper: compute paid-game ¥/h cost per platform, sorted cheapest-first. */
export const buildPlatformCph = (list) => {
    const byPlatform = {};
    (list || []).forEach((item) => {
        if (!item || !isGameItem(item)) return;
        if (item.from === 'free' || item.from === 'friend') return;
        if (!item.playTime || item.playTime <= 0) return;

        const label = TIME_LABEL_BY_TYPE[item.type] || TYPE_MAP[item.type] || item.type || 'Other';
        const colorKey = PLATFORM_META.find((p) => p.type === item.type)?.colorKey || 'other';
        if (!byPlatform[label]) {
            byPlatform[label] = { cost: 0, hours: 0, count: 0, color: PLATFORM_COLORS[colorKey] || '#bfbfbf' };
        }
        byPlatform[label].cost += netCost(item);
        byPlatform[label].hours += item.playTime;
        byPlatform[label].count += 1;
    });

    return Object.entries(byPlatform)
        .map(([label, d]) => ({ label, cph: d.hours > 0 ? d.cost / d.hours : 0, ...d }))
        .sort((a, b) => a.cph - b.cph);
};

export const renderInsightsChart = () => {
    const el = document.getElementById('insights-chart');
    if (!el) return;

    if (insightsMode === 'rating') {
        const dist = buildRatingDistribution(items);
        const totalItems = dist.buckets.reduce((s, b) => s + dist.gameCounts[b] + dist.dramaCounts[b], 0);
        setChartEmptyState('insights-chart-empty', totalItems === 0);
        el.setAttribute?.('aria-label', totalItems
            ? '评分分布柱状图：按评分分段统计游戏与剧集数量'
            : '评分分布柱状图：暂无数据');

        renderOrUpdateChart('insightsChart', el, {
            type: 'bar',
            data: {
                labels: dist.buckets,
                datasets: [
                    {
                        label: '游戏',
                        data: dist.buckets.map((b) => dist.gameCounts[b]),
                        backgroundColor: ANTD_CHART_COLORS.primary,
                        borderRadius: 3,
                        stack: 'r',
                    },
                    {
                        label: '剧集',
                        data: dist.buckets.map((b) => dist.dramaCounts[b]),
                        backgroundColor: ANTD_CHART_COLORS.cyan,
                        borderRadius: 3,
                        stack: 'r',
                    },
                ],
            },
            options: {
                indexAxis: 'x',
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                scales: {
                    x: { stacked: true, grid: { display: false } },
                    y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: '数量' } },
                },
                plugins: {
                    legend: { display: true, position: 'bottom', labels: { boxWidth: 8, padding: 10 } },
                    tooltip: {
                        enabled: false,
                        external: createExternalTooltip((tooltip) => {
                            if (!tooltip.body) return null;
                            const bucket = tooltip.title?.[0];
                            const view = tooltip.chart.$view;
                            if (!bucket || !view || view.mode !== 'rating') return null;
                            const gc = view.dist.gameCounts[bucket] || 0;
                            const dc = view.dist.dramaCounts[bucket] || 0;
                            const samples = view.dist.topNames[bucket] || [];
                            const sampleHtml = samples.length
                                ? `<div class="tip-muted mt-1">代表作：${samples.map((n) => escapeHTML(n.slice(0, 14))).join('、')}</div>`
                                : '';
                            return `
                                <div class="tip-head">
                                    <span>评分 ${escapeHTML(bucket)} 分段</span>
                                    <span>共 ${gc + dc} 部</span>
                                </div>
                                <div class="tip-pair">
                                    <span>游戏: <strong>${gc}</strong></span>
                                    <span>剧集: <strong>${dc}</strong></span>
                                </div>
                                ${sampleHtml}
                            `;
                        }),
                    },
                },
            },
        }, { mode: 'rating', dist });
        return;
    }

    const rows = buildPlatformCph(items);
    setChartEmptyState('insights-chart-empty', rows.length === 0);
    el.setAttribute?.('aria-label', rows.length
        ? '各平台单位时间成本对比图（付费游戏）'
        : '各平台单位时间成本对比图：暂无付费游玩数据');

    renderOrUpdateChart('insightsChart', el, {
        type: 'bar',
        data: {
            labels: rows.map((r) => r.label),
            datasets: [{
                label: '单位时间成本 (¥/h)',
                data: rows.map((r) => Number(r.cph.toFixed(2))),
                backgroundColor: rows.map((r) => r.color),
                borderRadius: 4,
                maxBarThickness: 22,
            }],
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'nearest', intersect: false },
            scales: {
                x: { beginAtZero: true, ticks: { callback: (v) => `¥${v}/h` } },
                y: { grid: { display: false } },
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: false,
                    external: createExternalTooltip((tooltip) => {
                        const idx = tooltip.dataPoints?.[0]?.dataIndex;
                        const view = tooltip.chart.$view;
                        if (idx === undefined || !view || view.mode !== 'cph') return null;
                        const row = view.rows[idx];
                        if (!row) return null;
                        return `
                            <div class="tip-head">
                                <span>${escapeHTML(row.label)}</span>
                                <span>${formatCurrency(row.cph)}/h</span>
                            </div>
                            <div class="tip-pair">
                                <span>净支出: <strong>${formatCurrency(row.cost)}</strong></span>
                                <span>时长: <strong>${row.hours.toFixed(1)}h</strong> (${row.count} 款)</span>
                            </div>
                        `;
                    }),
                },
            },
        },
    }, { mode: 'cph', rows });
};
