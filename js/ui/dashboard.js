import { items } from '../core/state.js';
import { PLATFORM_META } from '../config/constants.js';
import { formatCurrency, formatNumber, escapeHTML, netCost } from '../core/utils.js';

// --- KPI Calculations ---
export const calcKPIs = () => {
    const games = items.filter(i => i.type !== 'hardware' && i.type !== 'drama');
    // `steam_override === false` means "trust the locally entered playTime, do not
    // let Steam overwrite it" — it does NOT mean "exclude from statistics".
    // Per docs/archive/steam-monthly-playtime-upgrade.md:51 those items must keep
    // flowing through the original local amortization path, so they stay counted here.
    const hardware = items.filter(i => i.type === 'hardware');
    const dramas = items.filter(i => i.type === 'drama');
    const gamesForCostCalc = games.filter(g => g.from !== 'free' && g.from !== 'friend');

    const totalActual = items.reduce((s, i) => s + netCost(i), 0);
    const gameActual = games.reduce((s, i) => s + netCost(i), 0);
    const hardwareActual = hardware.reduce((s, i) => s + netCost(i), 0);
    const unfinishedCost = games.filter(g => g.status !== 'passed').reduce((s, i) => s + netCost(i), 0);
    const totalPlaytime = games.reduce((s, i) => s + (i.playTime ?? 0), 0);
    const gameCount = games.length;
    const avgPlaytime = games.length > 0 ? totalPlaytime / games.length : 0;
    const gameActualForCost = gamesForCostCalc.reduce((s, i) => s + netCost(i), 0);
    const totalPlaytimeForCost = gamesForCostCalc.reduce((s, i) => s + (i.playTime ?? 0), 0);
    const costPerHour = totalPlaytimeForCost > 0 ? gameActualForCost / totalPlaytimeForCost : null;

    const dramaCount = dramas.length;
    const totalDramaTime = dramas.reduce((s, i) => s + (i.playTime ?? 0), 0);
    const avgDramaTime = dramaCount > 0 ? totalDramaTime / dramaCount : 0;
    const passedCount = games.filter(g => g.status === 'passed').length;
    const fullyCompletedCount = games.filter(g => g.fullyCompleted === true).length;

    return { totalActual, gameActual, hardwareActual, unfinishedCost, totalPlaytime, gameCount, avgPlaytime, costPerHour, dramaCount, totalDramaTime, avgDramaTime, passedCount, fullyCompletedCount };
};

// --- Update KPI DOM Elements ---
export const updateDashboardKPIs = () => {
    const kpi = calcKPIs();

    const setText = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };

    setText('total-actual-cost', formatNumber(kpi.totalActual));
    setText('game-actual-cost', formatNumber(kpi.gameActual));
    setText('hardware-actual-cost', formatNumber(kpi.hardwareActual));
    setText('unfinished-games-cost', formatNumber(kpi.unfinishedCost));
    setText('total-games', `${kpi.fullyCompletedCount} / ${kpi.passedCount} / ${kpi.gameCount}`);
    setText('total-playtime', kpi.totalPlaytime.toFixed(2));
    setText('avg-playtime', kpi.avgPlaytime.toFixed(2));
    const hasCph = kpi.costPerHour !== null;
    setText('cost-per-hour', hasCph ? formatNumber(kpi.costPerHour) : '—');
    setText('total-dramas', kpi.dramaCount);
    setText('total-drama-time', kpi.totalDramaTime.toFixed(2));
    setText('avg-drama-time', kpi.avgDramaTime.toFixed(2));

    // Hide both the currency symbol and the "/h" unit when there is no value,
    // otherwise the cell renders as "— /h".
    const cphEl = document.getElementById('cost-per-hour');
    if (cphEl) {
        const currencySpan = cphEl.parentElement.querySelector('.kpi-currency');
        if (currencySpan) currencySpan.style.display = hasCph ? '' : 'none';
        const unit = document.getElementById('cost-per-hour-unit');
        if (unit) unit.style.display = hasCph ? '' : 'none';
    }
};

// --- Update KPI Tooltips ---
export const updateKpiTooltips = () => {
    const games = items.filter(i => i.type !== 'hardware' && i.type !== 'drama');
    const dramas = items.filter(i => i.type === 'drama');

    // Game cost top 10
    const topCost = [...games]
        .sort((a, b) => netCost(b) - netCost(a))
        .slice(0, 10);
    const gameCostTooltip = document.getElementById('game-cost-tooltip');
    if (gameCostTooltip) {
        gameCostTooltip.innerHTML = '<h3 class="font-bold mb-1">游戏支出 Top 10</h3><ul>' +
            (topCost.length > 0
                ? topCost.map(g => `<li class="flex justify-between gap-3"><span>${escapeHTML((g.name || '').substring(0, 18))}</span><strong>${formatCurrency(netCost(g))}</strong></li>`).join('')
                : '<li class="text-stone-400">暂无记录</li>') + '</ul>';
    }

    // Playtime top 10 (games only)
    const topPlay = [...games].filter(i => (i.playTime ?? 0) > 0).sort((a, b) => (b.playTime || 0) - (a.playTime || 0)).slice(0, 10);
    const playtimeTooltip = document.getElementById('playtime-tooltip');
    if (playtimeTooltip) {
        playtimeTooltip.innerHTML = '<h3 class="font-bold mb-1">游玩时长 Top 10</h3><ul>' +
            (topPlay.length > 0
                ? topPlay.map(g => `<li class="flex justify-between gap-3"><span>${escapeHTML((g.name || '').substring(0, 18))}</span><strong>${(g.playTime || 0).toFixed(1)}h</strong></li>`).join('')
                : '<li class="text-stone-400">暂无记录</li>') + '</ul>';
    }

    // Cost per hour (most & least expensive)
    const gamesCph = games
        .filter(g => g.playTime > 0 && g.from !== 'free' && g.from !== 'friend')
        .map(g => ({ ...g, cph: netCost(g) / g.playTime }));
    const cheapest = [...gamesCph].sort((a, b) => a.cph - b.cph).slice(0, 5);
    const mostExpensive = [...gamesCph].sort((a, b) => b.cph - a.cph).slice(0, 5);
    const cphTooltip = document.getElementById('cph-tooltip');
    if (cphTooltip) {
        const row = (g) => `<li class="flex justify-between gap-3"><span>${escapeHTML((g.name || '').substring(0, 20))}</span><strong>${formatCurrency(g.cph)}/h</strong></li>`;
        cphTooltip.innerHTML = (gamesCph.length === 0
            ? '<p class="text-stone-400">暂无有时长的付费游戏</p>'
            : '<h3 class="font-bold mb-1">最高时间成本 Top 5</h3><ul>' +
                mostExpensive.map(row).join('') +
                '</ul><h3 class="font-bold mt-2 mb-1">最低时间成本 Top 5</h3><ul>' +
                cheapest.map(row).join('') + '</ul>');
    }

    // Unfinished games value
    const unfinishedGames = games.filter(g => g.status !== 'passed');
    const unfinishedPhysical = unfinishedGames.filter(g => g.type === 'physical').reduce((s, i) => s + netCost(i), 0);
    // `games` already excludes hardware, so only 'physical' needs excluding here.
    const unfinishedDigital = unfinishedGames.filter(g => g.type !== 'physical').reduce((s, i) => s + netCost(i), 0);
    const topUnfinished = [...unfinishedGames].sort((a, b) => netCost(b) - netCost(a)).slice(0, 5);
    const unfinishedTooltip = document.getElementById('unfinished-cost-tooltip');
    if (unfinishedTooltip) {
        let html = `<div class="grid grid-cols-2 gap-1 mb-2"><div>实体: <strong>${formatCurrency(unfinishedPhysical)}</strong></div><div>数字: <strong>${formatCurrency(unfinishedDigital)}</strong></div></div>`;
        html += '<h3 class="font-bold mt-2 mb-1 border-t border-stone-200 pt-1">最贵未完成 Top 5</h3><ul>';
        html += topUnfinished.map(g => `<li class="flex justify-between gap-3"><span>${escapeHTML((g.name || '').substring(0, 20))}</span><strong>${formatCurrency(netCost(g))}</strong></li>`).join('');
        if (topUnfinished.length === 0) html += '<li class="text-stone-400">暂无记录</li>';
        html += '</ul>';
        unfinishedTooltip.innerHTML = html;
    }

    // Game count by platform (games only, dramas have their own card)
    const TYPE_TO_PLATFORM = Object.fromEntries(
        PLATFORM_META.filter(p => p.timeLabel).map(p => [p.type, p.timeLabel])
    );
    const gameCountByType = {};
    games.forEach(i => {
        const platform = TYPE_TO_PLATFORM[i.type];
        if (platform) gameCountByType[platform] = (gameCountByType[platform] || 0) + 1;
    });

    const sortedGameCount = Object.entries(gameCountByType)
        .filter(([_, count]) => count > 0)
        .sort((a, b) => b[1] - a[1]);

    const totalGamesTooltip = document.getElementById('total-games-tooltip');
    if (totalGamesTooltip) {
        const passedGames = games.filter(g => g.status === 'passed');
        const fullyCompletedGames = games.filter(g => g.fullyCompleted === true);

        let html = '<div class="grid grid-cols-3 gap-3">';

        // Left: 全成就 by platform
        html += '<div><h3 class="font-bold mb-1 text-amber-600">全成就</h3>';
        const fcaPlatform = {};
        fullyCompletedGames.forEach(i => {
            const p = TYPE_TO_PLATFORM[i.type] || 'Other';
            fcaPlatform[p] = (fcaPlatform[p] || 0) + 1;
        });
        const sortedFca = Object.entries(fcaPlatform).filter(([_, c]) => c > 0).sort((a, b) => b[1] - a[1]);
        if (sortedFca.length > 0) {
            html += '<ul>' + sortedFca.map(([platform, count]) =>
                `<li class="flex justify-between"><span>${escapeHTML(platform)}</span><strong>${count}</strong></li>`
            ).join('') + '</ul>';
        } else {
            html += '<p class="text-stone-400 text-xs">暂无</p>';
        }
        html += '</div>';

        // Middle: 通关 by platform
        html += '<div><h3 class="font-bold mb-1 text-emerald-600">通关</h3>';
        const passedPlatform = {};
        passedGames.forEach(i => {
            const p = TYPE_TO_PLATFORM[i.type] || 'Other';
            passedPlatform[p] = (passedPlatform[p] || 0) + 1;
        });
        const sortedPassed = Object.entries(passedPlatform).filter(([_, c]) => c > 0).sort((a, b) => b[1] - a[1]);
        if (sortedPassed.length > 0) {
            html += '<ul>' + sortedPassed.map(([platform, count]) =>
                `<li class="flex justify-between"><span>${escapeHTML(platform)}</span><strong>${count}</strong></li>`
            ).join('') + '</ul>';
        } else {
            html += '<p class="text-stone-400 text-xs">暂无</p>';
        }
        html += '</div>';

        // Right: 平台分布
        html += '<div><h3 class="font-bold mb-1 text-sky-700">平台分布</h3>' +
            (sortedGameCount.length > 0
                ? '<ul>' + sortedGameCount.map(([platform, count]) =>
                    `<li class="flex justify-between gap-3"><span>${escapeHTML(platform)}</span><strong>${count}</strong></li>`
                ).join('') + '</ul>'
                : '<p class="text-stone-400 text-xs">暂无</p>') +
            '</div>';

        html += '</div>';
        totalGamesTooltip.innerHTML = html;
    }

    // Drama count by sort/genre
    const dramaCountBySort = {};
    dramas.forEach(i => {
        const sort = i.sort || '未分类';
        dramaCountBySort[sort] = (dramaCountBySort[sort] || 0) + 1;
    });

    const sortedDramaCount = Object.entries(dramaCountBySort)
        .filter(([_, count]) => count > 0)
        .sort((a, b) => b[1] - a[1]);

    const totalDramasTooltip = document.getElementById('total-dramas-tooltip');
    if (totalDramasTooltip) {
        totalDramasTooltip.innerHTML = '<h3 class="font-bold mb-1">剧集分类统计</h3><ul>' +
            (sortedDramaCount.length > 0
                ? sortedDramaCount.map(([sort, count]) => `<li class="flex justify-between gap-3"><span>${escapeHTML(sort)}</span><strong>${count} 部</strong></li>`).join('')
                : '<li class="text-stone-400">暂无记录</li>') + '</ul>';
    }

    // Drama time top 10
    const topDramaTime = [...dramas].filter(i => (i.playTime ?? 0) > 0).sort((a, b) => (b.playTime || 0) - (a.playTime || 0)).slice(0, 10);
    const dramaTimeTooltip = document.getElementById('drama-time-tooltip');
    if (dramaTimeTooltip) {
        dramaTimeTooltip.innerHTML = '<h3 class="font-bold mb-1">观剧时长 Top 10</h3><ul>' +
            (topDramaTime.length > 0
                ? topDramaTime.map(g => `<li class="flex justify-between gap-3"><span>${escapeHTML((g.name || '').substring(0, 18))}</span><strong>${(g.playTime || 0).toFixed(1)}h</strong></li>`).join('')
                : '<li class="text-stone-400">暂无记录</li>') + '</ul>';
    }
};

// --- Smart Tooltip Positioning ---
// Detects viewport edges on hover and flips/shifts tooltip so it stays fully visible.

let tooltipSetupDone = false;

export const setupKpiTooltips = () => {
    if (tooltipSetupDone) return;
    tooltipSetupDone = true;

    const tooltips = document.querySelectorAll('.kpi-tooltip');
    tooltips.forEach(tooltip => {
        const trigger = tooltip.closest('.group');
        if (!trigger) return;

        const positionTooltip = () => {
            // Measure while invisible — disable transition briefly to avoid flash.
            // The tooltip is display:none until hover/focus so hidden boxes cannot
            // widen the document; force it measurable for this synchronous pass.
            const prevTransition = tooltip.style.transition;
            const prevPointerEvents = tooltip.style.pointerEvents;
            const prevDisplay = tooltip.style.display;
            tooltip.style.display = 'block';
            tooltip.style.opacity = '0';
            tooltip.style.transition = 'none';
            tooltip.style.pointerEvents = 'none';

            // Measure at each possible position
            const aboveRect = getRectAt(tooltip, 'above');
            const belowRect = getRectAt(tooltip, 'below');

            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const pad = 8; // px padding from viewport edge

            // Decide vertical: prefer above unless it would overflow top
            let useBelow = false;
            if (aboveRect.top < pad) {
                useBelow = true;
            }
            // If below would overflow bottom but above fits, stay above
            if (belowRect.bottom > vh - pad && aboveRect.top >= pad) {
                useBelow = false;
            }
            // Last resort: if both overflow, pick the one with more room
            if (aboveRect.top < pad && belowRect.bottom > vh - pad) {
                useBelow = (vh - belowRect.bottom) > (aboveRect.top);
            }

            // Decide horizontal: right-align if it overflows right edge
            let useRight = false;
            const targetRect = useBelow ? belowRect : aboveRect;
            if (targetRect.right > vw - pad) {
                useRight = true;
            }
            // But if left-aligned fits better than right-aligned...
            // (only check if right-aligned would overflow left)
            if (useRight) {
                const rightRect = getRectAt(tooltip, useBelow ? 'below-right' : 'above-right');
                if (rightRect.left < pad) {
                    useRight = false; // keep left-aligned
                }
            }

            // Apply classes
            tooltip.classList.remove('kpi-tooltip-above', 'kpi-tooltip-below', 'kpi-tooltip-right');
            tooltip.classList.add(useBelow ? 'kpi-tooltip-below' : 'kpi-tooltip-above');
            if (useRight) tooltip.classList.add('kpi-tooltip-right');

            // Restore transition (CSS :hover/:focus-within handles opacity)
            tooltip.style.transition = prevTransition;
            tooltip.style.pointerEvents = prevPointerEvents;
            tooltip.style.display = prevDisplay;
            tooltip.style.opacity = '';
        };

        trigger.addEventListener('mouseenter', positionTooltip);
        // Keyboard users get the same edge-aware placement through focus.
        trigger.addEventListener('focusin', positionTooltip);
    });
};

// Helper: simulate tooltip position and return its bounding rect
function getRectAt(tooltip, position) {
    // Save current classes
    const hadAbove = tooltip.classList.contains('kpi-tooltip-above');
    const hadBelow = tooltip.classList.contains('kpi-tooltip-below');
    const hadRight = tooltip.classList.contains('kpi-tooltip-right');

    tooltip.classList.remove('kpi-tooltip-above', 'kpi-tooltip-below', 'kpi-tooltip-right');

    switch (position) {
        case 'above':
            tooltip.classList.add('kpi-tooltip-above');
            break;
        case 'below':
            tooltip.classList.add('kpi-tooltip-below');
            break;
        case 'above-right':
            tooltip.classList.add('kpi-tooltip-above', 'kpi-tooltip-right');
            break;
        case 'below-right':
            tooltip.classList.add('kpi-tooltip-below', 'kpi-tooltip-right');
            break;
    }

    const rect = tooltip.getBoundingClientRect();

    // Restore
    tooltip.classList.remove('kpi-tooltip-above', 'kpi-tooltip-below', 'kpi-tooltip-right');
    if (hadAbove) tooltip.classList.add('kpi-tooltip-above');
    if (hadBelow) tooltip.classList.add('kpi-tooltip-below');
    if (hadRight) tooltip.classList.add('kpi-tooltip-right');

    return rect;
}
