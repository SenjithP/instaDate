# MeetNow Release 1 — Application State Transitions Index (`06_STATE_TRANSITIONS.md`)

**Document ID:** `06_STATE_TRANSITIONS`  
**Phase:** Phase 0.3E-2 (Expanded into Implementation-Ready Specs)  
**Coverage:** All **35** Release 1 State Machines (**145** unique transitions indexed in [19_STATE_TRANSITION_MATRIX.csv](./19_STATE_TRANSITION_MATRIX.csv)) with Mermaid diagrams, transition IDs, preconditions, DB/API/socket impacts, invalid-transition guards, concurrency, and recovery rules.

---

## Supporting State-Machine Specifications

| Volume | File | Lifecycles Covered |
|---|---|---|
| **01** | [state-machines/01_AUTH_ONBOARDING_VERIFICATION.md](./state-machines/01_AUTH_ONBOARDING_VERIFICATION.md) | 1. Authentication, 2. Session recovery, 3. Onboarding, 4. Adult eligibility, 5. Photo verification, 6. Age assurance, 7. Verification appeals, 8. Community-rule acceptance, 35. Password recovery (`1.005`–`1.006`) |
| **02** | [state-machines/02_DISCOVERY_MATCHING_CHAT.md](./state-machines/02_DISCOVERY_MATCHING_CHAT.md) | 9. Location permission, 10. Explore & Live availability, 11. Discovery sessions, 12. Pending interests (15m), 13. Mutual matching, 14. Conversations |
| **03** | [state-machines/03_PLANNING_ARRIVAL_DATEMODE.md](./state-machines/03_PLANNING_ARRIVAL_DATEMODE.md) | 15. Date proposals, 16. Counterproposals, 17. Confirmed dates, 18. Arrival, 19. Compass consent, 20. Date Mode, 21. Safety check-ins (20m) |
| **04** | [state-machines/04_SAFETY_MODERATION_ACCOUNT_RECOVERY.md](./state-machines/04_SAFETY_MODERATION_ACCOUNT_RECOVERY.md) | 22. Trusted-contact consent, 23. Date-plan sharing, 24. SOS delivery, 25. Safety links, 26. Reports & moderation, 27. Blocking & unblocking, 28. Unmatching, 29. Private feedback, 30. Account pause, 31. Account deletion, 32. Data export, 33. Support tickets, 34. Shared recovery states |

---

## Top 10 Invalid Transitions Explicitly Prevented

1. Pending/failed verification or age review -> Discovery (`SM05`, `SM06`).
2. Permission completion -> Bypass of eligibility/rules/verification (`SM03`).
3. Withdrawn or expired interest -> Match (`SM12`).
4. Existing match -> Expired due to Live end, unmessaged timer, or `> 3 km` distance (`SM13`).
5. Sent date proposal -> Confirmed without recipient approval (`SM15`).
6. Revised proposal -> Confirmed using prior version's approval (`SM16`).
7. Venue confirmation -> Auto-start Date Mode (`SM20`).
8. Periodic GPS refresh -> Silent renewal of compass consent (`SM19`).
9. Unanswered 20-min check-in -> `ALL_GOOD` (`SM21`).
10. Failed SOS or unconfigured dispatcher -> `SENT` confirmation (`SM24`).
