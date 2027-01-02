# Release 2 — Product Decisions Register

All Phase 0 product decisions are finalized below and applied consistently across `20_MULTIPLAYER_ARCHITECTURE.md`, `22_GAME_RULES_AND_EDGE_CASES.md`, and `23_AI_ARCHITECTURE_AND_PRIVACY.md`.

| ID | Topic | Approved Decision | Status | Dependent Documents |
|---|---|---|---|---|
| PD-R2-001 | **Game & Experience Catalog** | 10 games (`G63–G72`: `2.133–2.162`) + 3 experiences (`G22` `2.081–2.083`, `G28` `2.096–2.098`, `G43` `2.114–2.116`) | **Approved** | `01`, `08`, `09`, `22` |
| PD-R2-002 | **Game Invitation Expiry** | **120 seconds** for live game invites (`G63–G66`, `G68`, `G70–G72`); **15 minutes** for async/experience invites (`G67`, `G69`, `G22`, `G28`, `G43`) | **Approved** | `06`, `19`, `20`, `21` |
| PD-R2-003 | **Disconnect Grace Window** | **30 seconds** (`ACTIVE` → `PAUSED` → `ABANDONED`) for live games (`G63–G66`, `G68`, `G70–G72`); **no auto-abandonment** on disconnect for async games/experiences (`G67`, `G69`, `G22`, `G28`, `G43` remain `ACTIVE` until 24h inactivity or explicit exit) | **Approved** | `06`, `19`, `20`, `22` |
| PD-R2-004 | **AI Provider & Model** | Configurable `AI_PROVIDER=gemini` (`gemini-3.5-flash-lite` at `$0.30` input / `$2.50` output per 1M tokens incl. thinking tokens) replacing `anthropic` default; 20 req/day/user + USD budget cap + Redis template cache + deterministic fallback | **Approved** | `23`, `24` |
| PD-R2-005 | **AI Memory Retention** | Explicit opt-in only (`2.005`), **30-day rolling TTL** on `AiInteraction`, instant user deletion (`2.008`), and cascade purge on account deletion | **Approved** | `05`, `23` |
| PD-R2-006 | **G71 Beat Battle Music Source** | **Bundled royalty-free / cleared 3-second audio clips** served from CDN/app bundle (zero third-party music licensing fees in R2; clips never published in chat) | **Approved** | `22`, `24` |
| PD-R2-007 | **Sandbox Billing Scope** | Sandbox-only UI/API (`2.033–2.035`); **zero real payments** in R2 (`NODE_ENV=production` blocks non-sandbox charges with `403 SANDBOX_ONLY`) | **Approved** | `05`, `06`, `13`, `21` |
