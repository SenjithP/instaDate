# State Machines 02 — Discovery, Matching & Chat (Lifecycles 9–14)

*(Back to index: [06_STATE_TRANSITIONS.md](../06_STATE_TRANSITIONS.md))*

```mermaid
stateDiagram-v2
    [*] --> OFFLINE
    OFFLINE --> EXPLORE : Browse <=3km [1.023]
    OFFLINE --> LIVE_ACTIVE : Go Live (90m) [1.027->1.028]
    LIVE_ACTIVE --> LIVE_ENDED : Stop / 90m Expiry [1.032]
    LIVE_ENDED --> LIVE_ACTIVE : Restart [1.032]
    LIVE_ENDED --> OFFLINE : Remain offline [1.032]
```

## 9. Location Permission (`1.021`, `1.022`)
- **Owner:** OS + `DiscoveryContext` | **Initial:** `UNKNOWN` | **Permitted:** `UNKNOWN`, `GRANTED_FRESH`, `DENIED`, `UNAVAILABLE`, `STALE` | **Persistence:** `User.permissions.location`, `UserLiveLocation.capturedAt` | **Screens:** `1.021`, `1.022`.
- **Transitions:**
  - `SM09-T1` `UNKNOWN`/`DENIED` -> `GRANTED_FRESH` | Trigger: OS precise permission granted + GPS fix `< freshness threshold` (`PD-005`).
  - `SM09-T2` `UNKNOWN`/`GRANTED_FRESH` -> `DENIED` | Trigger: OS permission denied -> show `1.021`/`1.022` with `settings` link; block discovery; keep `existing chats`.
  - `SM09-T3` `GRANTED_FRESH` -> `UNAVAILABLE`/`STALE` | Trigger: GPS timeout or age exceeds `PD-005` -> show `1.022` `Retry`, never serve stale discovery results.
- **Invalid:** Entering `1.023` or `1.028` new-person discovery while `DENIED`, `UNAVAILABLE`, or `STALE`.

## 10. Explore & Live Availability (`1.020`, `1.023`, `1.027`, `1.028`, `1.032`)
- **Owner:** `discovery` service | **Initial:** `OFFLINE` | **Permitted:** `OFFLINE`, `EXPLORE`, `LIVE_ACTIVE`, `LIVE_ENDED` | **Screens:** `1.020`, `1.023`, `1.027`, `1.028`, `1.032`.
- **Transitions:**
  - `SM10-T1` `OFFLINE` -> `EXPLORE` | Trigger: `Browse` (`1.023`) | Precond: Verified adult, `!isPaused`, fresh GPS, `<= 3 km` | Side effect: **does NOT broadcast live availability**.
  - `SM10-T2` `OFFLINE`/`EXPLORE` -> `LIVE_ACTIVE` | Trigger: `Go Live` (`1.027`) | Precond: Verified adult, `!isPaused`, fresh GPS (**trusted contact NOT required**).
  - `SM10-T3` `LIVE_ACTIVE` -> `LIVE_ENDED` | Trigger: `Stop live` or 90m expiry -> emits `discovery_expired`, clears broadcast, routes to `1.032`.
  - `SM10-T4` `LIVE_ENDED` -> `LIVE_ACTIVE` (`Restart`) or `OFFLINE` (`Remain offline`).
- **Invalid:** Paused user entering `LIVE_ACTIVE`; Explore broadcasting user as Live.

## 11. Discovery Sessions (`1.028`, `1.032`)
- **Owner:** `discovery` service + `proximityJobs.ts` | **Initial:** `IDLE` | **Permitted:** `IDLE`, `ACTIVE`, `WARNED_10M`, `EXPIRED`, `STOPPED` | **Terminal:** `EXPIRED`, `STOPPED` | **Persistence:** `DiscoverySession`.
- **Transitions:**
  - `SM11-T1` `IDLE` -> `ACTIVE` | Trigger: `POST /discovery/start` | TTL: **90 min**.
  - `SM11-T2` `ACTIVE` -> `WARNED_10M` | Trigger: Sweep detects `<= 10m` remaining -> emits `discovery_expiring_soon`.
  - `SM11-T3` `ACTIVE`/`WARNED_10M` -> `EXPIRED` | Trigger: `now >= expiresAt` -> `isActive=false`, emits `discovery_expired`.
  - `SM11-T4` `ACTIVE`/`WARNED_10M` -> `STOPPED` | Trigger: `POST /discovery/stop` -> immediate stop.
- **Note:** Mid-session `extend` (`POST /discovery/extend`) is **no longer supported** per PD-025. Users must restart a new 90-min session after expiry.

## 12. Pending Interests (`1.029`, `1.033`–`1.035`)
- **Owner:** `interests` service + `proximityJobs.ts` | **Initial:** `NONE` | **Permitted:** `NONE`, `PENDING`, `ACCEPTED`, `SKIPPED`, `WITHDRAWN`, `EXPIRED` | **Terminal:** `ACCEPTED`, `SKIPPED`, `WITHDRAWN`, `EXPIRED` | **Persistence:** `Interest`.
- **Transitions:**
  - `SM12-T1` `NONE` -> `PENDING` | Trigger: `Like` (`1.029`) | Precond: Mutual eligibility, `<= 3 km`, not blocked/paused | TTL: **15 minutes** | Socket: `interest_received`.
  - `SM12-T2` `PENDING` -> `ACCEPTED` | Trigger: Recipient taps Accept (`1.033`) OR reciprocal `Like` sent | Atomic: creates single `Match`, emits `match_created`.
  - `SM12-T3` `PENDING` -> `SKIPPED` | Trigger: Recipient passes (`1.033`).
  - `SM12-T4` `PENDING` -> `WITHDRAWN` | Trigger: Sender taps `Withdraw` (`1.034`) | API: Proposed `POST /interest/:id/withdraw`.
  - `SM12-T5` `PENDING` -> `EXPIRED` | Trigger: 15m timeout sweep | Socket: `interest_expired` | UI: `1.035`.
- **Invalid:** `WITHDRAWN` -> `ACCEPTED`; `EXPIRED` -> `ACCEPTED`; `SKIPPED` -> `ACCEPTED`.
- **Concurrency:** Atomic `findOneAndUpdate({ status: 'PENDING' })` resolves concurrent withdraw vs accept deterministically; `userPairKey` unique index prevents duplicate matches on simultaneous reciprocal likes.

## 13. Mutual Matching (`1.036`, `1.084`)
- **Owner:** `matches` service | **Initial:** `NONE` | **Permitted:** `NONE`, `ACTIVE`, `UNMATCHED` | **Terminal:** `UNMATCHED` | **Persistence:** `Match`.
- **Transitions:**
  - `SM13-T1` `NONE` -> `ACTIVE` | Trigger: Mutual interest accepted (`SM12-T2`) | Socket: `match_created`.
  - `SM13-T2` `ACTIVE` -> `UNMATCHED` | Trigger: Unmatch (`1.084`, optional reason) | API: `POST /matches/:matchId/unmatch` | Side effect: stops compass sharing immediately, **preserves report access (`1.062`)**.
- **Invalid:** `ACTIVE` -> `EXPIRED` due to elapsed time, unmessaged timeout, Live session end, or distance `> 3 km`.

## 14. Conversations (`1.037`–`1.039`)
- **Owner:** `chat` service + `socket.ts` | **Initial:** `OPEN` | **Permitted:** `OPEN`, `MUTED`, `READ_ONLY` | **Terminal:** `READ_ONLY` (on unmatch/block) | **Persistence:** `Message`, `Match.mutedBy`.
- **Transitions:**
  - `SM14-T1` `OPEN` -> `OPEN` (Message sent) | Trigger: `Send` (`1.038`) | Precond: Match `ACTIVE`, not blocked | Safety: regex flags `safetyWarning` (non-blocking) | Socket: `new_message`.
  - `SM14-T2` `OPEN` <-> `MUTED` | Trigger: `Mute`/`Unmute` (`1.039`) | API: Proposed `PATCH /chats/:matchId/mute`.
  - `SM14-T3` `OPEN`/`MUTED` -> `READ_ONLY` | Trigger: Unmatch (`1.084`) or Block (`1.063`) | Preserves access to Report (`1.062`).
- **Invalid:** Sending new message while `READ_ONLY` or blocked.
- **Offline/Restart:** Failed message send retains text draft (`1.093`); socket reconnect reloads missed messages via REST cursor.
