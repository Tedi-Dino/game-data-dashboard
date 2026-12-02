# AI Recommendation Contract

**Single source of truth for the AI recommendation prompt and response format.**

## Overview

The AI recommendation feature uses **Firebase AI Logic** (Gemini Developer API
via `firebase-ai.js`, model `gemini-4-hydrogen`) directly from the browser. No
Cloud Function relay or client-stored API key is required.

`js/services/recommendations.js` owns the sole copy of the prompt and uses
`responseMimeType: "application/json"` with `Schema` structured output.
`js/services/recommendation-parse.js` remains pure (no Firebase imports) so
response parsing and prompt field truncation can be unit tested via `node --test`.

## Security Boundary

- **Firebase Authentication:** Anonymous and email/password providers are
  disabled, `disabledUserSignup` is `true`, and only the admin Google account
  can sign in (`Authenticated-Users Mode` enforced in Firebase AI Logic).
- **Firebase App Check:** `getAI()` passes
  `useLimitedUseAppCheckTokens: FEATURES.APP_CHECK` (reCAPTCHA Enterprise).

## Prompt Template

### Input Fields

The following fields are interpolated into the prompt template:

| Field | Source | Description |
|-------|--------|-------------|
| `passedGames` | items.filter(status===passed, non-hardware, non-drama) | Each line: 《名称》 (用户评分: X/10) |
| `unpassedGames` | items.filter(status!==passed, non-hardware, non-drama) | Each line: 《名称》 (状态: statusLabel) |
| `passedDramas` | items.filter(status===passed, drama) | Each line: 《名称》 (用户评分: X/10, 类型: sort) |
| `unpassedDramas` | items.filter(status!==passed, drama) | Each line: 《名称》 (状态: statusLabel) |
| `customPrompt` | User input from modal | Free-text extra requirements (<= 500 chars) |
| `thinking` | Toggle from UI | Boolean: `ThinkingLevel.MEDIUM` vs `ThinkingLevel.LOW` (`gemini-4-hydrogen` does not support `MINIMAL`) |

### Full Prompt Structure

Stored in `buildPrompt()` in `js/services/recommendations.js`:

1. Context header: role description
2. Passed games: with user ratings
3. Unpassed games: with status labels
4. Passed dramas: with ratings and sort
5. Unpassed dramas: with status labels
6. Extra requirements: user custom prompt
7. Task instructions
8. Output instruction: strict JSON array only

### API Parameters

| Parameter | Value |
|-----------|-------|
| Model | `gemini-4-hydrogen` |
| Endpoint | `model.generateContentStream` |
| Max output tokens | 4096 (standard) / 8192 (thinking mode) |
| Temperature | 0.3 |
| Response format | `application/json` + `RECOMMENDATION_SCHEMA` |
| Thinking config | `ThinkingLevel.LOW` (default, lowest supported) / `ThinkingLevel.MEDIUM` (thinking mode) |

## Output Contract

### Success Response Format (JSON Array)

```json
[
  {"name": "...", "reason": "...", "type": "游戏"},
  {"name": "...", "reason": "...", "type": "游戏"},
  {"name": "...", "reason": "...", "type": "游戏"},
  {"name": "...", "reason": "...", "type": "游戏"},
  {"name": "...", "reason": "...", "type": "剧集"}
]
```

### Required Fields Per Item

| Field | Type | Description |
|-------|------|-------------|
| `name` | string | Game or drama title |
| `reason` | string | Recommendation reason <= 50 chars |
| `type` | string | `游戏` or `剧集` |

### Frontend Response Structure

```javascript
{
  recommendations: [...],  // parsed array on success
  error: "<error message or undefined>"
}
```

## Error Strategy

| Scenario | Handling |
|----------|----------|
| Not signed in | Returns admin-login-required message before calling AI Logic |
| Markdown code fences | Stripped by `parseRecommendations()` |
| Extra text before/after JSON | Bracket-depth parsing extracts array |
| Missing `type` field | Defaulted to `游戏` |
| Invalid JSON | Returns error message |
| Aborted / timed-out request | Returns cancellation or timeout message (120s / 180s) |
| App Check / 403 / 401 / 429 | Returns actionable localized error message |
| Empty unpassed lists | Returns congratulations message |
