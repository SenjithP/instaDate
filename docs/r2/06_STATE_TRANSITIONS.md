# Release 2 — State Transitions

Aligned with `PD-R2-002`, `PD-R2-003`, `PD-R2-007`, and `19_STATE_TRANSITION_MATRIX.csv`.

## 1. Game Invitation Lifecycle
- `PENDING` → `ACCEPTED` | `DECLINED` | `CANCELLED` | `EXPIRED`
- **TTL (`PD-R2-002`):** **120s** for live games (`G63–G66`, `G68`, `G70–G72`); **15m** for async/experiences (`G67`, `G69`, `G22`, `G28`, `G43`).
- Decline returns cleanly to chat without penalty (`2.030`); unmatch/block transitions `PENDING` → `CANCELLED`.

## 2. Live vs. Asynchronous Game Session Lifecycle
- **Live Games (`G63–G66`, `G68`, `G70–G72`):**
  - `WAITING` → `ACTIVE` (both participants ready) → `PAUSED` (disconnect, 30s grace timer) → `ACTIVE` (reconnect) or `ABANDONED` (grace timeout, explicit leave, or **match block/unmatch while `ACTIVE` or `PAUSED`**).
  - `ACTIVE` → `COMPLETED` (first to 5 goals in `G63`, tower collapse in `G64`, first to 3 wins in `G65`/`G71`, 4-in-a-row/draw in `G68`, challenge reveal in `G70`, code solved/5m timeout in `G72`).
- **Async Games & Experiences (`G67`, `G69`, `G22`, `G28`, `G43`):**
  - Disconnect does **not** transition `ACTIVE` → `PAUSED`/`ABANDONED`; state persists across app closes until turn/experience completion (`COMPLETED`), explicit withdrawal (`ABANDONED`), match block/unmatch (`ABANDONED`), or **24-hour** inactivity expiry (`ABANDONED`).
- **Rematch (`2.132`, `2.135`, `2.150`, `2.153`):** `COMPLETED` is immutable; rematch creates a **new** `WAITING` session only after both accept.

## 3. Private Reveals, Powers & Recovery
- `G67` Pass-the-Canvas: `TOP_LOCKED` → `BOTTOM_LOCKED` → `REVEALED` → (`SAVED_TO_CHAT` only if both agree, or `DISCARDED` on discard/report). Expired turn returns to chat without revealing partial image.
- `G69` Hidden Treasure Grid: `PLACING` → `BOTH_LOCKED` → `ACTIVE` → `COMPLETED`; `ABANDONED` never reveals unguessed cups.
- `G70` Liar's Dice: `ROLLED` → `BIDDING` (`RAISE_BID` keeps `BIDDING` and **keeps dice private**); **only `CHALLENGE`** transitions `BIDDING` → `CUPS_REVEALED` → `COMPLETED`.
- `G68` Four in a Row: Power (`REMOVE` or `BLOCK_COL`) transitions `POWER_AVAILABLE` → `POWER_USED` (1/match, consumes turn).
- `G43` Second Spark: `PRIVATE_SELECTED` → (`SUBMIT_PRIVATE_CHOICE`) → `WAITING_PEER` → `MUTUAL_YES` (both Yes), `CLOSED_NO_REVEAL` (non-mutual Maybe/No, never exposed), or `WITHDRAWN` (private withdrawal from `PRIVATE_SELECTED` or `WAITING_PEER` at any time before reveal).

## 4. AI Consent, Quests & Sandbox Billing
- AI: `OPTED_OUT` ↔ `OPTED_IN`; `DELETE /memory` purges history and resets to `OPTED_OUT`.
- Quests: `AVAILABLE` → `IN_PROGRESS` → `COMPLETED` | `EXPIRED` (idempotent checkpoints).
- Sandbox Billing: `PENDING` → `COMPLETED` | `FAILED` | `CANCELLED`; `COMPLETED` → `REFUNDED` | `RESTORED` | `EXPIRED` (sandbox entitlement expiry; `403 SANDBOX_ONLY` if non-sandbox in production).
