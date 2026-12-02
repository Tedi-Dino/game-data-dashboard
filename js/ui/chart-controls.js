import { getChart, removeChart } from '../core/state.js';
import { destroyChartWithTooltip, isChartAvailable } from '../charts/setup.js';
import { renderGameDistributionChart } from '../charts/game-distribution.js';
import { renderMonthlyTrendsChart, setMonthlyRange } from '../charts/monthly-trends.js';
import { renderInsightsChart, setInsightsMode } from '../charts/insights-chart.js';
import { openModal, closeModal, onModalClose } from './modals.js';
import { wireSegmentedControl } from './dom-helpers.js';

/**
 * Setup chart control UI: monthly fullscreen, hardware checkbox, physical cost mode selector,
 * and Ant Design 5 segmented controls.
 */
export const setupChartControls = () => {
    const excludeHardwareCheckbox = document.getElementById('exclude-hardware-checkbox');
    const physicalCostModeSelect = document.getElementById('physical-cost-mode-select');
    const fullscreenBtn = document.getElementById('monthly-chart-fullscreen-btn');
    const fullscreenModal = document.getElementById('monthly-chart-fullscreen-modal');
    const closeFullscreenBtn = document.getElementById('close-monthly-chart-fullscreen-btn');
    const fullscreenContainer = document.getElementById('fullscreen-chart-container');

    // Exclude hardware checkbox
    if (excludeHardwareCheckbox) {
        excludeHardwareCheckbox.addEventListener('change', () => {
            if (isChartAvailable()) renderMonthlyTrendsChart();
        });
    }

    // Monthly range segmented control (12m | 24m | all)
    wireSegmentedControl(
        '[data-monthly-range]',
        (btn) => btn.dataset.monthlyRange || 'all',
        (range) => {
            setMonthlyRange(range);
            if (isChartAvailable()) renderMonthlyTrendsChart();
        }
    );

    // Multi-dimension distribution panels (cost | time | genre)
    wireSegmentedControl(
        '[data-dist-dim]',
        (btn) => btn.dataset.distDim || 'cost',
        (dim) => {
            document.querySelectorAll('[data-dist-panel]').forEach((panel) => {
                panel.classList.toggle('hidden', panel.dataset.distPanel !== dim);
            });
            const chartKey = { cost: 'costDistribution', time: 'timeDistribution', genre: 'gameSort' }[dim];
            const chart = chartKey ? getChart(chartKey) : null;
            if (chart) requestAnimationFrame(() => chart.resize());
        }
    );

    // Physical cartridge cost mode for the price-time scatter chart
    if (physicalCostModeSelect) {
        physicalCostModeSelect.addEventListener('change', () => {
            if (isChartAvailable()) renderGameDistributionChart();
        });
    }
    wireSegmentedControl(
        '[data-scatter-mode]',
        (btn) => (btn.dataset.scatterMode === 'actual' ? 'actual' : 'estimated'),
        (mode) => {
            if (physicalCostModeSelect) physicalCostModeSelect.value = mode;
            if (isChartAvailable()) renderGameDistributionChart();
        }
    );

    // Insights mode segmented control (rating | cph)
    wireSegmentedControl(
        '[data-insight-mode]',
        (btn) => btn.dataset.insightMode || 'rating',
        (mode) => {
            setInsightsMode(mode);
            if (isChartAvailable()) renderInsightsChart();
        }
    );

    // Monthly chart fullscreen
    if (fullscreenBtn && fullscreenModal) {
        fullscreenBtn.addEventListener('click', () => {
            openModal(fullscreenModal);

            const isMobile = window.innerWidth < 768;
            if (fullscreenContainer) {
                if (isMobile) {
                    fullscreenContainer.style.position = 'fixed';
                    fullscreenContainer.style.top = '0';
                    fullscreenContainer.style.left = '100%';
                    fullscreenContainer.style.width = '100dvh';
                    fullscreenContainer.style.height = '100dvw';
                    fullscreenContainer.style.padding = 'max(20px, env(safe-area-inset-left)) max(20px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom))';
                    fullscreenContainer.style.transformOrigin = 'top left';
                    fullscreenContainer.style.transform = 'rotate(90deg)';
                    fullscreenContainer.style.margin = '0';
                    fullscreenContainer.style.borderRadius = '0';
                    fullscreenContainer.style.zIndex = getComputedStyle(document.documentElement).getPropertyValue('--z-modal-fullscreen').trim();
                    fullscreenContainer.style.boxSizing = 'border-box';
                } else {
                    fullscreenContainer.style = '';
                    fullscreenContainer.classList.add('w-full', 'h-full');
                }
            }

            requestAnimationFrame(() => {
                // Escape/backdrop can close the modal before this frame runs.
                if (fullscreenModal.classList.contains('hidden')) return;
                if (isChartAvailable()) renderMonthlyTrendsChart(true);
            });
        });
    }

    const closeFullscreen = () => {
        if (fullscreenContainer) {
            fullscreenContainer.style = '';
            fullscreenContainer.classList.remove('w-full', 'h-full');
        }
        const chart = getChart('monthlyTrendsFullscreen');
        if (chart) {
            destroyChartWithTooltip(chart);
            removeChart('monthlyTrendsFullscreen');
        }
    };
    // Escape, backdrop clicks and the close button all go through closeModal, so
    // cleanup belongs on the modal lifecycle rather than one button handler.
    if (fullscreenModal) onModalClose(fullscreenModal, closeFullscreen);

    if (closeFullscreenBtn && fullscreenModal) {
        closeFullscreenBtn.addEventListener('click', () => closeModal(fullscreenModal));
    }
};
