import { items } from '../core/state.js';
import { ANTD_CHART_COLORS } from '../config/constants.js';
import { formatCurrency, isUnsoldPhysical, netCost } from '../core/utils.js';
import { createExternalTooltip, renderOrUpdateChart, setChartEmptyState } from './setup.js';

const YEAR_RE = /^\d{4}/;

/**
 * Aggregate annual net spending, playtime/drama hours, purchase count, and completion count.
 * Pure helper exported for unit testing.
 */
export const buildAnnualData = (list) => {
    const byYear = {};
    const ensureYear = (y) => {
        if (!byYear[y]) byYear[y] = { spend: 0, hours: 0, bought: 0, passed: 0 };
        return byYear[y];
    };

    (list || []).forEach((item) => {
        if (!item) return;
        const pMatch = item.purchaseDate && String(item.purchaseDate).match(YEAR_RE);
        if (pMatch) {
            const bucket = ensureYear(pMatch[0]);
            bucket.spend += isUnsoldPhysical(item) ? netCost(item) : (item.purchasePrice || 0);
            if (item.type !== 'hardware') bucket.bought += 1;
        }

        const sMatch = item.sellDate && String(item.sellDate).match(YEAR_RE);
        if (sMatch) {
            const bucket = ensureYear(sMatch[0]);
            bucket.spend -= (item.sellPrice || 0);
        }

        if (item.type !== 'hardware' && (item.playTime || 0) > 0) {
            const refDate = item.passDate || item.startDate || item.purchaseDate;
            const hMatch = refDate && String(refDate).match(YEAR_RE);
            if (hMatch) {
                ensureYear(hMatch[0]).hours += item.playTime || 0;
            }
        }

        if (item.type !== 'hardware' && item.status === 'passed' && item.passDate) {
            const passMatch = String(item.passDate).match(YEAR_RE);
            if (passMatch) {
                ensureYear(passMatch[0]).passed += 1;
            }
        }
    });

    const years = Object.keys(byYear).sort();
    return { years, byYear };
};

export const renderAnnualTrendsChart = () => {
    const el = document.getElementById('annual-trends-chart');
    if (!el) return;

    const { years, byYear } = buildAnnualData(items);
    setChartEmptyState('annual-trends-empty', years.length === 0);
    el.setAttribute?.('aria-label', years.length
        ? `年度消费与投入时长对比图，共 ${years.length} 个年份`
        : '年度消费与投入时长对比图：暂无数据');

    renderOrUpdateChart('annualTrends', el, {
        type: 'bar',
        data: {
            labels: years,
            datasets: [
                {
                    type: 'bar',
                    label: '年度净支出 (¥)',
                    data: years.map((y) => Number(byYear[y].spend.toFixed(2))),
                    backgroundColor: ANTD_CHART_COLORS.primary,
                    borderRadius: 4,
                    maxBarThickness: 38,
                    yAxisID: 'ySpend',
                },
                {
                    type: 'line',
                    label: '当年完结/投入时长 (h)',
                    data: years.map((y) => Number(byYear[y].hours.toFixed(1))),
                    borderColor: ANTD_CHART_COLORS.gold,
                    backgroundColor: ANTD_CHART_COLORS.gold,
                    borderWidth: 2.5,
                    tension: 0.3,
                    pointRadius: 3.5,
                    pointHoverRadius: 5,
                    yAxisID: 'yHours',
                },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                x: { grid: { display: false } },
                ySpend: {
                    type: 'linear',
                    position: 'left',
                    beginAtZero: false,
                    title: { display: true, text: '支出 (¥)' },
                    ticks: { callback: (v) => `¥${Math.round(v)}` },
                },
                yHours: {
                    type: 'linear',
                    position: 'right',
                    beginAtZero: true,
                    grid: { drawOnChartArea: false },
                    title: { display: true, text: '时长 (h)' },
                    ticks: { callback: (v) => `${v}h` },
                },
            },
            plugins: {
                legend: { position: 'bottom', labels: { boxWidth: 8, padding: 10 } },
                tooltip: {
                    enabled: false,
                    external: createExternalTooltip((tooltip) => {
                        if (!tooltip.body) return null;
                        const year = tooltip.title?.[0];
                        const map = tooltip.chart.$view?.byYear;
                        if (!year || !map || !map[year]) return null;
                        const d = map[year];
                        return `
                            <div class="tip-head">
                                <span>${year} 年</span>
                                <span>${formatCurrency(d.spend)}</span>
                            </div>
                            <div class="tip-pair">
                                <span>投入时长: <strong>${d.hours.toFixed(1)}h</strong></span>
                                <span>购入 ${d.bought} · 通关/看完 ${d.passed}</span>
                            </div>
                        `;
                    }),
                },
            },
        },
    }, { byYear });
};
