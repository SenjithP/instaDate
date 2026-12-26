# Release 2 — QA Test Strategy

1. **Unit & Schema Tests (Backend & Frontend):** Zod schemas, state-transition guards, 10 game-engine scoring/win/tie/timeout functions, AI prompt/consent guards.
2. **Integration Tests (Backend):** Isolated MongoDB + Redis tests for `/api/v1/{games,ai,billing,quests}`, match/block authorization, idempotency, and sandbox-only billing isolation.
3. **Multiplayer & Socket.IO Tests:** Two-client socket tests (`emitToMatch`, lobby readiness, disconnect → `PAUSED`, reconnect within grace window, forfeit/abandon, anti-cheat server validation).
4. **End-to-End & Device Tests:** Playwright web + Android/iOS physical device checks for latency, background/foreground reconnect, audio (`G71 Beat Battle`), canvas (`G66`, `G67`), accessibility (`textScale`, `highContrast`, `reducedMotion`), and R1 regression.
5. **Release 1 Regression Gate:** Every R2 PR must pass the full R1 verification workflow (`.github/workflows/release-verification.yml`).
