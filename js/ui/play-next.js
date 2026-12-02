import { items } from '../core/state.js';
import { escapeHTML } from '../core/utils.js';
import { openModal, closeModal, onModalClose } from './modals.js';
import { isAdmin } from './auth.js';
import {
    getAIRecommendations, cancelAIRequest,
    isThinkingMode, setThinkingMode, AI_MODEL
} from '../services/recommendations.js';

/**
 * Setup the "接下来" (Play Next) modal.
 */
export const setupPlayNextModal = () => {
    const playNextBtn = document.getElementById('play-next-btn');
    const playNextModal = document.getElementById('play-next-modal');
    const closeBtn = document.getElementById('close-play-next-modal-btn');
    const myPlayNextList = document.getElementById('my-play-next-list');
    const aiRecommendationsList = document.getElementById('ai-recommendations-list');
    const aiPromptInput = document.getElementById('ai-prompt-input');
    const aiPromptSendBtn = document.getElementById('ai-prompt-send-btn');
    const myBacklogTitle = document.getElementById('my-backlog-title');
    const myBacklogToggleIcon = document.getElementById('my-backlog-toggle-icon');
    const myBacklogCount = document.getElementById('my-backlog-count');

    // --- AI settings elements ---
    const settingsToggle = document.getElementById('ai-settings-toggle');
    const settingsPanel = document.getElementById('ai-settings-panel');
    const thinkingModeCheckbox = document.getElementById('ai-thinking-mode-checkbox');
    const settingsStatus = document.getElementById('ai-settings-status');

    if (!playNextBtn || !playNextModal) return;

    // --- Init settings panel state ---
    const refreshSettingsUI = () => {
        const thinking = isThinkingMode();
        if (thinkingModeCheckbox) thinkingModeCheckbox.checked = thinking;
        if (!settingsStatus) return;
        settingsStatus.dataset.tone = 'ok';
        settingsStatus.textContent = `✨ Firebase AI Logic · ${AI_MODEL}（思考深度：${thinking ? '中等 MEDIUM' : '最低 LOW'}）`;
    };

    // Settings toggle
    if (settingsToggle && settingsPanel) {
        settingsToggle.addEventListener('click', () => {
            const open = settingsPanel.classList.toggle('hidden') === false;
            settingsToggle.setAttribute('aria-expanded', String(open));
            refreshSettingsUI();
        });
    }

    // Thinking mode toggle
    if (thinkingModeCheckbox) {
        thinkingModeCheckbox.addEventListener('change', () => {
            setThinkingMode(thinkingModeCheckbox.checked);
            refreshSettingsUI();
        });
    }

    // AI column visibility follows the current role even if auth changes while
    // the modal is open.
    const applyAiVisibility = () => {
        const aiSection = document.getElementById('ai-section');
        const aiGrid = aiSection ? aiSection.parentElement : null;
        const aiAllowed = isAdmin();
        if (aiSection) aiSection.classList.toggle('hidden', !aiAllowed);
        if (aiGrid) {
            aiGrid.classList.toggle('md:grid-cols-2', aiAllowed);
            aiGrid.classList.toggle('md:grid-cols-1', !aiAllowed);
        }
    };
    document.addEventListener('authchange', () => {
        if (!playNextModal.classList.contains('hidden')) applyAiVisibility();
    });

    // --- Backlog toggle (mouse + keyboard) ---
    if (myBacklogTitle && myPlayNextList && myBacklogToggleIcon) {
        const toggleBacklog = () => {
            const collapsed = myPlayNextList.classList.toggle('hidden');
            myBacklogToggleIcon.classList.toggle('rotate-180', collapsed);
            myBacklogTitle.setAttribute('aria-expanded', String(!collapsed));
        };
        myBacklogTitle.addEventListener('click', toggleBacklog);
        myBacklogTitle.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            toggleBacklog();
        });
    }

    // --- Open modal ---
    playNextBtn.addEventListener('click', () => {
        const backlog = items
            .filter(i => i.status === 'backlog' && i.type !== 'hardware')
            .sort((a, b) => (b.rating || 0) - (a.rating || 0) || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'));
        const myBacklogGames = backlog.filter(i => i.type !== 'drama');
        const myBacklogDramas = backlog.filter(i => i.type === 'drama');

        if (aiRecommendationsList) {
            aiRecommendationsList.classList.add('hidden');
            aiRecommendationsList.innerHTML = '';
        }

        const container = document.getElementById('my-backlog-container');
        if (container) container.classList.remove('hidden');
        if (myPlayNextList) myPlayNextList.classList.remove('hidden');
        if (myBacklogTitle) myBacklogTitle.setAttribute('aria-expanded', 'true');
        if (myBacklogToggleIcon) myBacklogToggleIcon.classList.remove('rotate-180');
        if (myBacklogCount) {
            myBacklogCount.textContent = `(${myBacklogGames.length + myBacklogDramas.length})`;
        }

        if (myPlayNextList) {
            let html = '';
            if (myBacklogGames.length > 0) {
                html += `<p class="backlog-group-title backlog-group-game">🎮 待玩游戏 · ${myBacklogGames.length}</p>`;
                html += myBacklogGames.map(g => `<p class="backlog-item">${escapeHTML(g.name)}</p>`).join('');
            }
            if (myBacklogDramas.length > 0) {
                html += `<p class="backlog-group-title backlog-group-drama">📺 待看剧集 · ${myBacklogDramas.length}</p>`;
                html += myBacklogDramas.map(g => `<p class="backlog-item backlog-item-drama">${escapeHTML(g.name)}</p>`).join('');
            }
            if (!html) {
                html = '<div class="empty-state is-visible"><i class="fas fa-mug-hot" aria-hidden="true"></i><p>你还没有待玩/待看的内容。</p></div>';
            }
            myPlayNextList.innerHTML = html;
        }

        if (aiPromptInput) aiPromptInput.value = '';
        // Hide settings panel on open
        if (settingsPanel) settingsPanel.classList.add('hidden');
        if (settingsToggle) settingsToggle.setAttribute('aria-expanded', 'false');

        // AI panel stays admin-only: Firebase Auth restricts sign-in to the
        // admin account, and AI Logic enforces Authenticated-Users Mode.
        applyAiVisibility();
        refreshSettingsUI();
        openModal(playNextModal);
    });

    // --- Close modal ---
    if (closeBtn) {
        closeBtn.addEventListener('click', () => closeModal(playNextModal));
    }

    // --- AI recommendation request ---
    let aiRequestPending = false;
    let requestSeq = 0;
    let elapsedTimer = null;

    const clearElapsedTimer = () => {
        if (elapsedTimer !== null) {
            clearInterval(elapsedTimer);
            elapsedTimer = null;
        }
    };

    // Escape and backdrop clicks must cancel an in-flight request too, and unlock the UI.
    onModalClose(playNextModal, () => {
        requestSeq += 1;
        aiRequestPending = false;
        clearElapsedTimer();
        cancelAIRequest();
        if (aiPromptSendBtn) {
            aiPromptSendBtn.disabled = false;
            aiPromptSendBtn.removeAttribute('aria-busy');
        }
    });

    const sendRequest = async () => {
        if (aiRequestPending) return;
        const customPrompt = aiPromptInput?.value || '';
        const mySeq = ++requestSeq;

        aiRequestPending = true;
        clearElapsedTimer();
        let streamingStarted = false;
        const startedAt = Date.now();

        if (aiPromptSendBtn) {
            aiPromptSendBtn.disabled = true;
            aiPromptSendBtn.setAttribute('aria-busy', 'true');
        }
        if (aiRecommendationsList) {
            aiRecommendationsList.classList.remove('hidden');
            aiRecommendationsList.innerHTML = '<div class="flex justify-center items-center h-24"><p id="ai-loading-text" class="play-next-muted animate-pulse">🤖 正在向 AI 咨询中，请稍候…（已等待 0 秒）</p></div>';
        }

        elapsedTimer = setInterval(() => {
            if (mySeq !== requestSeq || !aiRequestPending) {
                clearElapsedTimer();
                return;
            }
            const loadingText = document.getElementById('ai-loading-text');
            if (!loadingText) return;
            const elapsed = Math.floor((Date.now() - startedAt) / 1000);
            loadingText.textContent = streamingStarted
                ? `🤖 AI 正在输出推荐结果…（已等待 ${elapsed} 秒）`
                : `🤖 正在向 AI 咨询中，请稍候…（已等待 ${elapsed} 秒）`;
        }, 1000);

        try {
            const result = await getAIRecommendations(customPrompt, {
                onChunk: () => {
                    if (mySeq !== requestSeq || !aiRequestPending) return;
                    streamingStarted = true;
                    const loadingText = document.getElementById('ai-loading-text');
                    if (loadingText) {
                        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
                        loadingText.textContent = `🤖 AI 正在输出推荐结果…（已等待 ${elapsed} 秒）`;
                    }
                },
            });
            if (mySeq !== requestSeq) return;

            if (!aiRecommendationsList) return;

            if (result.error) {
                aiRecommendationsList.innerHTML = `<div class="ai-error" role="alert">${escapeHTML(result.error)}</div>`;
            } else if (result.recommendations && result.recommendations.length > 0) {
                // Collapse backlog to make room for AI results; the title toggle
                // still restores it.
                if (myPlayNextList) myPlayNextList.classList.add('hidden');
                if (myBacklogTitle) myBacklogTitle.setAttribute('aria-expanded', 'false');
                if (myBacklogToggleIcon) myBacklogToggleIcon.classList.add('rotate-180');

                aiRecommendationsList.innerHTML = result.recommendations
                    .map(rec => {
                        const isDrama = rec.type === '剧集';
                        const icon = isDrama ? '📺' : '🎮';
                        return `<div class="ai-rec-card${isDrama ? ' ai-rec-card-drama' : ''}"><h4>${icon} ${escapeHTML(rec.name)}</h4><p>${escapeHTML(rec.reason)}</p></div>`;
                    })
                    .join('');
            } else {
                aiRecommendationsList.innerHTML = '<p class="play-next-muted text-center py-6">AI 暂时没有找到合适的推荐。</p>';
            }
        } catch (error) {
            if (mySeq !== requestSeq) return;
            console.error('AI recommendation request failed:', error);
            if (aiRecommendationsList) {
                aiRecommendationsList.innerHTML = '<div class="ai-error" role="alert">请求失败，请检查网络连接后重试。</div>';
            }
        } finally {
            if (mySeq === requestSeq) {
                clearElapsedTimer();
                aiRequestPending = false;
                if (aiPromptSendBtn) {
                    aiPromptSendBtn.disabled = false;
                    aiPromptSendBtn.removeAttribute('aria-busy');
                }
            }
        }
    };

    if (aiPromptSendBtn) {
        aiPromptSendBtn.addEventListener('click', sendRequest);
    }
    if (aiPromptInput) {
        aiPromptInput.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' || e.isComposing) return;
            e.preventDefault();
            sendRequest();
        });
    }
};
