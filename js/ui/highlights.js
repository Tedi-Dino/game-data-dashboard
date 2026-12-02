import { items } from '../core/state.js';
import { TYPE_MAP, STATUS_MAP, STATUS_META, DRAMA_STATUS_MAP } from '../config/constants.js';
import { escapeHTML } from '../core/utils.js';
import { isGameItem } from './table-utils.js';
import { openListModal, handleEditItem } from './data-table.js';
import { isAdmin } from './auth.js';
import { wireSegmentedControl } from './dom-helpers.js';

let activeTab = 'playing';

/**
 * Render the Screen 1 "当前动态与状态分布" card:
 * clickable status bar + legend, plus playing / high-rated / backlog list.
 */
export const renderHighlights = () => {
    const games = items.filter(isGameItem);
    const counts = {
        playing: games.filter((g) => g.status === 'playing').length,
        passed: games.filter((g) => g.status === 'passed').length,
        backlog: games.filter((g) => g.status === 'backlog').length,
        abandoned: games.filter((g) => g.status === 'abandoned').length,
    };
    const total = counts.playing + counts.passed + counts.backlog + counts.abandoned || 1;

    const barEl = document.getElementById('status-distribution-bar');
    const legendEl = document.getElementById('status-legend');

    if (barEl) {
        barEl.innerHTML = STATUS_META.map((def) => {
            const count = counts[def.key];
            const pct = ((count / total) * 100).toFixed(1);
            return `<button type="button" class="status-bar-seg" data-open-status="${def.key}" style="width:${pct}%;background:${def.color}" title="${def.label}: ${count} 款 (${pct}%)" aria-label="查看${def.label}游戏 (${count} 款)"></button>`;
        }).join('');
    }

    if (legendEl) {
        legendEl.innerHTML = STATUS_META.map((def) =>
            `<button type="button" class="status-legend-item" data-open-status="${def.key}"><span class="status-dot" style="background:${def.color}"></span><span>${def.label}</span><strong>${counts[def.key]}</strong></button>`
        ).join('');
    }

    const listEl = document.getElementById('highlights-list');
    if (!listEl) return;

    let rows = [];
    if (activeTab === 'playing') {
        rows = items
            .filter((i) => i.type !== 'hardware' && i.status === 'playing')
            .sort((a, b) => (b.playTime || 0) - (a.playTime || 0));
    } else if (activeTab === 'highRated') {
        rows = items
            .filter((i) => i.type !== 'hardware' && (i.rating || 0) >= 8.5)
            .sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.playTime || 0) - (a.playTime || 0))
            .slice(0, 15);
    } else {
        rows = items
            .filter((i) => i.type !== 'hardware' && i.status === 'backlog')
            .sort((a, b) => String(b.purchaseDate || '').localeCompare(String(a.purchaseDate || '')));
    }

    if (rows.length === 0) {
        listEl.innerHTML = '<div class="highlights-empty">当前分类暂无记录</div>';
        return;
    }

    listEl.innerHTML = rows.map((item) => {
        const typeLabel = TYPE_MAP[item.type] || item.type || '其他';
        const statusText = item.type === 'drama'
            ? (DRAMA_STATUS_MAP[item.status] || '—')
            : (STATUS_MAP[item.status] || '—');
        const metric = activeTab === 'highRated'
            ? `★ ${item.rating}`
            : (activeTab === 'backlog'
                ? (item.purchaseDate || '待开启')
                : `${(item.playTime || 0).toFixed(1)}h`);
        const trophy = item.fullyCompleted
            ? '<span class="ant-gold-badge" title="已全成就通关">全成就</span>'
            : '';

        return `
            <button type="button" class="highlight-row" data-fb-id="${escapeHTML(item.fb_id)}">
                <div class="highlight-main">
                    <span class="highlight-name">${escapeHTML(item.name || '')}</span>
                    <span class="highlight-meta">${escapeHTML(typeLabel)} · ${escapeHTML(item.sort || '未分类')} · ${escapeHTML(statusText)} ${trophy}</span>
                </div>
                <span class="highlight-metric">${escapeHTML(metric)}</span>
            </button>
        `;
    }).join('');
};

/** Wire segmented tabs, completion cell shortcut, delegated status filter clicks, and row clicks. */
export const setupHighlights = () => {
    wireSegmentedControl(
        '[data-highlight-tab]',
        (btn) => btn.dataset.highlightTab || 'playing',
        (tab) => {
            activeTab = tab;
            renderHighlights();
        }
    );

    const completionCell = document.getElementById('kpi-completion-cell');
    if (completionCell) {
        const openPassed = () => openListModal('games', { status: 'passed' });
        completionCell.addEventListener('click', openPassed);
        completionCell.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            openPassed();
        });
    }

    const card = document.getElementById('highlights-card');
    if (!card) return;

    card.addEventListener('click', (e) => {
        const statusBtn = e.target.closest('[data-open-status]');
        if (statusBtn) {
            openListModal(null, { status: statusBtn.dataset.openStatus });
            return;
        }
        const rowBtn = e.target.closest('[data-fb-id]');
        if (!rowBtn) return;
        const fbId = rowBtn.dataset.fbId;
        const item = items.find((i) => i.fb_id === fbId);
        if (!item) return;
        if (isAdmin()) handleEditItem(fbId);
        else openListModal(null, { search: item.name || '' });
    });
};
