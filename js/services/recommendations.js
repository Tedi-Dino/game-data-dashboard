import { getGenerativeModel, Schema, ThinkingLevel } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js';
import { ai, auth } from '../config/firebase.js';
import { items } from '../core/state.js';
import { STATUS_MAP, FEATURES } from '../config/constants.js';
import {
    parseRecommendations,
    buildRecommendationFields,
} from './recommendation-parse.js';

export const AI_MODEL = 'gemini-4-hydrogen';

const THINKING_MODE_STORAGE = 'ai_thinking_mode';
const LEGACY_THINKING_MODE_STORAGE = 'deepseek_thinking_mode';

export const isThinkingMode = () => {
    const val = localStorage.getItem(THINKING_MODE_STORAGE);
    if (val !== null) return val === 'true';
    return localStorage.getItem(LEGACY_THINKING_MODE_STORAGE) === 'true';
};

export const setThinkingMode = (enabled) => {
    localStorage.setItem(THINKING_MODE_STORAGE, enabled ? 'true' : 'false');
    localStorage.removeItem(LEGACY_THINKING_MODE_STORAGE);
};

// Active AbortController for cancelling in-flight requests
let activeAbortController = null;

const AI_REQUEST_TIMEOUT_MS = 120 * 1000;
const AI_THINKING_TIMEOUT_MS = 180 * 1000;
const MAX_PROMPT_LENGTH = 500;

const RECOMMENDATION_SCHEMA = Schema.array({
    items: Schema.object({
        properties: {
            name: Schema.string(),
            reason: Schema.string(),
            type: Schema.enumString({ enum: ['游戏', '剧集'] }),
        },
    }),
});

/**
 * Cancel any in-flight AI request.
 */
export const cancelAIRequest = () => {
    if (activeAbortController) {
        activeAbortController.abort();
        activeAbortController = null;
    }
};

/**
 * Build the prompt string from current game and drama data.
 */
const buildPrompt = (customPrompt) => {
    const { passedGames, unpassedGames, passedDramas, unpassedDramas } = buildRecommendationFields(items, STATUS_MAP);

    return { passedGames, unpassedGames, passedDramas, unpassedDramas, prompt: `你是一个资深的影音娱乐推荐助手。请分析一个用户的游戏和剧集数据。

### 用户【已通关】的游戏 (包含用户评分 1-10分):
${passedGames || "无"}

### 用户【未通关】的游戏 (包含当前状态):
${unpassedGames || "无"}

### 用户【已看完】的剧集 (包含用户评分 1-10分和类型):
${passedDramas || "无"}

### 用户【未看完】的剧集 (包含当前状态):
${unpassedDramas || "无"}

### 用户的额外需求:
${customPrompt || "无特定需求，请综合推荐。"}

### 你的任务:
请根据用户的数据（特别是高分内容）来分析他的品味，并结合他的【额外需求】，为他推荐4款游戏和1部剧集。
1.  **首要目标**: 优先从"未通关/未看完"列表中推荐最匹配的内容。
2.  **次要目标**: 如果"额外需求"很明确（例如 "想玩xx类型"或"想看xx类型的剧"），并且列表中没有匹配的，**请推荐不在该列表中的新内容**。
3.  如果"额外需求"为空，请主要从"未通关/未看完"列表中推荐。
4.  理由应简短（不超过50字），并说明为什么推荐。
5.  按推荐优先级从高到低排序。
6.  请在推荐中标明类型（游戏或剧集）。

请严格按照以下JSON格式返回，不要包含任何多余的解释、代码块标记或标题。
[
  {"name": "游戏名1", "reason": "推荐理由1...", "type": "游戏"},
  {"name": "游戏名2", "reason": "推荐理由2...", "type": "游戏"},
  {"name": "游戏名3", "reason": "推荐理由3...", "type": "游戏"},
  {"name": "游戏名4", "reason": "推荐理由4...", "type": "游戏"},
  {"name": "剧集名1", "reason": "推荐理由5...", "type": "剧集"}
]` };
};

const formatAIError = (error, wasTimedOut, timeoutSeconds) => {
    if (error?.name === 'AbortError' || error?.code === 'fetch-aborted') {
        return wasTimedOut()
            ? `AI 请求超时（${timeoutSeconds} 秒），请检查网络后重试。`
            : '请求已取消。';
    }

    const code = String(error?.code || '');
    const message = String(error?.message || '');
    const combined = `${code} ${message}`.toLowerCase();

    if (combined.includes('401') || combined.includes('unauthenticated')) {
        return 'AI 推荐需要先登录管理员账号，请重新登录后重试。';
    }
    if (
        (FEATURES.APP_CHECK && (combined.includes('app check') || combined.includes('appcheck') || combined.includes('failed-precondition')))
        || combined.includes('403')
        || combined.includes('permission_denied')
        || combined.includes('permission-denied')
        || combined.includes('api-not-enabled')
    ) {
        const rawDetail = (code || message).replace(/\s+/g, ' ').trim();
        const shortDetail = rawDetail.length > 160 ? `${rawDetail.slice(0, 160)}...` : rawDetail;
        const suffix = shortDetail ? `（${shortDetail}）` : '';
        return `调用 AI 服务失败：请确认人机验证（App Check / Google reCAPTCHA）已通过，且控制台已开通 Firebase AI Logic（Gemini Developer API）。${suffix}`;
    }
    if (combined.includes('429') || combined.includes('resource-exhausted') || combined.includes('quota')) {
        return 'AI 请求过于频繁或配额已达上限，请稍后再试。';
    }
    if (combined.includes('network') || combined.includes('failed to fetch') || combined.includes('unavailable')) {
        return '无法连接到 Firebase AI 服务，请检查网络或代理后重试。';
    }
    return `调用 AI 服务失败${code ? ` [${code}]` : ''}: ${message || '未知错误'}`;
};

/**
 * Get AI game recommendations directly via Firebase AI Logic (Gemini Developer API).
 * Protected server-side by Firebase Authentication (admin-only) + App Check.
 * @param {string} customPrompt
 * @param {{ onChunk?: () => void }} [options]
 * @returns {Promise<{ recommendations?: Array, error?: string }>}
 */
export const getAIRecommendations = async (customPrompt = '', { onChunk } = {}) => {
    if (!auth?.currentUser) {
        return { error: '请先使用管理员账号登录后再使用 AI 推荐功能。' };
    }
    if (!ai) {
        return { error: 'Firebase AI Logic 未初始化，请刷新页面后重试。' };
    }

    const normalizedPrompt = String(customPrompt ?? '');
    if (normalizedPrompt.length > MAX_PROMPT_LENGTH) {
        return { error: `自定义需求不能超过${MAX_PROMPT_LENGTH}个字符。` };
    }

    const { unpassedGames, unpassedDramas, prompt } = buildPrompt(normalizedPrompt);
    if (!unpassedGames && !unpassedDramas && !normalizedPrompt.trim()) {
        return { recommendations: [{ name: '太棒了！', reason: '您的待玩/待看清单已经一干二净！', type: '消息' }] };
    }

    cancelAIRequest();
    const controller = new AbortController();
    activeAbortController = controller;
    let timedOut = false;
    const thinking = isThinkingMode();
    const timeoutMs = thinking ? AI_THINKING_TIMEOUT_MS : AI_REQUEST_TIMEOUT_MS;
    const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, timeoutMs);

    try {
        const model = getGenerativeModel(ai, {
            model: AI_MODEL,
            generationConfig: {
                temperature: 0.3,
                maxOutputTokens: thinking ? 8192 : 4096,
                responseMimeType: 'application/json',
                responseSchema: RECOMMENDATION_SCHEMA,
                thinkingConfig: {
                    // gemini-4-hydrogen supports LOW/MEDIUM/HIGH/XHIGH (not MINIMAL)
                    thinkingLevel: thinking ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
                },
            },
        });

        const streamResult = await model.generateContentStream(prompt, {
            signal: controller.signal,
            timeout: timeoutMs,
        });

        let streamedText = '';
        let notifiedChunk = false;
        for await (const chunk of streamResult.stream) {
            const piece = typeof chunk?.text === 'function' ? chunk.text() : '';
            if (piece) {
                streamedText += piece;
                if (!notifiedChunk) {
                    notifiedChunk = true;
                    if (typeof onChunk === 'function') {
                        try { onChunk(); } catch {}
                    }
                }
            }
        }

        const finalResponse = await streamResult.response;
        const textContent = finalResponse?.text?.() || streamedText;
        if (!textContent) {
            return { error: 'Gemini AI 返回了空响应。' };
        }

        return parseRecommendations(textContent);
    } catch (error) {
        console.error('Firebase AI Logic request failed:', error);
        return { error: formatAIError(error, () => timedOut, timeoutMs / 1000) };
    } finally {
        clearTimeout(timeoutId);
        if (activeAbortController === controller) {
            activeAbortController = null;
        }
    }
};
