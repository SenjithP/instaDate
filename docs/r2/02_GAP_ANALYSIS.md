# Release 2 — Gap Analysis (All 81 Stories)

Synchronized 1:1 with `docs/r2/08_REQUIREMENTS_TRACEABILITY_MATRIX.csv`.

## 1. Summary Counts

| Gap Classification | Implementation Status | Count | Notes |
|---|---|---:|---|
| Implemented | `COMPLETE` | 0 | R1 base platform is inherited; R2 screens are not yet built |
| Partial | `BACKEND_SCAFFOLD_ONLY` | 12 | Initial backend scaffolds exist in `ai`, `billing`, `games`, `quests` |
| Missing | `NOT_STARTED` | 69 | Frontend R2 screens, 10 games, 3 experiences, socket game sync |
| Conflicting | `CONFLICT` | 0 | See scaffold conflicts below |

## 2. Immediate Implementation Conflicts & Technical Gaps

1. **Hardcoded Game ID (`backend/src/modules/games/games.service.ts:20`)**: `createGameSession` hardcodes `gameId: 'game-module'` instead of validating `G63–G72`, `G22`, `G28`, `G43`.
2. **AI Provider Default (`backend/src/modules/ai/ai.controller.ts:9`, `ai.model.ts:9`)**: Defaults to `anthropic`; must switch to approved configurable provider (`GEMINI_FLASH` / `AI_PROVIDER` env).
3. **In-Memory AI & Billing Maps (`ai.repository.ts:6`, `billing.repository.ts:5`)**: Must fail closed in production and keep billing strictly sandbox-only in R2.

## 3. Story-by-Story Classification (81 Stories)

| Screen ID | Title | Journey | Phase | Gap | Impl Status | Evidence |
|---|---|---|---|---|---|---|
| 2.001 | Play home | Play hub | Phase 2 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `games` module (`games.routes.ts`, `games.service.ts`) exists with hardcoded `gameId: 'game-module'`; frontend & socket sync missing. |
| 2.002 | Game details | Play hub | Phase 2 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `games` module (`games.routes.ts`, `games.service.ts`) exists with hardcoded `gameId: 'game-module'`; frontend & socket sync missing. |
| 2.003 | Invitation | Play hub | Phase 2 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `games` module (`games.routes.ts`, `games.service.ts`) exists with hardcoded `gameId: 'game-module'`; frontend & socket sync missing. |
| 2.004 | Game lobby | Play hub | Phase 2 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `games` module (`games.routes.ts`, `games.service.ts`) exists with hardcoded `gameId: 'game-module'`; frontend & socket sync missing. |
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
| 2.021 | Treasure Hunt setup | Quest detailed | Phase 3 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `quests` module (`quests.routes.ts`, `quests.model.ts`) has basic quest/checkpoint CRUD; R2 quest UI & per-user progress missing. |
| 2.022 | Area agreement | Quest detailed | Phase 3 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Quest detailed not yet implemented. |
| 2.023 | Clue editor | Quest detailed | Phase 3 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Quest detailed not yet implemented. |
| 2.024 | Clue review | Quest detailed | Phase 3 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Quest detailed not yet implemented. |
| 2.025 | Hunt progress | Quest play | Phase 3 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `quests` module (`quests.routes.ts`, `quests.model.ts`) has basic quest/checkpoint CRUD; R2 quest UI & per-user progress missing. |
| 2.026 | Checkpoint | Quest play | Phase 3 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Quest play not yet implemented. |
| 2.027 | Final meeting point | Quest play | Phase 3 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Quest play not yet implemented. |
| 2.028 | Quest complete | Quest play | Phase 3 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Quest play not yet implemented. |
| 2.029 | Game paused | Game recovery | Phase 2 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Game recovery not yet implemented. |
| 2.030 | Invite declined | Game recovery | Phase 2 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Game recovery not yet implemented. |
| 2.031 | Unsafe clue | Game recovery | Phase 2 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Game recovery not yet implemented. |
| 2.032 | Switch to normal date | Game recovery | Phase 2 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Game recovery not yet implemented. |
| 2.033 | Test membership | Sandbox billing | Phase 18 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `billing` module (`billing.routes.ts`) has basic transaction endpoint with in-memory fallback; sandbox-only guard & UI missing. |
| 2.034 | Test checkout | Sandbox billing | Phase 18 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `billing` module (`billing.routes.ts`) has basic transaction endpoint with in-memory fallback; sandbox-only guard & UI missing. |
| 2.035 | Test entitlement | Sandbox billing | Phase 18 | PARTIAL | `BACKEND_SCAFFOLD_ONLY` | Backend `billing` module (`billing.routes.ts`) has basic transaction endpoint with in-memory fallback; sandbox-only guard & UI missing. |
| 2.130 | Chat invitation | Play Together | Phase 2 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Play Together not yet implemented. |
| 2.131 | Live session | Play Together | Phase 2 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Play Together not yet implemented. |
| 2.132 | After the game | Play Together | Phase 2 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for Play Together not yet implemented. |
| 2.133 | Hockey warm-up | G63 / Neon Air Hockey | Phase 4 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G63 / Neon Air Hockey not yet implemented. |
| 2.134 | Defend your goal | G63 / Neon Air Hockey | Phase 4 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G63 / Neon Air Hockey not yet implemented. |
| 2.135 | Final score | G63 / Neon Air Hockey | Phase 4 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G63 / Neon Air Hockey not yet implemented. |
| 2.136 | Tower setup | G64 / Co-op Tower Stack | Phase 5 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G64 / Co-op Tower Stack not yet implemented. |
| 2.137 | Drop a block | G64 / Co-op Tower Stack | Phase 5 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G64 / Co-op Tower Stack not yet implemented. |
| 2.138 | Tower result | G64 / Co-op Tower Stack | Phase 5 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G64 / Co-op Tower Stack not yet implemented. |
| 2.139 | Duel setup | G65 / Reaction Duel | Phase 6 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G65 / Reaction Duel not yet implemented. |
| 2.140 | Wait for GO | G65 / Reaction Duel | Phase 6 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G65 / Reaction Duel not yet implemented. |
| 2.141 | Duel result | G65 / Reaction Duel | Phase 6 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G65 / Reaction Duel not yet implemented. |
| 2.142 | Secret prompt | G66 / Speed Draw & Guess | Phase 7 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G66 / Speed Draw & Guess not yet implemented. |
| 2.143 | Draw and guess | G66 / Speed Draw & Guess | Phase 7 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G66 / Speed Draw & Guess not yet implemented. |
| 2.144 | Swap roles | G66 / Speed Draw & Guess | Phase 7 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G66 / Speed Draw & Guess not yet implemented. |
| 2.145 | Draw the top | G67 / Pass-the-Canvas | Phase 8 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G67 / Pass-the-Canvas not yet implemented. |
| 2.146 | Draw the bottom | G67 / Pass-the-Canvas | Phase 8 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G67 / Pass-the-Canvas not yet implemented. |
| 2.147 | Big reveal | G67 / Pass-the-Canvas | Phase 8 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G67 / Pass-the-Canvas not yet implemented. |
| 2.148 | Choose a power | G68 / Four in a Row | Phase 9 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G68 / Four in a Row not yet implemented. |
| 2.149 | Play your turn | G68 / Four in a Row | Phase 9 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G68 / Four in a Row not yet implemented. |
| 2.150 | Winning line | G68 / Four in a Row | Phase 9 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G68 / Four in a Row not yet implemented. |
| 2.151 | Hide your treasures | G69 / Hidden Treasure Grid | Phase 10 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G69 / Hidden Treasure Grid not yet implemented. |
| 2.152 | Search the grid | G69 / Hidden Treasure Grid | Phase 10 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G69 / Hidden Treasure Grid not yet implemented. |
| 2.153 | Treasures found | G69 / Hidden Treasure Grid | Phase 10 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G69 / Hidden Treasure Grid not yet implemented. |
| 2.154 | Private roll | G70 / Liar's Dice | Phase 11 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G70 / Liar's Dice not yet implemented. |
| 2.155 | Raise or challenge | G70 / Liar's Dice | Phase 11 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G70 / Liar's Dice not yet implemented. |
| 2.156 | Lift the cups | G70 / Liar's Dice | Phase 11 | MISSING | `NOT_STARTED` | Frontend screens, authoritative backend logic, and tests for G70 / Liar's Dice not yet implemented. |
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
