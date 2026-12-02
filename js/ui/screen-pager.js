import { getAllCharts } from '../core/state.js';
import { syncPressedButtons } from './dom-helpers.js';

let currentScreen = 0;

export const getCurrentScreen = () => currentScreen;

const isDesktopPaged = () => window.matchMedia('(min-width: 1280px)').matches;

const isAnyModalOpen = () => Boolean(document.querySelector('[aria-modal="true"]:not(.hidden)'));

const resizeLiveCharts = () => {
    requestAnimationFrame(() => {
        getAllCharts().forEach((chart) => {
            try {
                if (chart?.canvas && chart.canvas.offsetParent !== null) {
                    chart.resize();
                }
            } catch (_) {
                // Ignore detached or hidden canvas resize errors.
            }
        });
    });
};

/**
 * Switch discretely between Screen 0 (overview) and Screen 1 (detailed charts)
 * on desktop (>= 1280px) without smooth scrolling.
 */
export const goToScreen = (index) => {
    const next = index === 1 ? 1 : 0;
    currentScreen = next;
    document.body.dataset.screen = String(next);

    const track = document.getElementById('screens-track');
    if (track) {
        track.style.transform = isDesktopPaged()
            ? `translate3d(0, ${next === 0 ? '0%' : '-50%'}, 0)`
            : '';
    }

    syncPressedButtons('[data-screen-btn]', (btn) => Number(btn.dataset.screenBtn) === next);

    document.querySelectorAll('[data-page-dot]').forEach((dot) => {
        const active = Number(dot.dataset.pageDot) === next;
        dot.classList.toggle('is-active', active);
        dot.setAttribute('aria-current', active ? 'page' : 'false');
    });

    resizeLiveCharts();
};

/** Wire top segmented buttons, side page dots, wheel, and keyboard keys. */
export const setupScreenPager = () => {
    document.body.dataset.screen = '0';

    document.querySelectorAll('[data-screen-btn]').forEach((btn) => {
        btn.addEventListener('click', () => goToScreen(Number(btn.dataset.screenBtn)));
    });

    document.querySelectorAll('[data-page-dot]').forEach((dot) => {
        dot.addEventListener('click', () => goToScreen(Number(dot.dataset.pageDot)));
    });

    let lastWheelSwitch = 0;
    window.addEventListener('wheel', (e) => {
        if (!isDesktopPaged() || isAnyModalOpen()) return;
        const scrollable = e.target?.closest?.('[data-allow-scroll]');
        if (scrollable) {
            const canScrollDown = scrollable.scrollTop + scrollable.clientHeight < scrollable.scrollHeight - 2;
            const canScrollUp = scrollable.scrollTop > 2;
            if ((e.deltaY > 0 && canScrollDown) || (e.deltaY < 0 && canScrollUp)) return;
        }
        if (Math.abs(e.deltaY) < 18) return;
        const now = Date.now();
        if (now - lastWheelSwitch < 520) return;
        if (e.deltaY > 0 && currentScreen === 0) {
            lastWheelSwitch = now;
            goToScreen(1);
        } else if (e.deltaY < 0 && currentScreen === 1) {
            lastWheelSwitch = now;
            goToScreen(0);
        }
    }, { passive: true });

    window.addEventListener('keydown', (e) => {
        if (!isDesktopPaged() || isAnyModalOpen()) return;
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key === 'PageDown' || e.key === 'ArrowDown') {
            if (currentScreen === 0) {
                e.preventDefault();
                goToScreen(1);
            }
        } else if (e.key === 'PageUp' || e.key === 'ArrowUp') {
            if (currentScreen === 1) {
                e.preventDefault();
                goToScreen(0);
            }
        }
    });

    window.addEventListener('resize', () => {
        const track = document.getElementById('screens-track');
        if (track) {
            track.classList.add('is-resizing');
            track.style.transform = isDesktopPaged()
                ? `translate3d(0, ${currentScreen === 0 ? '0%' : '-50%'}, 0)`
                : '';
            void track.offsetHeight;
            track.classList.remove('is-resizing');
        }
        resizeLiveCharts();
    });
};
