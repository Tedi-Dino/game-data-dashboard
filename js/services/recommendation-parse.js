/**
 * Pure parsing and prompt-preparation helpers for AI recommendation responses.
 *
 * Kept free of Firebase / browser-global imports so it can be unit tested
 * with `node --test` (see tools/tests/recommendations.test.mjs).
 */

const UNPASSED_STATUS_PRIORITY = { playing: 0, backlog: 1 };

const joinLinesWithinLimit = (lines, maxLength) => {
    if (!Array.isArray(lines) || lines.length === 0) return '';
    if (!Number.isFinite(maxLength) || maxLength <= 0) return lines.join('\n');
    const kept = [];
    let length = 0;
    for (const line of lines) {
        const addition = kept.length === 0 ? line.length : line.length + 1;
        if (length + addition > maxLength) break;
        kept.push(line);
        length += addition;
    }
    return kept.join('\n');
};

const dateOrderValue = (item) => {
    const raw = item?.passDate || item?.purchaseDate || '';
    const parsed = Date.parse(String(raw));
    return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Build the four prompt list strings capped under the Cloud Function's 10,000-char limit.
 */
export const buildRecommendationFields = (items = [], statusMap = {}, maxFieldLength = 9500) => {
    const list = Array.isArray(items) ? items : [];

    const byPassedOrder = (a, b) =>
        dateOrderValue(b) - dateOrderValue(a) || (b?.rating || 0) - (a?.rating || 0);

    const byUnpassedOrder = (a, b) => {
        const pa = UNPASSED_STATUS_PRIORITY[a?.status] ?? 2;
        const pb = UNPASSED_STATUS_PRIORITY[b?.status] ?? 2;
        return pa - pb || dateOrderValue(b) - dateOrderValue(a);
    };

    const passedGames = joinLinesWithinLimit(
        list
            .filter(i => i.status === 'passed' && i.type !== 'hardware' && i.type !== 'drama')
            .sort(byPassedOrder)
            .map(i => `《${i.name}》 (用户评分: ${i.rating || '未评'}/10)`),
        maxFieldLength
    );

    const unpassedGames = joinLinesWithinLimit(
        list
            .filter(i => i.status !== 'passed' && i.type !== 'hardware' && i.type !== 'drama')
            .sort(byUnpassedOrder)
            .map(i => `《${i.name}》 (状态: ${statusMap[i.status] || i.status || '未知'})`),
        maxFieldLength
    );

    const passedDramas = joinLinesWithinLimit(
        list
            .filter(i => i.status === 'passed' && i.type === 'drama')
            .sort(byPassedOrder)
            .map(i => `《${i.name}》 (用户评分: ${i.rating || '未评'}/10, 类型: ${i.sort || '未分类'})`),
        maxFieldLength
    );

    const unpassedDramas = joinLinesWithinLimit(
        list
            .filter(i => i.status !== 'passed' && i.type === 'drama')
            .sort(byUnpassedOrder)
            .map(i => `《${i.name}》 (状态: ${statusMap[i.status] || i.status || '未知'})`),
        maxFieldLength
    );

    return { passedGames, unpassedGames, passedDramas, unpassedDramas };
};

const NON_FALLBACK_CODES = new Set([
    'permission-denied',
    'invalid-argument',
    'resource-exhausted',
    'unauthenticated',
    'failed-precondition',
]);

/**
 * Only fall back to direct browser DeepSeek calls for transport/service outages,
 * not for server-enforced auth, validation, or rate-limit rejections.
 */
export const isCloudFallbackEligible = (errorCode) => {
    const normalized = String(errorCode || '').replace(/^functions\//, '');
    if (!normalized) return true;
    return !NON_FALLBACK_CODES.has(normalized);
};

/**
 * Parse AI response text into recommendations array.
 *
 * The model output is not guaranteed to be clean JSON: it may be wrapped in
 * markdown fences, prefixed with prose, or followed by trailing commentary.
 * We locate the first balanced JSON array by tracking bracket depth (ignoring
 * brackets inside string literals) before handing it to JSON.parse.
 *
 * @param {string} text Raw model output.
 * @returns {{recommendations: Array<{name: string, reason: string, type: string}>} | {error: string}}
 */
export const parseRecommendations = (text) => {
    // Strip markdown code fences if present
    let cleaned = (text || '').trim();
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');

    // Find the first complete JSON array by tracking bracket depth
    const startIdx = cleaned.indexOf('[');
    if (startIdx !== -1) {
        let depth = 0;
        let inString = false;
        let escaped = false;
        for (let i = startIdx; i < cleaned.length; i++) {
            const ch = cleaned[i];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (ch === '\\') {
                escaped = true;
                continue;
            }
            if (ch === '"') {
                inString = !inString;
                continue;
            }
            if (inString) continue;
            if (ch === '[') depth++;
            else if (ch === ']') {
                depth--;
                if (depth === 0) {
                    cleaned = cleaned.substring(startIdx, i + 1);
                    break;
                }
            }
        }
    }

    try {
        const recommendations = JSON.parse(cleaned);
        // Validate: each item must have name, reason, and type
        if (Array.isArray(recommendations) && recommendations.every(r => r.name && r.reason && r.type)) {
            return { recommendations };
        }
        // If type is missing, fill in a default
        if (Array.isArray(recommendations) && recommendations.every(r => r.name && r.reason)) {
            const fixed = recommendations.map(r => ({ type: '游戏', ...r }));
            return { recommendations: fixed };
        }
        throw new Error('Invalid structure');
    } catch (e) {
        console.error('Failed to parse AI response as JSON:', text, e);
        return { error: 'AI返回的格式不正确，无法解析推荐内容。' };
    }
};
