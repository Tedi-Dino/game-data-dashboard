import test from 'node:test';
import assert from 'node:assert/strict';

const tooltipEl = { style: {}, innerHTML: '', id: 'chartjs-tooltip-0', remove: () => {} };
const canvasEl = {
    id: 'monthly-trends-chart',
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setAttribute: () => {},
    nodeType: 1,
};
let excludeHardwareChecked = false;

globalThis.document = {
    documentElement: {},
    body: { appendChild: () => {}, removeChild: () => {} },
    createElement: () => tooltipEl,
    getElementById: (id) => {
        if (id === 'monthly-trends-chart') return canvasEl;
        if (id === 'exclude-hardware-checkbox') return { checked: excludeHardwareChecked };
        if (id === tooltipEl.id) return tooltipEl;
        return null;
    },
};
globalThis.window = { innerWidth: 1200, innerHeight: 800 };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '100' });

let createdCharts = [];
globalThis.Chart = class FakeChart {
    constructor(canvas, config) {
        this.canvas = canvas;
        this.config = config;
        this.data = config.data;
        this.options = config.options;
        this.id = 0;
        createdCharts.push(this);
    }
    update() {}
    destroy() {}
};

const state = await import('../../js/core/state.js');
const { buildTrends, renderMonthlyTrendsChart } = await import('../../js/charts/monthly-trends.js');

test('buildTrends: 1-day game on the 1st of a month attributes full playtime to that month', () => {
    state.setSteamPlaytimeMonths(new Map());
    state.setSteamPlaytimeStates(new Map());
    state.setSteamPlaytimeTracking(null);

    const { trends } = buildTrends([
        {
            type: 'digital',
            status: 'passed',
            startDate: '2026-04-01',
            passDate: '2026-04-01',
            playTime: 10,
        },
    ]);

    assert.equal(trends['2026-04']?.playtime, 10);
});

test('buildTrends: full month (Apr 1-30) attributes 100% of playtime to that month', () => {
    state.setSteamPlaytimeMonths(new Map());
    state.setSteamPlaytimeStates(new Map());
    state.setSteamPlaytimeTracking(null);

    const { trends } = buildTrends([
        {
            type: 'digital',
            status: 'passed',
            startDate: '2026-04-01',
            passDate: '2026-04-30',
            playTime: 30,
        },
    ]);

    assert.equal(trends['2026-04']?.playtime, 30);
    assert.equal(trends['2026-05'], undefined);
});

test('buildTrends: cross-month ending on the 1st attributes proportional days to both months', () => {
    state.setSteamPlaytimeMonths(new Map());
    state.setSteamPlaytimeStates(new Map());
    state.setSteamPlaytimeTracking(null);

    const { trends } = buildTrends([
        {
            type: 'digital',
            status: 'passed',
            startDate: '2026-04-01',
            passDate: '2026-05-01',
            playTime: 31,
        },
    ]);

    assert.equal(trends['2026-04']?.playtime, 30);
    assert.equal(trends['2026-05']?.playtime, 1);
});

test('buildTrends: in-progress game sums total amortized playtime across months without mid-day drift', () => {
    state.setSteamPlaytimeMonths(new Map());
    state.setSteamPlaytimeStates(new Map());
    state.setSteamPlaytimeTracking(null);

    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const { trends } = buildTrends([
        {
            type: 'digital',
            status: 'playing',
            startDate: todayIso,
            playTime: 12,
        },
    ]);

    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    assert.equal(trends[currentMonth]?.playtime, 12);
});

test('renderMonthlyTrendsChart tooltip: excludes hardware purchases/sales when exclude-hardware-checkbox is checked', () => {
    createdCharts = [];
    state.setChart('monthlyTrends', null);
    state.setSteamPlaytimeMonths(new Map());
    state.setSteamPlaytimeStates(new Map());
    state.setSteamPlaytimeTracking(null);
    state.setItems([
        { name: 'Switch OLED', type: 'hardware', purchaseDate: '2026-04-10', purchasePrice: 2000 },
        { name: 'Hollow Knight', type: 'steam', purchaseDate: '2026-04-15', purchasePrice: 58, playTime: 20, status: 'passed', passDate: '2026-04-20' },
    ]);

    excludeHardwareChecked = false;
    renderMonthlyTrendsChart(false);
    const chart = createdCharts[0];
    const externalTooltip = chart.options.plugins.tooltip.external;
    const fakeTooltip = { opacity: 1, body: [{ lines: ['x'] }], title: ['2026-04'], caretX: 10, caretY: 10, chart };

    externalTooltip({ chart, tooltip: fakeTooltip });
    assert.match(tooltipEl.innerHTML, /Switch OLED/);
    assert.match(tooltipEl.innerHTML, /Hollow Knight/);

    excludeHardwareChecked = true;
    renderMonthlyTrendsChart(false);
    externalTooltip({ chart, tooltip: fakeTooltip });
    assert.doesNotMatch(tooltipEl.innerHTML, /Switch OLED/);
    assert.match(tooltipEl.innerHTML, /Hollow Knight/);
});
