/**
 * A3: unit tests for AI recommendation parsing.
 *
 * These import the REAL production module (js/services/recommendation-parse.js)
 * so a regression in parsing logic actually fails the suite.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    parseRecommendations,
    buildRecommendationFields,
    isCloudFallbackEligible,
} from '../../js/services/recommendation-parse.js';

test('parseRecommendations: parses a plain JSON array', () => {
    const text = '[{"name":"A","reason":"r1","type":"游戏"},{"name":"B","reason":"r2","type":"剧集"}]';
    const result = parseRecommendations(text);
    assert.equal(result.error, undefined);
    assert.equal(result.recommendations.length, 2);
    assert.equal(result.recommendations[1].type, '剧集');
});

test('parseRecommendations: strips markdown code fences', () => {
    const text = '```json\n[{"name":"A","reason":"r1","type":"游戏"}]\n```';
    const result = parseRecommendations(text);
    assert.equal(result.error, undefined);
    assert.equal(result.recommendations[0].name, 'A');
});

test('parseRecommendations: tolerates prose before and after the array', () => {
    const text = '好的，以下是推荐：\n[{"name":"A","reason":"r1","type":"游戏"}]\n希望对你有帮助！';
    const result = parseRecommendations(text);
    assert.equal(result.error, undefined);
    assert.equal(result.recommendations.length, 1);
});

test('parseRecommendations: ignores brackets inside string literals', () => {
    // The "]" inside the reason string must not terminate the array early.
    const text = '[{"name":"A","reason":"见 [附录] ] 说明","type":"游戏"}]';
    const result = parseRecommendations(text);
    assert.equal(result.error, undefined);
    assert.equal(result.recommendations[0].reason, '见 [附录] ] 说明');
});

test('parseRecommendations: handles escaped quotes in strings', () => {
    const text = '[{"name":"A","reason":"他说\\"好玩\\"","type":"游戏"}]';
    const result = parseRecommendations(text);
    assert.equal(result.error, undefined);
    assert.equal(result.recommendations[0].reason, '他说"好玩"');
});

test('parseRecommendations: defaults missing type to 游戏', () => {
    const text = '[{"name":"A","reason":"r1"}]';
    const result = parseRecommendations(text);
    assert.equal(result.error, undefined);
    assert.equal(result.recommendations[0].type, '游戏');
});

test('parseRecommendations: returns error for non-JSON text', () => {
    const result = parseRecommendations('抱歉，我无法生成推荐。');
    assert.ok(result.error);
    assert.equal(result.recommendations, undefined);
});

test('parseRecommendations: returns error when required fields are missing', () => {
    // reason is missing -> neither validation branch passes
    const result = parseRecommendations('[{"name":"A","type":"游戏"}]');
    assert.ok(result.error);
});

test('parseRecommendations: returns error for empty / null input', () => {
    assert.ok(parseRecommendations('').error);
    assert.ok(parseRecommendations(null).error);
    assert.ok(parseRecommendations(undefined).error);
});

test('buildRecommendationFields: caps fields within maxFieldLength and prioritizes recent/active items', () => {
    const items = [
        { name: 'OldPassed', type: 'steam', status: 'passed', passDate: '2023-01-01', rating: 9 },
        { name: 'NewPassed', type: 'steam', status: 'passed', passDate: '2026-10-01', rating: 8 },
        { name: 'BacklogGame', type: 'steam', status: 'backlog', purchaseDate: '2025-05-01' },
        { name: 'PlayingGame', type: 'steam', status: 'playing', purchaseDate: '2024-01-01' },
        { name: 'PassedDrama', type: 'drama', status: 'passed', passDate: '2026-09-01', rating: 9, sort: '动画' },
        { name: 'Hardware', type: 'hardware', status: 'empty' },
    ];
    const statusMap = { playing: '进行中', backlog: '待玩', passed: '已完成' };

    const full = buildRecommendationFields(items, statusMap, 9500);
    assert.ok(full.passedGames.startsWith('《NewPassed》'));
    assert.ok(full.unpassedGames.startsWith('《PlayingGame》'));
    assert.match(full.passedDramas, /《PassedDrama》.*动画/);
    assert.equal(full.passedGames.includes('Hardware'), false);
    assert.equal(full.unpassedGames.includes('Hardware'), false);

    // Cap to fit only the first item
    const capped = buildRecommendationFields(items, statusMap, 30);
    assert.ok(capped.passedGames.length <= 30);
    assert.ok(capped.passedGames.includes('NewPassed'));
    assert.equal(capped.passedGames.includes('OldPassed'), false);
});

test('isCloudFallbackEligible: blocks fallback on auth/validation/quota errors and allows outages', () => {
    assert.equal(isCloudFallbackEligible('permission-denied'), false);
    assert.equal(isCloudFallbackEligible('functions/resource-exhausted'), false);
    assert.equal(isCloudFallbackEligible('functions/invalid-argument'), false);
    assert.equal(isCloudFallbackEligible('unauthenticated'), false);
    assert.equal(isCloudFallbackEligible('failed-precondition'), false);
    assert.equal(isCloudFallbackEligible('unavailable'), true);
    assert.equal(isCloudFallbackEligible('functions/unavailable'), true);
    assert.equal(isCloudFallbackEligible('not-found'), true);
    assert.equal(isCloudFallbackEligible(''), true);
});
