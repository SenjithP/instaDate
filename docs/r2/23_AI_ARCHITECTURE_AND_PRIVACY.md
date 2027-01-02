# Release 2 — AI Architecture and Privacy

Aligned with `PD-R2-004` and `PD-R2-005`.

## 1. Approved Provider & Fallback Architecture
- **Replace Default:** Remove hardcoded `'anthropic'` default in `ai.controller.ts:9` and `ai.model.ts:9`.
- **Approved Provider:** `AI_PROVIDER=gemini` using `gemini-3.5-flash-lite` (`GEMINI_MODEL`, `$0.30` input / `$2.50` output per 1M tokens including billable `thoughtsTokenCount`, configured via `AI_PROVIDER`, `GEMINI_MODEL`, and `GEMINI_API_KEY` env vars; unsupported models fail closed).
- **Fallback:** If `AI_PROVIDER` is unconfigured, quota-exhausted, or times out (> 5s), fall back to deterministic curated prompts/icebreakers or return `503 AI_UNAVAILABLE` (`2.018` recovery screen).
- **Persistence:** Remove in-memory `Map` fallback (`ai.repository.ts:6`) in production (`isDatabaseEnabled()` required).

## 2. Consent, Controls & Privacy (`2.005–2.008`)
- **Opt-In by Default:** AI features are disabled (`OPTED_OUT`) until explicit opt-in (`2.005`).
- **Sync Permissions (`2.007`):** Users select which twin preferences may be compared with a match; revocable anytime.
- **Retention & Deletion (`2.008`, `PD-R2-005`):**
  - **30-day rolling TTL** index on `AiInteractionModel` (`createdAt`, `expireAfterSeconds: 2592000`).
  - Instant user-initiated deletion (`DELETE /api/v1/ai/memory`) + automatic cascade on R1 account deletion.
- **PII Redaction:** Strip phone numbers, emails, exact GPS coordinates, and verification media before any external LLM call.

## 3. Cost & Abuse Controls
- **20 requests/day/user** rate limit via Redis (`rl:ai:user:<id>`).
- **Redis response cache** for shared/template prompts (`status: 'CACHED'`).
- Track `tokensUsed` and `costUsd` per interaction.
