# MeetNow Release 1 — Development Guidelines (`14_DEVELOPMENT_GUIDELINES.md`)

**Document ID:** `14_DEVELOPMENT_GUIDELINES`  
**Audience:** All engineers and AI-assisted development sessions working on Release 1.

---

## Mandatory 20-Point Session Protocol

1. **Read the original specifications before implementing a workflow:** Always consult `D:\user_stories\MeetNow_R1_Master_Screen_Flowbook.pdf`, `D:\user_stories\MeetNow_R1_User_Stories.pdf`, and [01_RELEASE_1_REQUIREMENTS.md](./01_RELEASE_1_REQUIREMENTS.md) for the exact Screen IDs (`1.001`–`1.095`).
2. **Read the relevant architecture and state-transition documentation:** Review [05_DATABASE_ARCHITECTURE.md](./05_DATABASE_ARCHITECTURE.md) and [06_STATE_TRANSITIONS.md](./06_STATE_TRANSITIONS.md) before writing schema, API, or state-machine code.
3. **Read the current project progress:** Check [15_DEVELOPMENT_PROGRESS.md](./15_DEVELOPMENT_PROGRESS.md) and [09_MASTER_DEVELOPMENT_CHECKLIST.md](./09_MASTER_DEVELOPMENT_CHECKLIST.md) to confirm the current authorized phase.
4. **Identify the phase and story IDs being implemented:** Explicitly state the target Phase number, Screen IDs (`1.xxx`), and pending Product Decisions ([12_PRODUCT_DECISIONS.md](./12_PRODUCT_DECISIONS.md)) before editing code.
5. **Inspect existing code before proposing changes:** Read the target files listed in [07_COMPONENT_AND_MODULE_INVENTORY.md](./07_COMPONENT_AND_MODULE_INVENTORY.md) rather than assuming behavior.
6. **Reuse existing components where suitable:** Prefer extending existing UI tokens (`frontend/src/theme/tokens.ts`), `SurfaceCard`, `PrimaryGradientButton`, `apiClient`, and repository patterns over rewriting.
7. **Preserve the approved visual design:** Do not redesign screens that already match MeetNow's lavender/purple visual identity unless required by an R1 functional gap.
8. **Implement only the explicitly authorized phase:** Stay strictly within the scope of the active phase in [09_MASTER_DEVELOPMENT_CHECKLIST.md](./09_MASTER_DEVELOPMENT_CHECKLIST.md).
9. **Do not silently introduce additional product behavior:** Zero specification drift. Any unresolved requirement must be escalated to [12_PRODUCT_DECISIONS.md](./12_PRODUCT_DECISIONS.md) rather than invented.
10. **Enforce required rules on the server as well as the frontend:** Age (>=18), 3 km max discovery radius, mutual eligibility, block enforcement, 15-min interest TTL, 90-min live TTL, and consent checks must all be enforced server-side.
11. **Handle loading, error, empty, and success states:** Every screen must implement the shared recovery patterns (`1.092`–`1.095`) and preserve safe unfinished drafts on failure.
12. **Test all applicable acceptance criteria:** Run unit, integration, and acceptance scenarios from [10_QA_TEST_STRATEGY.md](./10_QA_TEST_STRATEGY.md) and [11_ACCEPTANCE_TEST_CASES.md](./11_ACCEPTANCE_TEST_CASES.md).
13. **Check affected existing workflows for regressions:** Run `npx tsc --noEmit` (frontend & backend), `npx eslint --no-cache .` (frontend), and backend test suites after changes.
14. **Update the traceability matrix:** Update [08_REQUIREMENTS_TRACEABILITY_MATRIX.md](./08_REQUIREMENTS_TRACEABILITY_MATRIX.md) and [08_REQUIREMENTS_TRACEABILITY_MATRIX.csv](./08_REQUIREMENTS_TRACEABILITY_MATRIX.csv) with verified statuses only.
15. **Update the master checklist:** Check off only tasks verified with passing code and tests in [09_MASTER_DEVELOPMENT_CHECKLIST.md](./09_MASTER_DEVELOPMENT_CHECKLIST.md).
16. **Update the development progress log:** Record completed work, changed files, test results, and next steps in [15_DEVELOPMENT_PROGRESS.md](./15_DEVELOPMENT_PROGRESS.md).
17. **Document unresolved issues honestly:** Record blockers, failing checks, or partial implementations transparently.
18. **Do not mark incomplete work as complete:** Never mark `IMPLEMENTED` or `QA_PASSED` without direct test/command evidence.
19. **Do not begin the next phase without authorization:** Stop at phase exit criteria and await explicit user approval.
20. **Preserve existing user changes and sensitive credentials:** Never commit `.env`, keystores, `google-services.json`, or tokens; never run destructive Git commands (`reset --hard`, `clean -fd`, force push).
