import { items } from '../core/state.js';
import { ANTD_CHART_COLORS } from '../config/constants.js';
import { hashCode, renderStars, escapeHTML } from '../core/utils.js';
import { createExternalTooltip, renderDistributionRanking, renderOrUpdateChart, setChartEmptyState } from './setup.js';

export const renderGameSortChart = () => {
    const itemsWithSort = items.filter(i => i.type !== 'hardware' && i.sort && i.playTime > 0);
    const timeBySort = itemsWithSort.reduce((acc, item) => {
        const key = item.type === 'drama' ? `📺 ${item.sort}` : item.sort;
        acc[key] = (acc[key] || 0) + (item.playTime || 0);
        return acc;
    }, {});

    const sortedData = Object.entries(timeBySort).sort((a, b) => b[1] - a[1]);
    const labels = sortedData.map(d => d[0]);
    const data = sortedData.map(d => d[1]);
    const palette = ANTD_CHART_COLORS.genrePalette;
    const colorByLabel = Object.fromEntries(
        labels.map((label, idx) => [
            label,
            palette[(Math.abs(hashCode(label)) + idx) % palette.length],
        ])
    );
    const backgroundColors = labels.map(label => colorByLabel[label]);

    const el = document.getElementById('game-sort-chart');
    if (!el) return;
    setChartEmptyState('game-sort-empty', labels.length === 0);
    el.setAttribute?.('aria-label', labels.length
        ? `游戏与剧集类型分布饼图：${labels.map(label => label.replace(/^📺 /, '')).join('、')}`
        : '游戏与剧集类型分布饼图：暂无数据');

    const totalHours = data.reduce((sum, v) => sum + v, 0);
    renderDistributionRanking({
        centerValueId: 'dist-center-value-genre',
        rankListId: 'dist-rank-list-genre',
        entries: sortedData,
        absTotal: totalHours,
        totalText: `${totalHours.toFixed(1)}h`,
        formatValue: (v) => `${v.toFixed(1)}h`,
        getColor: (label) => colorByLabel[label] || '#1677ff',
    });

    // No `view` argument needed: the tooltip formatter reads `items` (a live
    // import from state.js) and `dataset.data`, never a captured local.
    renderOrUpdateChart('gameSort', el, {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{ data, backgroundColor: backgroundColors, borderColor: '#ffffff', borderWidth: 2, hoverOffset: 5 }]
        },
        options: {
            rotation: 0,
            responsive: true,
            maintainAspectRatio: false,
            cutout: '66%',
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: false,
                    external: createExternalTooltip((tooltip) => {
                        if (!tooltip.body) return null;
                        const label = tooltip.title?.[0];
                        if (!label) return null;
                        const value = tooltip.dataPoints[0].parsed;
                        const total = tooltip.dataPoints[0].dataset.data.reduce((a, b) => a + b, 0);
                        if (total === 0) return null;
                        const percentage = ((value / total) * 100).toFixed(1);

                        const sortName = label.replace(/^📺 /, '');
                        const isDrama = label.startsWith('📺 ');
                        const topItems = items
                            .filter(i => i.sort === sortName && (isDrama ? i.type === 'drama' : i.type !== 'drama') && i.playTime > 0)
                            .sort((a, b) => (b.playTime || 0) - (a.playTime || 0))
                            .slice(0, 3);

                        let html = `<div class="tip-head"><span>${escapeHTML(label)}</span><span>${value.toFixed(1)}h (${percentage}%)</span></div>`;
                        html += `<h4 class="tip-title">该类型时长 Top 3</h4><ul class="text-sm">`;
                        topItems.forEach(item => {
                            html += `<li class="flex justify-between my-1"><span>${escapeHTML((item.name || '').substring(0, 15))}</span><span class="flex items-center"><strong>${(item.playTime || 0).toFixed(1)}h</strong>${renderStars(item.rating)}</span></li>`;
                        });
                        if (topItems.length === 0) html += '<li>无记录</li>';
                        html += '</ul>';
                        return html;
                    })
                }
            }
        }
    });
};
