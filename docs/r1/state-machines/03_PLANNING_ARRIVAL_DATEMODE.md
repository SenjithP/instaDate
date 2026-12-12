# State Machines 03 — Planning, Arrival & Date Mode (Lifecycles 15–21)

*(Back to index: [06_STATE_TRANSITIONS.md](../06_STATE_TRANSITIONS.md))*

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PROPOSED : Send invite [1.042]
    PROPOSED --> COUNTERED : Revise [1.044]
    COUNTERED --> PROPOSED : Counter back
    PROPOSED --> CONFIRMED : Recipient accepts [1.046]
    COUNTERED --> CONFIRMED : Both approve revision [1.046]
    PROPOSED --> DECLINED : Decline [1.045]
    PROPOSED --> EXPIRED : Timeout [1.045]
    CONFIRMED --> CANCELLED : Cancel [1.046]
    CONFIRMED --> DATE_MODE_ACTIVE : Explicit Start date [1.052]
    DATE_MODE_ACTIVE --> COMPLETED : Explicit End date [1.055]
```

## 15. Date Proposals (`1.040`–`1.043`, `1.045`)
- **Owner:** Unified `DatePlan` service (proposal) | **Initial:** `DRAFT` | **Permitted:** `DRAFT`, `PROPOSED`, `CONFIRMED`, `DECLINED`, `EXPIRED` | **Persistence:** `DatePlan`.
- **Transitions:**
  - `SM15-T1` `DRAFT` -> `PROPOSED` | Trigger: `Send invite` (`1.042`) after selecting real venue (`1.041`, no fabricated venues) | Precond: Match `ACTIVE`, valid provider status (`PD-010`) | Expiry: `PD-008` | **Does NOT confirm date.**
  - `SM15-T2` `PROPOSED` -> `CONFIRMED` | Trigger: Recipient taps `Accept` (`1.043`) | Version check prevents stale accept.
  - `SM15-T3` `PROPOSED` -> `DECLINED` | Trigger: Recipient taps `Decline` (`1.043`) -> `1.045`.
  - `SM15-T4` `PROPOSED` -> `EXPIRED` | Trigger: `now >= expiresAt` sweep -> `1.045`.
- **Invalid:** `PROPOSED` -> `CONFIRMED` by proposer alone; fabricated venue availability creating `PROPOSED`.

## 16. Counterproposals (`1.043`–`1.045`)
- **Owner:** Unified `DatePlan` service | **Initial:** `PROPOSED` | **Permitted:** `PROPOSED`, `COUNTERED`, `CONFIRMED`, `DECLINED`, `EXPIRED` | **Persistence:** `DatePlan` (`version++`, `revisionCount++`).
- **Transitions:**
  - `SM16-T1` `PROPOSED` -> `COUNTERED` | Trigger: `Send revision` (`1.044`) with changed time/venue/budget | Clears prior approvals | Limit: `PD-009`.
  - `SM16-T2` `COUNTERED` -> `CONFIRMED` | Trigger: Both participants approve the **same `version`**.
  - `SM16-T3` `COUNTERED` -> `DECLINED`/`EXPIRED` -> `1.045`.
- **Invalid:** Confirming a revision using a prior version's approval.
- **Concurrency:** Optimistic concurrency check on `DatePlan.version` rejects conflicting simultaneous responses (`409 Conflict`).

## 17. Confirmed Dates (`1.046`, `1.047`, `1.067`)
- **Owner:** Unified `DatePlan` service | **Initial:** `CONFIRMED` | **Permitted:** `CONFIRMED`, `CANCELLED`, `COMPLETED`, `NO_SHOW` | **Terminal:** `CANCELLED`, `COMPLETED`, `NO_SHOW` | **Persistence:** `DatePlan`.
- **Transitions:**
  - `SM17-T1` `CONFIRMED` -> `CANCELLED` | Trigger: Either participant cancels (`1.046`/`1.047`) | Side effect: revokes active compass sharing & optionally notifies partner.
  - `SM17-T2` `CONFIRMED` -> `COMPLETED` | Trigger: Date Mode ended (`1.055`).
  - `SM17-T3` `CONFIRMED` -> `NO_SHOW` | Trigger: Post-window mark in `1.067`.
- **Invalid:** `CONFIRMED` without both participants' approvals recorded.

## 18. Arrival (`1.048`, `1.049`)
- **Owner:** Unified `DatePlan` service | **Initial:** `NONE` (per participant) | **Permitted:** `NONE`, `EN_ROUTE`, `ARRIVED`, `CANCELLED` | **Persistence:** `DatePlan.arrivalStatus[userId]`.
- **Transitions:**
  - `SM18-T1` `NONE` -> `EN_ROUTE` | Trigger: User taps `En route` (`1.049`).
  - `SM18-T2` `EN_ROUTE`/`NONE` -> `ARRIVED` | Trigger: User taps `Arrived` (`1.049`).
  - `SM18-T3` `NONE`/`EN_ROUTE`/`ARRIVED` -> `CANCELLED` | Trigger: User taps `Cancel` (`1.049`).
- **Rule:** Each participant's arrival state is strictly independent; updating A never updates B.

## 19. Compass Consent (`1.050`, `1.051`)
- **Owner:** `matches` service | **Initial:** `OFF` | **Permitted:** `OFF`, `ONE_OPTED_IN`, `BOTH_ACTIVE`, `REVOKED` | **Persistence:** `Match.compassConsent[userId]`.
- **Transitions:**
  - `SM19-T1` `OFF` -> `ONE_OPTED_IN` | Trigger: User A enables consent (`1.050`) | **Compass remains locked (`active: false`).**
  - `SM19-T2` `ONE_OPTED_IN` -> `BOTH_ACTIVE` | Trigger: User B enables consent (`1.050`) | Direction-only sharing enabled until `expiresAt` (`PD-011`).
  - `SM19-T3` `BOTH_ACTIVE` -> `REVOKED` | Trigger: Either taps `Stop sharing` (`1.051`), unmatches, blocks, or `expiresAt` reached | Socket: `location_share_stopped`.
- **Invalid:** Periodic GPS refresh (`GET` or location push) renewing `expiresAt`; one-sided consent returning partner bearing; returning placeholder `300 m`/`N` when coords unavailable.
- **Concurrency:** Concurrent toggle-off beats any concurrent location read; server returns `active: false` immediately.

## 20. Date Mode (`1.052`, `1.055`)
- **Owner:** `DateModeSession` service | **Initial:** `INACTIVE` | **Permitted:** `INACTIVE`, `ACTIVE`, `ENDED` | **Terminal:** `ENDED` | **Persistence:** `DateModeSession`.
- **Transitions:**
  - `SM20-T1` `INACTIVE` -> `ACTIVE` | Trigger: **Explicit user tap on `Start date` (`1.052`)** | Precond: `DatePlan.status === 'CONFIRMED'` | Schedules 20m check-in per participant.
  - `SM20-T2` `ACTIVE` -> `ENDED` | Trigger: Explicit `End date` (`1.055`) | User chooses `reachedHomeSafely: true | false` (never hardcoded `true`) | Links to `1.066` Private Feedback and `1.062` Report.
- **Invalid:** Venue confirmation auto-transitioning `INACTIVE -> ACTIVE` without user action.

## 21. Safety Check-ins (`1.053`, `1.054`)
- **Owner:** `DateModeSession` + background job | **Initial:** `SCHEDULED` (per participant) | **Permitted:** `SCHEDULED`, `DUE`, `ALL_GOOD`, `NEED_HELP`, `UNANSWERED` | **Persistence:** `DateModeSession.checkIns[]`.
- **Transitions:**
  - `SM21-T1` `SCHEDULED` -> `DUE` | Trigger: 20 min elapsed -> emits `meetup_checkin_due` to that participant.
  - `SM21-T2` `DUE` -> `ALL_GOOD` | Trigger: Participant explicitly taps `All good` (`1.053`) -> schedules next 20m check-in **for that participant only**.
  - `SM21-T3` `DUE` -> `NEED_HELP` | Trigger: Participant taps `Need help` (`1.053`) -> offers `1.054` Fake Call / `1.059` SOS.
  - `SM21-T4` `DUE` -> `UNANSWERED` | Trigger: No response within reminder window (`PD-017`) | **Never recorded as `ALL_GOOD`.**
- **Invalid:** Background snooze job writing `ALL_GOOD`; participant A's response updating participant B's check-in.
