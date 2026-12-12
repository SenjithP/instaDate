# State Machines 04 — Safety, Moderation, Account & Recovery (Lifecycles 22–34)

*(Back to index: [06_STATE_TRANSITIONS.md](../06_STATE_TRANSITIONS.md))*

## 22. Trusted-Contact Consent (`SM22` — `1.056`, `1.057`)
- **Owner:** `safety` service | **Initial:** `NONE` | **Permitted:** `NONE`, `PENDING`, `CONFIRMED`, `DECLINED`, `REVOKED` | **Terminal:** `REVOKED` | **Persistence:** `TrustedContact`.
- `SM22-T01` `NONE` -> `PENDING` | Trigger: Add contact (`1.057`) | Actor: User | Validates E.164 phone; sends opt-in link (`PD-012`) | Fail: retains form draft.
- `SM22-T02` `PENDING` -> `CONFIRMED` | Trigger: Contact confirms token | Actor: Contact | Enables receiving share links.
- `SM22-T03` `PENDING` -> `DECLINED` | Trigger: Contact declines | Actor: Contact | Disables sharing to contact.
- `SM22-T04` `CONFIRMED` -> `PENDING` | Trigger: User edits phone number | Actor: User | Resets consent to require re-confirmation.
- `SM22-T05` `PENDING`/`CONFIRMED`/`DECLINED` -> `REVOKED` | Trigger: User removes contact | Actor: User | Optional; discovery unaffected.
- **Invalid:** Unconfirmed contact receiving live safety link; 0 contacts blocking discovery.

## 23. Date-Plan Sharing (`SM23` — `1.058`, `1.061`)
- **Owner:** `safety` service | **Initial:** `NONE` | **Permitted:** `NONE`, `ACTIVE`, `REVOKED`, `EXPIRED` | **Terminal:** `REVOKED`, `EXPIRED` | **Persistence:** `DatePlanShare`.
- `SM23-T01` `NONE` -> `ACTIVE` | Trigger: Select confirmed contact + expiry (`PD-016`) + `Share` (`1.058`) | Actor: User | Creates unique `shareToken`.
- `SM23-T02` `ACTIVE` -> `REVOKED` | Trigger: Tap `Stop sharing` (`1.061`) | Actor: User | Immediate `410` on token access.
- `SM23-T03` `ACTIVE` -> `EXPIRED` | Trigger: `now >= expiresAt` | Actor: System | Immediate `410` on token access.
- **Invalid:** `REVOKED`/`EXPIRED` token returning plan details.

## 24. SOS Delivery (`SM24` — `1.059`, `1.060`)
```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> HOLDING : Press SOS [1.059]
    HOLDING --> IDLE : Released < 2.5s
    HOLDING --> PENDING : Held >= 2.5s
    PENDING --> SENT : Provider ACK [1.060]
    PENDING --> FAILED : Provider error/timeout [1.060]
    PENDING --> OFFLINE_SMS : Offline SMS sent [1.060]
    FAILED --> PENDING : Retry [1.060]
    SENT --> CANCELLED : Safe / False alarm [1.060]
    FAILED --> CANCELLED : Cancel [1.060]
```
- **Owner:** `sos` service | **Initial:** `IDLE` | **Permitted:** `IDLE`, `HOLDING`, `PENDING`, `SENT`, `FAILED`, `OFFLINE_SMS`, `CANCELLED` | **Terminal:** `CANCELLED` | **Persistence:** `SosEvent`.
- `SM24-T01` `IDLE` -> `HOLDING` | Trigger: Press SOS button (`1.059`) | Actor: User | Starts 2.5s progress ring.
- `SM24-T02` `HOLDING` -> `IDLE` | Trigger: Release `< 2.5s` | Actor: User | Cancels safely; no alert sent.
- `SM24-T03` `HOLDING` -> `PENDING` | Trigger: Hold `>= 2.5s` | Actor: User | Sends real GPS or explicit unavailable flag (no Bengaluru fallback).
- `SM24-T04` `PENDING` -> `SENT` | Trigger: Provider confirms submission (`PD-013`) | Actor: Provider | Records ACK timestamp.
- `SM24-T05` `PENDING` -> `FAILED` | Trigger: Provider error/timeout | Actor: System | Shows `Retry`, `offline SMS`, regional `tel:` (`PD-014`).
- `SM24-T06` `PENDING` -> `OFFLINE_SMS` | Trigger: Native SMS composer confirms send | Actor: User/OS | Cancelled SMS stays `FAILED`.
- `SM24-T07` `FAILED` -> `PENDING` | Trigger: Tap `Retry` (`1.060`) | Actor: User | Re-attempts delivery without duplicate `SosEvent`.
- `SM24-T08` `SENT`/`FAILED`/`OFFLINE_SMS` -> `CANCELLED` | Trigger: `I'm safe / Cancel` | Actor: User | Revokes live link (`SM25`).
- **Invalid:** Failed send or mock logger showing `SENT`; hardcoded fallback coordinates.

## 25. Safety Links (`SM25` — `1.061`)
```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> ACTIVE : Token issued [1.058,1.060]
    ACTIVE --> ACTIVE : Authorized read (< expiresAt)
    ACTIVE --> REVOKED : Manual stop / SOS cancel [1.061]
    ACTIVE --> EXPIRED : now >= expiresAt
```
- **Owner:** `sos` / `safety` service | **Initial:** `CREATED` | **Permitted:** `CREATED`, `ACTIVE`, `REVOKED`, `EXPIRED` | **Terminal:** `REVOKED`, `EXPIRED` | **Persistence:** `SosEvent.trackingToken`, `DatePlanShare.shareToken`.
- `SM25-T01` `CREATED` -> `ACTIVE` | Trigger: SOS triggered (`1.060`) or Date plan shared (`1.058`) | Actor: System/User | Issues high-entropy token + `expiresAt` (`PD-015`/`PD-016`).
- `SM25-T02` `ACTIVE` -> `ACTIVE` | Trigger: GET token while `status=ACTIVE && now < expiresAt` | Actor: Token holder | Returns current status/location or plan; logs access without leaking PII.
- `SM25-T03` `ACTIVE` -> `REVOKED` | Trigger: User taps `Stop sharing` (`1.061`) or cancels SOS | Actor: Owner | Sets `status=REVOKED`, `revokedAt`; immediate stop.
- `SM25-T04` `ACTIVE` -> `EXPIRED` | Trigger: `now >= expiresAt` checked on read or sweep | Actor: System | Sets `status=EXPIRED`.
- `SM25-T05` `REVOKED` -> `REVOKED` (Denied `410`) | Trigger: Read attempt after revoke | Actor: Token holder | Returns `410 Gone`; **zero coordinates returned**.
- `SM25-T06` `EXPIRED` -> `EXPIRED` (Denied `410`) | Trigger: Read attempt after expiry | Actor: Token holder | Returns `410 Gone`; **zero coordinates returned**.
- `SM25-T07` `CREATED`/`NONE` -> `INVALID_REJECTED` (`404`) | Trigger: Missing/invalid token | Actor: Caller | Generic `404` without revealing user existence.
- **Invalid:** Revoked/expired token returning cached coordinates or re-activating automatically.

## 26. Reports & Moderation (`SM26` — `1.062`, `1.064`, `1.065`)
- **Owner:** `safety` / moderation | **Initial:** `DRAFT` | **Permitted:** `DRAFT`, `RECEIVED`, `UNDER_REVIEW`, `RESOLVED`, `APPEALED`, `APPEAL_DECIDED` | **Terminal:** `APPEAL_DECIDED` | **Persistence:** `SafetyReport`.
- `SM26-T01` `DRAFT` -> `RECEIVED` | Trigger: Submit report (`1.062`, decoupled from Block, works post-unmatch) | Actor: User | Validates reason; keeps reporter identity private.
- `SM26-T02` `RECEIVED` -> `UNDER_REVIEW` | Trigger: Moderator opens report (`PD-020`) | Actor: Moderator | Visible on `1.064`.
- `SM26-T03` `UNDER_REVIEW` -> `RESOLVED` | Trigger: Decision recorded | Actor: Moderator | Notifies safely without exposing internal notes.
- `SM26-T04` `RESOLVED` -> `APPEALED` | Trigger: Submit appeal with reason/evidence (`1.065`) | Actor: Affected user | One open appeal per decision.
- `SM26-T05` `APPEALED` -> `APPEAL_DECIDED` | Trigger: Final appeal review | Actor: Moderator | Records outcome.
- **Invalid:** Reported user reading reporter identity; coupling mandatory Block with Report.

## 27. Blocking & Unblocking (`SM27` — `1.063`, `1.080`)
- **Owner:** `safety` service | **Initial:** `UNBLOCKED` | **Permitted:** `UNBLOCKED`, `BLOCKED` | **Persistence:** `Block`.
- `SM27-T01` `UNBLOCKED` -> `BLOCKED` | Trigger: Confirm `Block` (`1.063`, report optional) | Actor: User | Immediately hides both users from discovery/likes/chat and stops compass sharing.
- `SM27-T02` `BLOCKED` -> `UNBLOCKED` | Trigger: Confirm `Unblock` (`1.080`) | Actor: User | Removes `Block` only; does NOT auto-restore old matches.
- **Invalid:** Requiring report to block; unblocking without confirmation dialog.

## 28. Unmatching (`SM28` — `1.084`)
```mermaid
stateDiagram-v2
    [*] --> MATCHED
    MATCHED --> CONFIRMING : Tap Unmatch [1.084]
    CONFIRMING --> MATCHED : Cancel / Back
    CONFIRMING --> UNMATCHED : Confirm Unmatch
    UNMATCHED --> UNMATCHED : Report submitted [1.062]
```
- **Owner:** `matches` service | **Initial:** `MATCHED` | **Permitted:** `MATCHED`, `CONFIRMING`, `UNMATCHED` | **Terminal:** `UNMATCHED` | **Persistence:** `Match` (`status`, `unmatchedBy`, `unmatchReason`).
- `SM28-T01` `MATCHED` -> `CONFIRMING` | Trigger: Tap `Unmatch` from Chat options (`1.039`) | Actor: User | Shows optional reason input & `"report remains available"`.
- `SM28-T02` `CONFIRMING` -> `MATCHED` | Trigger: Tap `Cancel` / `Back` | Actor: User | No change to match or chat.
- `SM28-T03` `CONFIRMING` -> `UNMATCHED` | Trigger: Confirm `Unmatch` (`1.084`) | Actor: User | Sets `status=UNMATCHED`, closes chat read-only, revokes active compass sharing, emits `match_unmatched` & `location_share_stopped`.
- `SM28-T04` `UNMATCHED` -> `UNMATCHED` (Idempotent) | Trigger: Duplicate unmatch request | Actor: User | Returns success safely with no error.
- `SM28-T05` `UNMATCHED` -> `REPORT_ALLOWED` | Trigger: Open `Report` (`1.062`) post-unmatch | Actor: User | Report succeeds referencing preserved match ID.
- **Invalid:** Unmatch deleting safety-report capability or re-opening compass sharing.

## 29. Private Feedback (`SM29` — `1.066`)
```mermaid
stateDiagram-v2
    [*] --> AVAILABLE
    AVAILABLE --> DRAFT : Select answer [1.066]
    AVAILABLE --> SKIPPED : Tap Skip
    DRAFT --> SUBMITTED : Tap Submit
    DRAFT --> SKIPPED : Tap Skip
    DRAFT --> DRAFT : Submit failed (Retry)
```
- **Owner:** `DatePlan` / feedback service | **Initial:** `AVAILABLE` | **Permitted:** `AVAILABLE`, `DRAFT`, `SUBMITTED`, `SKIPPED` | **Terminal:** `SUBMITTED`, `SKIPPED` | **Persistence:** `PrivateFeedback` (unique `{datePlanId, userId}`).
- `SM29-T01` `AVAILABLE` -> `DRAFT` | Trigger: Toggle `Meet again?` or `Respectful?` (`1.066`) | Actor: Participant | Local draft held safely.
- `SM29-T02` `AVAILABLE`/`DRAFT` -> `SKIPPED` | Trigger: Tap `Skip` | Actor: Participant | Closes cleanly; zero penalty; never notifies partner.
- `SM29-T03` `DRAFT` -> `SUBMITTED` | Trigger: Tap `Submit` | Actor: Participant | Persists private record; strictly hidden from partner.
- `SM29-T04` `DRAFT` -> `DRAFT` (Failure) | Trigger: Network error on Submit | Actor: System | Shows `1.093` Retry keeping selected answers.
- `SM29-T05` `SUBMITTED` -> `SUBMITTED` (Duplicate) | Trigger: Repeat submit | Actor: Participant | Idempotent upsert; no duplicate record.
- **Invalid:** Exposing participant A feedback to participant B.

## 30. Account Pause (`SM30` — `1.081`)
- **Owner:** `settings` + `discovery` | **Initial:** `ACTIVE` | **Permitted:** `ACTIVE`, `PAUSED` | **Persistence:** `User.isPaused`.
- `SM30-T01` `ACTIVE` -> `PAUSED` | Trigger: Enable pause (`1.081`) | Actor: User | Stops active `DiscoverySession`, blocks `discovery.start()`, hides from radar/Explore/likes, **retains existing chats**.
- `SM30-T02` `PAUSED` -> `ACTIVE` | Trigger: Disable pause | Actor: User | Re-enables discovery eligibility (does NOT auto-Go-Live).
- `SM30-T03` `ACTIVE`/`PAUSED` -> unchanged (Failure) | Trigger: API error | Actor: System | Reverts toggle and displays `1.093` error toast.

## 31. Account Deletion (`SM31` — `1.083`)
```mermaid
stateDiagram-v2
    [*] --> ACTIVE
    ACTIVE --> RETENTION_REVIEW : Open Delete [1.083]
    RETENTION_REVIEW --> ACTIVE : Cancel
    RETENTION_REVIEW --> IDENTITY_CONFIRM : Proceed
    IDENTITY_CONFIRM --> ACTIVE : Cancel
    IDENTITY_CONFIRM --> IDENTITY_CONFIRM : Confirm failed
    IDENTITY_CONFIRM --> DELETING : Identity confirmed
    DELETING --> DELETED : Success + sessions revoked
    DELETING --> DELETE_FAILED : Error (Retry)
    DELETE_FAILED --> DELETING : Retry
```
- **Owner:** `settings` + `auth` | **Initial:** `ACTIVE` | **Permitted:** `ACTIVE`, `RETENTION_REVIEW`, `IDENTITY_CONFIRM`, `DELETING`, `DELETE_FAILED`, `DELETED` | **Terminal:** `DELETED` | **Persistence:** `User.deletedAt`, `User.exitReason`, `RefreshSession.revoked`.
- `SM31-T01` `ACTIVE` -> `RETENTION_REVIEW` | Trigger: Open `Delete account` (`1.083`) | Actor: User | Explains retention policy (`PD-021`) — **no unapproved grace period invented**.
- `SM31-T02` `RETENTION_REVIEW` -> `IDENTITY_CONFIRM` | Trigger: Continue to confirm | Actor: User | Requires fresh identity check.
- `SM31-T03` `IDENTITY_CONFIRM` -> `IDENTITY_CONFIRM` (Fail) | Trigger: Wrong password/OTP | Actor: User | Rejects deletion; keeps account active.
- `SM31-T04` `RETENTION_REVIEW`/`IDENTITY_CONFIRM` -> `ACTIVE` | Trigger: Tap `Cancel` | Actor: User | Leaves account untouched.
- `SM31-T05` `IDENTITY_CONFIRM` -> `DELETING` -> `DELETED` | Trigger: Confirmed `Delete` + optional `exitReason` | Actor: User/System | Soft-deletes user, **persists `exitReason`**, revokes all `RefreshSession`s, disconnects sockets, clears local tokens.
- `SM31-T06` `DELETING` -> `DELETE_FAILED` -> `DELETING` | Trigger: DB/network failure | Actor: System/User | Keeps honest failure state & allows Retry/reconciliation without partial logout claiming deletion succeeded.
- **Invalid:** Deletion without identity confirmation; silent loss of `exitReason`.

## 32. Data Export (`SM32` — `1.082`)
```mermaid
stateDiagram-v2
    [*] --> NONE
    NONE --> IDENTITY_CONFIRM : Request Export [1.082]
    IDENTITY_CONFIRM --> NONE : Cancel
    IDENTITY_CONFIRM --> REQUESTED : Identity confirmed
    REQUESTED --> PROCESSING : Worker started
    PROCESSING --> READY : Archive ready
    PROCESSING --> FAILED : Job error
    FAILED --> REQUESTED : Retry
    READY --> EXPIRED : Link TTL elapsed
```
- **Owner:** `settings` service | **Initial:** `NONE` | **Permitted:** `NONE`, `IDENTITY_CONFIRM`, `REQUESTED`, `PROCESSING`, `READY`, `FAILED`, `EXPIRED` | **Terminal:** `EXPIRED` | **Persistence:** `DataExportRequest` (`PD-022`).
- `SM32-T01` `NONE` -> `IDENTITY_CONFIRM` | Trigger: Tap `Request` (`1.082`) | Actor: User | Prompts fresh identity verification.
- `SM32-T02` `IDENTITY_CONFIRM` -> `NONE` | Trigger: Cancel or verification failure | Actor: User | No export queued.
- `SM32-T03` `IDENTITY_CONFIRM` -> `REQUESTED` | Trigger: Confirmed identity | Actor: User | Inserts `DataExportRequest`.
- `SM32-T04` `REQUESTED` -> `PROCESSING` -> `READY` | Trigger: Async export job | Actor: System | Builds user-scoped archive excluding others' PII.
- `SM32-T05` `PROCESSING` -> `FAILED` -> `REQUESTED` | Trigger: Job failure / Retry | Actor: System/User | Honest failure shown with Retry.
- `SM32-T06` `READY` -> `EXPIRED` | Trigger: Download TTL elapsed | Actor: System | Invalidates download URL.
- **Invalid:** Unauthenticated or unconfirmed export download.

## 33. Support Tickets (`SM33` — `1.086`, `1.087`, `1.010`)
- **Owner:** `support` service | **Initial:** `DRAFT` | **Permitted:** `DRAFT`, `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED` | **Terminal:** `CLOSED` | **Persistence:** `SupportTicket` (`PD-023`).
- `SM33-T01` `NONE` -> `DRAFT` | Trigger: Open `Support ticket` from `1.086` Help Center or `1.010` Age Restriction | Actor: User | Selects category & enters details.
- `SM33-T02` `DRAFT` -> `OPEN` | Trigger: Valid submit (`1.087`) | Actor: User | Saves ticket and displays ticket ID + status.
- `SM33-T03` `DRAFT` -> `DRAFT` (Failure) | Trigger: Validation or offline error | Actor: System | Retains draft with Retry (`1.093`).
- `SM33-T04` `OPEN` -> `IN_PROGRESS` -> `RESOLVED` -> `CLOSED` | Trigger: Support agent updates | Actor: Support | Visible in user ticket status list.
- **Invalid:** User reading another user's tickets.

## 34. Shared Recovery States (`SM34` — `1.088`–`1.095`)
- **Owner:** Shared frontend UI state layer | **Initial:** `IDLE` | **Permitted:** `IDLE`, `LOADING`, `PENDING`, `SUCCESS`, `ERROR_OFFLINE`, `SERVICE_UNAVAILABLE`, `EMPTY_DENIED`, `UPDATE_REQUIRED` | **Persistence:** Client memory / safe local draft storage (no backend writes for UI state itself).
- `SM34-T01` `IDLE` -> `LOADING` | Trigger: User initiates async action | Disables double-submit; prevents duplicate records (`1.092`).
- `SM34-T02` `LOADING` -> `SUCCESS` | Trigger: Confirmed 2xx server response | Shows `1.095` confirmation + `Undo` where safe + `Done` return.
- `SM34-T03` `LOADING` -> `ERROR_OFFLINE` | Trigger: Network error / 4xx / 500 | Shows `1.093`/`1.088`, retains safe draft, **blocks stale discovery while offline**, offers `Retry`.
- `SM34-T04` `LOADING` -> `SERVICE_UNAVAILABLE` | Trigger: HTTP `503` outage | Shows `1.089` outage notice + `status` + `support`.
- `SM34-T05` `IDLE`/`LOADING` -> `EMPTY_DENIED` | Trigger: Empty dataset or OS permission denied | Shows `1.094` explanation + alternative (`settings`, `existing chats`, `Back`).
- `SM34-T06` `IDLE` -> `UPDATE_REQUIRED` | Trigger: Client version `< minSupportedVersion` | Blocks behind `1.090` store link gate.
- `SM34-T07` `LOADING` -> `IDLE` | Trigger: Safe `Cancel` | Aborts cleanly without corrupting server state.
- `SM34-T08` `ERROR_OFFLINE` -> `LOADING` | Trigger: Tap `Retry` / `Reconnect` | Re-attempts idempotently with preserved draft.
- **Invalid:** Rendering `SUCCESS (1.095)` for a failed/timed-out operation; serving stale coordinates in `OFFLINE (1.088)`.
