# State Machines 04 — Safety, Moderation, Account & Recovery (Lifecycles 22–34)

*(Back to index: [06_STATE_TRANSITIONS.md](../06_STATE_TRANSITIONS.md))*

## 22. Trusted-Contact Consent (`1.056`, `1.057`)
- **States:** `PENDING -> CONFIRMED / DECLINED / REVOKED` | **Persistence:** `TrustedContact`.
- **Transitions:** `SM22-T1` Add contact (`1.057`) -> `PENDING` (sends opt-in link per `PD-012`); `SM22-T2` Contact confirms -> `CONFIRMED`; `SM22-T3` Contact declines -> `DECLINED`; `SM22-T4` User edits phone -> resets to `PENDING`; `SM22-T5` User removes -> `REVOKED`.
- **Invalid:** Unconfirmed contact receiving live safety links; missing trusted contact blocking discovery (`1.020`).

## 23. Date-Plan Sharing (`1.058`, `1.061`)
- **States:** `NONE -> ACTIVE -> REVOKED / EXPIRED` | **Persistence:** `DatePlanShare`.
- **Transitions:** `SM23-T1` User selects contact + expiry (`PD-016`) + `Share` (`1.058`) -> `ACTIVE`; `SM23-T2` `Stop sharing` (`1.061`) -> `REVOKED` (immediate `410`); `SM23-T3` `now >= expiresAt` -> `EXPIRED` (`410`).
- **Invalid:** `REVOKED`/`EXPIRED` token returning plan details.

## 24. SOS Delivery (`1.059`, `1.060`)
```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> HOLDING : Press SOS [1.059]
    HOLDING --> IDLE : Released < 2.5s
    HOLDING --> PENDING : Held >= 2.5s
    PENDING --> SENT : Provider confirms delivery [1.060]
    PENDING --> FAILED : Provider error/timeout [1.060]
    PENDING --> OFFLINE_SMS : Offline SMS sent [1.060]
    FAILED --> PENDING : Retry [1.060]
    SENT --> CANCELLED : False alarm / Safe [1.060]
    FAILED --> CANCELLED : Cancel [1.060]
```
- **Persistence:** `SosEvent` (`deliveryStatus`, `deliveryAttempts[]`, `expiresAt`).
- **Transitions:** `SM24-T1` Hold `< 2.5s` cancels safely; `SM24-T2` Hold `>= 2.5s` sends real GPS (**no hardcoded Bengaluru fallback**) -> `PENDING`; `SM24-T3` Provider ACK -> `SENT`; `SM24-T4` Provider error -> `FAILED` (UI shows retry, offline SMS, regional `tel:` per `PD-014`); `SM24-T5` Offline `expo-sms` sent -> `OFFLINE_SMS` (if cancelled, remains `FAILED`); `SM24-T6` Cancel -> `CANCELLED` (revokes live link immediately).
- **Invalid:** `DevLogAlertDispatcher` / failed send displaying `SENT`; hardcoded fallback coordinates.

## 25. Safety Links (`1.061`)
- **States:** `ACTIVE -> REVOKED / EXPIRED` | **Persistence:** `SosEvent.trackingToken`, `DatePlanShare.shareToken`.
- **Rule:** Every GET request checks `status === 'ACTIVE' && now < expiresAt` **before** reading/returning location or venue data; returns `410 Gone` otherwise.

## 26. Reports & Moderation (`1.062`, `1.064`, `1.065`)
- **States:** `DRAFT -> RECEIVED -> UNDER_REVIEW -> RESOLVED -> APPEALED -> APPEAL_DECIDED` | **Persistence:** `SafetyReport`.
- **Transitions:** `SM26-T1` Submit (`1.062`, **works post-unmatch**, decoupled from Block) -> `RECEIVED`; `SM26-T2` Moderator picks up -> `UNDER_REVIEW`; `SM26-T3` Decision recorded -> `RESOLVED`; `SM26-T4` Appeal (`1.065`) -> `APPEALED`; `SM26-T5` Final review -> `APPEAL_DECIDED`.
- **Privacy:** Reported user never sees reporter identity; failure retains draft.

## 27. Blocking & Unblocking (`1.063`, `1.080`)
- **States:** `UNBLOCKED <-> BLOCKED` | **Persistence:** `Block` (decoupled from `SafetyReport`).
- **Transitions:** `SM27-T1` Confirm `Block` (`1.063`, report optional) -> immediately hides both users from discovery/likes/chat and stops compass sharing; `SM27-T2` Confirmed `Unblock` (`1.080`) -> `UNBLOCKED` (does not auto-restore old matches).
- **Invalid:** Blocking requiring mandatory report submission; unblocking without confirmation.

## 28. Unmatching (`1.084`)
- **States:** `MATCHED -> UNMATCHED` | **Persistence:** `Match.status='UNMATCHED'`, `unmatchReason?`.
- **Rule:** Immediately closes chat to read-only and revokes compass sharing; **preserves access to `1.062` Report**.

## 29. Private Feedback (`1.066`)
- **States:** `PENDING -> SUBMITTED / SKIPPED` | **Persistence:** `PrivateFeedback`.
- **Rule:** Never visible to partner; skipping completes smoothly with no penalty.

## 30. Account Pause (`1.081`)
- **States:** `ACTIVE <-> PAUSED` | **Persistence:** `User.isPaused`.
- **Transitions:** `SM30-T1` Enable pause -> sets `isPaused=true`, stops active `DiscoverySession`, blocks `discovery.start()`, hides from discovery/radar, **retains existing chats**; `SM30-T2` Disable pause -> `ACTIVE` (does not auto-restart Live broadcast).
- **Failure:** On API error, revert toggle AND show plain-English error toast (`1.093`).

## 31. Account Deletion (`1.083`)
- **States:** `ACTIVE -> CONFIRM_IDENTITY -> DELETED` (or `CANCELLED`) | **Persistence:** `User.deletedAt`, `User.exitReason`, revoke all `RefreshSession`s.
- **Rule:** Must explain retention (`PD-021`) and require fresh identity confirmation before deletion; `Cancel` aborts cleanly; `exitReason` persisted in DB.

## 32. Data Export (`1.082`)
- **States:** `NONE -> REQUESTED -> PROCESSING -> READY / FAILED -> EXPIRED` | **Persistence:** `DataExportRequest` (`PD-022`).
- **Rule:** Requires fresh identity confirmation before `REQUESTED`.

## 33. Support Tickets (`1.086`, `1.087`, `1.010`)
- **States:** `DRAFT -> OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED` | **Persistence:** `SupportTicket` (`PD-023`).
- **Rule:** Preserves draft on offline error; reachable from every footer's `Help`.

## 34. Shared Recovery States (`1.088`–`1.095`)
- **States:** `LOADING (1.092)` -> `SUCCESS (1.095)` | `ERROR_OFFLINE (1.093 / 1.088)` | `SERVICE_UNAVAILABLE (1.089)` | `EMPTY_DENIED (1.094)` | `UPDATE_REQUIRED (1.090)`.
- **Rules:** Idempotent actions (disable double-submit during `LOADING`); preserve safe drafts on `ERROR_OFFLINE`; never use stale location when `OFFLINE (1.088)`; undo where possible on `SUCCESS (1.095)`.
