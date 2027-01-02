# Release 2 — Gap Analysis (All 81 Stories)

Synchronized 1:1 with `docs/r2/08_REQUIREMENTS_TRACEABILITY_MATRIX.csv`.

## 1. Summary Counts

| Gap Classification | Implementation Status | Count | Notes |
|---|---|---:|---|
| Implemented | `COMPLETE` | 31 | Phase 2 through Phase 7 journeys verified locally |
| Partial | `BACKEND_SCAFFOLD_ONLY` | 6 | Initial backend scaffolds for later phases |
| Missing | `NOT_STARTED` | 44 | Remaining screens, individual games and shared experiences |
| Conflicting | `CONFLICT` | 0 | See scaffold conflicts below |

## 2. Phase 0 baseline conflicts (historical, see Phase 1 checklist for fixes)

1. **Hardcoded Game ID (`backend/src/modules/games/games.service.ts:20`)**: `createGameSession` hardcodes `gameId: 'game-module'` instead of validating `G63–G72`, `G22`, `G28`, `G43`.
2. **AI Provider Default (`backend/src/modules/ai/ai.controller.ts:9`, `ai.model.ts:9`)**: Defaults to `anthropic`; must switch to approved configurable provider (`GEMINI_FLASH` / `AI_PROVIDER` env).
3. **In-Memory AI & Billing Maps (`ai.repository.ts:6`, `billing.repository.ts:5`)**: Must fail closed in production and keep billing strictly sandbox-only in R2.

## 3. Story-by-Story Classification (81 Stories)

| Screen ID | Title | Journey | Phase | Gap | Impl Status | Evidence |
|---|---|---|---|---|---|---|
| 2.001 | Play home | Play hub | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.002 | Game details | Play hub | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.003 | Invitation | Play hub | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.004 | Game lobby | Play hub | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.005 | AI introduction | AI controls | Phase 14 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI controls not yet implemented. |
| 2.006 | Twin preferences | AI controls | Phase 14 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI controls not yet implemented. |
| 2.007 | Sync permissions | AI controls | Phase 14 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI controls not yet implemented. |
| 2.008 | AI privacy | AI controls | Phase 14 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI controls not yet implemented. |
| 2.009 | Natural language search | AI discovery | Phase 15 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `ai` module provides generic `/api/v1/ai/generate` (defaults to `anthropic`, in-memory fallback); consent/twin/NL-discovery/recovery UI missing. |
| 2.010 | Parsed request | AI discovery | Phase 15 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI discovery not yet implemented. |
| 2.011 | Pulse results | AI discovery | Phase 15 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI discovery not yet implemented. |
| 2.012 | Window | AI discovery | Phase 15 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI discovery not yet implemented. |
| 2.013 | Moments | AI experiences | Phase 16 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `ai` module provides generic `/api/v1/ai/generate` (defaults to `anthropic`, in-memory fallback); consent/twin/NL-discovery/recovery UI missing. |
| 2.014 | Spark | AI experiences | Phase 16 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI experiences not yet implemented. |
| 2.015 | Confidence | AI experiences | Phase 16 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI experiences not yet implemented. |
| 2.016 | Places | AI experiences | Phase 16 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI experiences not yet implemented. |
| 2.017 | AI suggestion review | AI recovery | Phase 16 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `ai` module provides generic `/api/v1/ai/generate` (defaults to `anthropic`, in-memory fallback); consent/twin/NL-discovery/recovery UI missing. |
| 2.018 | AI unavailable | AI recovery | Phase 16 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI recovery not yet implemented. |
| 2.019 | AI accessibility | AI recovery | Phase 16 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI recovery not yet implemented. |
| 2.020 | AI feedback | AI recovery | Phase 16 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for AI recovery not yet implemented. |
| 2.021 | Treasure Hunt setup | Quest detailed | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented in `quests.model.ts`, `quests.service.ts`, and `frontend/src/app/quest/setup.tsx`. |
| 2.022 | Area agreement | Quest detailed | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented mutual area approval & invalidation in `quests.service.ts` and `frontend/src/app/quest/area-agreement.tsx`. |
| 2.023 | Clue editor | Quest detailed | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented in `questClue.model.ts`, `questClue.service.ts`, and `frontend/src/app/quest/clue-editor.tsx`. |
| 2.024 | Clue review | Quest detailed | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented moderation, edit-resubmit & publish gating in `questClue.service.ts` and `frontend/src/app/quest/clue-review.tsx`. |
| 2.025 | Hunt progress | Quest play | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented in `quests.service.ts`, `questSocket.ts`, `useQuestSession.ts`, and `frontend/src/app/quest/hunt-progress.tsx`. |
| 2.026 | Checkpoint | Quest play | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented signed QR + accessible manual verification in `checkpointVerification.service.ts` and `frontend/src/app/quest/checkpoint.tsx`. |
| 2.027 | Final meeting point | Quest play | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented mutual consent reveal (zero tracking) in `quests.service.ts` and `frontend/src/app/quest/final-meeting-point.tsx`. |
| 2.028 | Quest complete | Quest play | Phase 3 | IMPLEMENTED | `COMPLETE` | Implemented in `quests.service.ts` and `frontend/src/app/quest/complete.tsx`. |
| 2.029 | Game paused | Game recovery | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.030 | Invite declined | Game recovery | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.031 | Unsafe clue | Game recovery | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.032 | Switch to normal date | Game recovery | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.033 | Test membership | Sandbox billing | Phase 18 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `billing` module (`billing.routes.ts`) has basic transaction endpoint with in-memory fallback; sandbox-only guard & UI missing. |
| 2.034 | Test checkout | Sandbox billing | Phase 18 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `billing` module (`billing.routes.ts`) has basic transaction endpoint with in-memory fallback; sandbox-only guard & UI missing. |
| 2.035 | Test entitlement | Sandbox billing | Phase 18 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `billing` module (`billing.routes.ts`) has basic transaction endpoint with in-memory fallback; sandbox-only guard & UI missing. |
| 2.130 | Chat invitation | Play Together | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.131 | Live session | Play Together | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.132 | After the game | Play Together | Phase 2 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase2PlayTogether.spec.ts` |
| 2.133 | Hockey warm-up | G63 / Neon Air Hockey | Phase 4 | IMPLEMENTED | `COMPLETE` | `HockeyWarmup.tsx` supports practice and accessible controls. Both players confirm readiness before the first serve. |
| 2.134 | Defend your goal | G63 / Neon Air Hockey | Phase 4 | IMPLEMENTED | `COMPLETE` | `HockeyRink.tsx`, `hockey.engine.ts` and `hockey.worker.ts` handle paddle input, puck movement and scoring to five. |
| 2.135 | Final score | G63 / Neon Air Hockey | Phase 4 | IMPLEMENTED | `COMPLETE` | `frontend/tests/e2e/r2Phase4Hockey.spec.ts` checks both scoreboards, the winner, reactions and a mutually accepted 0–0 rematch. |
| 2.136 | Tower setup | G64 / Co-op Tower Stack | Phase 5 | IMPLEMENTED | `COMPLETE` | `TowerSetup.tsx` shows starting platform, rules and starting player. `tower.engine.ts` initializes shared height zero. |
| 2.137 | Drop a block | G64 / Co-op Tower Stack | Phase 5 | IMPLEMENTED | `COMPLETE` | `TowerBoard.tsx`, `useTowerGame.ts`, `tower.engine.ts` and `tower.worker.ts` handle moving blocks, overlap trimming, collapse animation, drop error recovery and mid-drop disconnect recovery. |
| 2.138 | Tower result | G64 / Co-op Tower Stack | Phase 5 | IMPLEMENTED | `COMPLETE` | `TowerResult.tsx` and `towerBest.model.ts` display cooperative height, resilient personal best with same-session record preservation, and fresh 0-height rematch retaining previous best. |
| 2.139 | Duel setup | G65 / Reaction Duel | Phase 6 | IMPLEMENTED | `COMPLETE` | `DuelSetup.tsx` shares sound/vibration cue preferences via `duelPreferences.ts` with best-of-five rules. |
| 2.140 | Wait for GO | G65 / Reaction Duel | Phase 6 | IMPLEMENTED | `COMPLETE` | `DuelBoard.tsx`, `useReactionDuel.ts`, `duel.engine.ts` and `duel.worker.ts` handle private random GO timing, optimistic concurrency, ack-gated fairness, bounded retries and restart recovery. |
| 2.141 | Duel result | G65 / Reaction Duel | Phase 6 | IMPLEMENTED | `COMPLETE` | `DuelResult.tsx` displays winner, round wins, reaction times, false starts and verified rematch GO transition. |
| 2.142 | Secret prompt | G66 / Speed Draw & Guess | Phase 7 | IMPLEMENTED | `COMPLETE` | `DrawSetup.tsx` and `draw.prompts.ts` assign roles and keep the secret word strictly in artist-only `privateState`. |
| 2.143 | Draw and guess | G66 / Speed Draw & Guess | Phase 7 | IMPLEMENTED | `COMPLETE` | `DrawCanvas.tsx`, `DrawBoard.tsx`, `useSpeedDraw.ts`, `draw.engine.ts` and `draw.worker.ts` handle live SVG strokes (32 KB cap, explicit 400-stroke limit), serialized queue retries, guesses, 20s timer, private reporting and pause/resume. |
| 2.144 | Swap roles | G66 / Speed Draw & Guess | Phase 7 | IMPLEMENTED | `COMPLETE` | `DrawBoard.tsx` handles explicit role switches. `DrawResult.tsx` displays revealed answers and scores after equal turns. |
| 2.145 | Draw the top | G67 / Pass-the-Canvas | Phase 8 | IMPLEMENTED | `COMPLETE` | `CanvasTop.tsx` and `canvas.engine.ts` handle top drawing, 2 validated neck marks, private preview, and immutable locking. |
| 2.146 | Draw the bottom | G67 / Pass-the-Canvas | Phase 8 | IMPLEMENTED | `COMPLETE` | `CanvasBottom.tsx` shows only the 2 joining marks with proportional normalized `CanvasSurface.tsx` coordinates and immutable locking. |
| 2.147 | Big reveal | G67 / Pass-the-Canvas | Phase 8 | IMPLEMENTED | `COMPLETE` | `CanvasReveal.tsx` joins both halves after lock, enforces mutual save consent with single-copy private chat save, discard, private reporting, and 24h expiry cleanup. |
| 2.148 | Choose a power | G68 / Four in a Row | Phase 9 | IMPLEMENTED | `COMPLETE` | `FourSetup.tsx` requires selecting Remove Piece or Block Column before Ready; server enforces `POWER_REQUIRED` and locks choice for the match. |
| 2.149 | Play your turn | G68 / Four in a Row | Phase 9 | IMPLEMENTED | `COMPLETE` | `FourBoard.tsx`, `useFourInARow.ts` and `four.engine.ts` enforce 7×6 gravity, alternating turns, single-use powers, and one-turn column blocks. |
| 2.150 | Winning line | G68 / Four in a Row | Phase 9 | IMPLEMENTED | `COMPLETE` | `FourResult.tsx` highlights winning cells, handles simultaneous-win and board-full draws, and resets cleanly on rematch. |
| 2.151 | Hide your treasures | G69 / Hidden Treasure Grid | Phase 10 | IMPLEMENTED | `COMPLETE` | `TreasureSetup.tsx` and `treasure.engine.ts` enforce 3 distinct cups, immutable locking, and strict private storage. |
| 2.152 | Search the grid | G69 / Hidden Treasure Grid | Phase 10 | IMPLEMENTED | `COMPLETE` | `TreasureBoard.tsx` and `useHiddenTreasure.ts` enforce alternating turns, repeated-search rejection, hits/misses, and turn notifications. |
| 2.153 | Treasures found | G69 / Hidden Treasure Grid | Phase 10 | IMPLEMENTED | `COMPLETE` | `TreasureResult.tsx` crowns the first player to find 3 cups, keeps hidden cups private on abandonment/expiry, and resets cleanly on rematch. |
| 2.154 | Private roll | G70 / Liar's Dice | Phase 11 | IMPLEMENTED | `COMPLETE` | `dice.engine.ts`, `DiceSetup.tsx`, and `DiceBoard.tsx` enforce explicit one-time `Roll` (`ROLLING` → `BIDDING`) generating 3 fresh private dice per player (faces 1–6, no wildcards) and keeping opponent dice hidden across reconnects. |
| 2.155 | Raise or challenge | G70 / Liar's Dice | Phase 11 | IMPLEMENTED | `COMPLETE` | `DiceBoard.tsx`, `useLiarsDice.ts`, and `games.service.ts` enforce bid bounds (1–6), strictly higher raises, alternating turns, valid UUID action IDs, and concurrent stale `expectedSeq`/duplicate rejection. |
| 2.156 | Lift the cups | G70 / Liar's Dice | Phase 11 | IMPLEMENTED | `COMPLETE` | `dice.engine.ts` transitions challenged games to `CUPS_REVEALED`; `DiceResult.tsx` and result heading hide the winner until explicit `Reveal`, highlight matching faces with zero stakes, and atomically clean up dice on abandonment/exit/reconnect/block/unmatch. |
| 2.157 | Sound check | G71 / Beat Battle | Phase 12 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G71 / Beat Battle not yet implemented. |
| 2.158 | Name that beat | G71 / Beat Battle | Phase 12 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G71 / Beat Battle not yet implemented. |
| 2.159 | Beat results | G71 / Beat Battle | Phase 12 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G71 / Beat Battle not yet implemented. |
| 2.160 | Choose roles | G72 / Escape the Room | Phase 13 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G72 / Escape the Room not yet implemented. |
| 2.161 | Solve together | G72 / Escape the Room | Phase 13 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G72 / Escape the Room not yet implemented. |
| 2.162 | Room result | G72 / Escape the Room | Phase 13 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G72 / Escape the Room not yet implemented. |
| 2.081 | Dream Date Builder setup | G22 / Dream Date Builder | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G22 / Dream Date Builder not yet implemented. |
| 2.082 | Dream Date Builder interaction | G22 / Dream Date Builder | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G22 / Dream Date Builder not yet implemented. |
| 2.083 | Dream Date Builder outcome | G22 / Dream Date Builder | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G22 / Dream Date Builder not yet implemented. |
| 2.096 | Treasure Hunt setup | G28 / Treasure Hunt | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G28 / Treasure Hunt not yet implemented. |
| 2.097 | Treasure Hunt interaction | G28 / Treasure Hunt | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G28 / Treasure Hunt not yet implemented. |
| 2.098 | Treasure Hunt outcome | G28 / Treasure Hunt | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G28 / Treasure Hunt not yet implemented. |
| 2.114 | Second Spark setup | G43 / Second Spark | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G43 / Second Spark not yet implemented. |
| 2.115 | Second Spark interaction | G43 / Second Spark | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G43 / Second Spark not yet implemented. |
| 2.116 | Second Spark outcome | G43 / Second Spark | Phase 17 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G43 / Second Spark not yet implemented. |
| 2.126 | Loading / pending | Shared recovery states | Phase 19 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Shared recovery states not yet implemented. |
| 2.127 | Error / offline | Shared recovery states | Phase 19 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Shared recovery states not yet implemented. |
| 2.128 | Empty / denied | Shared recovery states | Phase 19 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Shared recovery states not yet implemented. |
| 2.129 | Success / exit | Shared recovery states | Phase 19 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Shared recovery states not yet implemented. |
