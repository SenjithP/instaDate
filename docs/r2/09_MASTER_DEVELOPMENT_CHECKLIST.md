# Release 2 — Master Development Checklist (Phase 0–20)

**Scope:** 81 Screen Stories • 24 Journeys • 10 Multiplayer Games (`G63–G72`) • 3 Shared Dating Experiences (`G22, G28, G43`) • Optional AI & Quests • Sandbox Billing

---

## Phase 0 — Planning, Baseline & Architecture (Current)
- [x] Preserve `release-version-1` (`910531e`) and branch `release-2-development`
- [x] Store revised 81-story PDFs in `docs/r2/requirements/` (`MeetNow_R2_User_Stories.pdf`, `MeetNow_R2_Master_Screen_Flowbook.pdf`)
- [x] Tag `meetnow-r2-baseline` at `910531e`
- [x] Align all `docs/r2/` documentation, matrices, and product decisions to the 81-story specification
- [x] Complete isolated DB restore drill (`03_BACKUP_AND_RECOVERY.md`)
- [x] Configure R1 regression CI for `release-2-development` (`25_RELEASE_1_REGRESSION_BASELINE.md`)
- [x] Execute full external R1 regression suite via CI on push (`release-verification.yml`, run `51991235345` passed)

## Phase 1 — Backend Core Cleanup & R2 Foundation
- [x] Fix hardcoded `gameId: 'game-module'` in `backend/src/modules/games/games.service.ts:20`
- [x] Replace default `anthropic` provider (`ai.controller.ts:9`, `ai.model.ts:9`) with approved `AI_PROVIDER` (`gemini`) + consent & cost caps
- [x] Guard `ai.repository.ts:6` & `billing.repository.ts:5` against production in-memory fallback
- [x] Seed catalog for 10 games (`G63–G72`) and 3 experiences (`G22, G28, G43`) and add R2 models to `syncIndexes.ts`

## Phase 2 — Play Hub, Play Together & Game Recovery (`2.001–2.004`, `2.130–2.132`, `2.029–2.032`)
- [x] Play Hub: Play home (`2.001`), Game details (`2.002`), Invitation (`2.003`), Game lobby (`2.004`)
- [x] Play Together: Chat invitation (`2.130`), Live session (`2.131`), After the game (`2.132`)
- [x] Game Recovery: Game paused (`2.029`), Invite declined (`2.030`), Unsafe clue (`2.031`), Switch to normal date (`2.032`)

## Phase 3 — Quests (`2.021–2.028`)
- [x] Quest Detailed: Treasure Hunt setup (`2.021`), Area agreement (`2.022`), Clue editor (`2.023`), Clue review (`2.024`)
- [x] Quest Play: Hunt progress (`2.025`), Checkpoint (`2.026`), Final meeting point (`2.027`), Quest complete (`2.028`)

## Phases 4–13 — 10 Multiplayer Games (`2.133–2.162`)
- [x] Phase 4: `G63` Neon Air Hockey (`2.133–2.135`: Hockey warm-up, Defend your goal, Final score) — verified locally
- [x] Phase 5: `G64` Co-op Tower Stack (`2.136–2.138`: Tower setup, Drop a block, Tower result) — verified locally
- [x] Phase 6: `G65` Reaction Duel (`2.139–2.141`: Duel setup, Wait for GO, Duel result) — verified locally
- [x] Phase 7: `G66` Speed Draw & Guess (`2.142–2.144`: Secret prompt, Draw and guess, Swap roles) — passed locally with 2 backend tests, 6 UI and recovery tests, and 1 four-turn Chrome test including a delayed rematch.
- [x] Phase 8: `G67` Pass-the-Canvas (`2.145–2.147`: Draw the top, Draw the bottom, Big reveal) — passed locally with 6 backend tests, 8 UI tests, a two-player Chrome test and four recovery checks.
- [x] Phase 9: `G68` Four in a Row (`2.148–2.150`: Choose a power, Play your turn, Winning line) — passed locally with 6 backend tests, 4 UI tests and a two-player Chrome test covering lobby reload, both powers and the winning line.
- [x] Phase 10: `G69` Hidden Treasure Grid (`2.151–2.153`: Hide your treasures, Search the grid, Treasures found) — passed locally with 5 backend tests, 3 UI tests and 3 two-player Chrome runs covering chat recovery, turns and victory.
- [x] Phase 11: `G70` Liar's Dice (`2.154–2.156`: Private roll, Raise or challenge, Lift the cups) — passed locally with 7 backend tests (incl. 4 interrupted-cleanup recovery scenarios), 6 UI tests, and verified E2E spec.
- [ ] Phase 12: `G71` Beat Battle (`2.157–2.159`: Sound check, Name that beat, Beat results)
- [ ] Phase 13: `G72` Escape the Room (`2.160–2.162`: Choose roles, Solve together, Room result)

## Phases 14–16 — AI Controls, Discovery, Experiences & Recovery (`2.005–2.020`)
- [ ] Phase 14: AI Controls (`2.005–2.008`: AI introduction, Twin preferences, Sync permissions, AI privacy)
- [ ] Phase 15: AI Discovery (`2.009–2.012`: Natural language search, Parsed request, Pulse results, Window)
- [ ] Phase 16: AI Experiences (`2.013–2.016`: Moments, Spark, Confidence, Places) & AI Recovery (`2.017–2.020`: AI suggestion review, AI unavailable, AI accessibility, AI feedback)

## Phase 17 — 3 Shared Dating Experiences
- [ ] `G22` Dream Date Builder (`2.081–2.083`: setup, interaction, outcome)
- [ ] `G28` Treasure Hunt (`2.096–2.098`: setup, interaction, outcome)
- [ ] `G43` Second Spark (`2.114–2.116`: setup, interaction, outcome)

## Phase 18 — Sandbox Billing (`2.033–2.035`)
- [ ] Test membership (`2.033`), Test checkout (`2.034`), Test entitlement (`2.035`) — strictly sandbox-only, zero real payments

## Phase 19 — Shared Recovery States (`2.126–2.129`) & Full Integration, Multiplayer Stress, Accessibility & Security QA
- [ ] Shared Recovery States: Loading / pending (`2.126`), Error / offline (`2.127`), Empty / denied (`2.128`), Success / exit (`2.129`)
- [ ] Execute all 81 primary acceptance cases + 25 boundary/recovery cases (`18_TEST_COVERAGE_MATRIX.csv`)
- [ ] Verify R1 regression suite passes 100%

## Phase 20 — Release 2 Staging & Production Readiness Sign-off
- [ ] Index sync, backup/restore drill, cost & AI rate-limit verification, final sign-off
