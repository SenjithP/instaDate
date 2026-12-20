# Release 1 readiness review through Phase 10

Phase 11 development is approved against the local code checks for Phases 0–10. Production release approval remains pending. The following evidence covers this working tree and isolated tests. No production deployment, migration, backup or restore was performed.

| Area | Changes and evidence | Remaining checks |
| --- | --- | --- |
| 0 · Baseline | The existing preparation bundle passed Git verification. All 305 manifest hashes matched. | That archive predates these edits. Capture the reviewed release commit and deployment configuration separately. |
| 1 · Data and safety | Added restart recovery for terminal date writes, plan-scoped share revocation, conditional state updates and indexed background recovery. Restored three collections and compared documents and indexes. | Rehearse the index deployment and a full point-in-time restore on an isolated copy of the deployment. |
| 2 · Authentication | A separate MongoDB cooldown survives OTP cleanup. Refresh and body reads have timeouts. Offline logout clears local state. The sessions screen provides recovery actions. | Validate real delivery, provider timeouts and session revocation across devices. |
| 3–4 · Onboarding and verification | Both Cloudinary browser tests passed. They each upload a tiny PNG. No Didit production decision was submitted. | Verify Didit workflows, callback configuration, camera permissions and denial recovery on release devices. |
| 5–6 · Location and availability | Ran existing home, location and intent regression scenarios. Shared app recovery and networking changes apply here too. | Exercise actual GPS and mobile background transitions. |
| 7 · Discovery | Ignore superseded Radar responses and reset visible people when a live session stops. Rechecked the browser flow after the change. | Exercise poor reception and GPS permission changes on devices. |
| 8–9 · Interests and chat | Ran the existing interests, chat and reconnect scenarios. Background jobs retry separately and avoid overlapping scheduled sweeps on one worker. | Verify service restarts, cross-worker recovery, queue monitoring and offline delivery on deployment infrastructure. |
| 10 · Planning | Use unique reviewed proposal IDs, actual timestamps and Place IDs. Recover partial writes. Confirm before generating a link and invalidate it when the plan changes or ends. Nine Phase 10 tests passed against temporary MongoDB, including write interruption and duplicate retries. | Test Google Places with live data, including real schedule changes. Opening hours use the supplied venue offset and weekly schedule. Verify exceptions and daylight-saving changes separately. Test signed-in app links on real devices. |

## Code verification

The final local run passed 225 backend tests, 106 frontend tests and 62 browser tests. Backend and frontend TypeScript checks and frontend lint passed. The two live Cloudinary cases passed in the earlier run and were excluded from the local rerun.

A failed counterproposal now restores the previous venue, activity, budget and expiry along with timing, approvals and revision state. The database regression test verifies the restored plan and subsequent acceptance of the original invitation. Chat uses the saved timestamp when available.

## Deployment gates

- Configure secrets through the deployment secret store. Production startup rejects mock auth, missing database configuration, wildcard origins, placeholder and reused signing keys. Local configuration is not evidence of deployed settings.
- Run the existing backend preflight and additive index deployment against staging before promoting the release. Check the OTP issuance TTL, unique legacy source and pending date sync indexes. Production disables automatic index creation.
- Use the [restore procedure](RESTORE_DRILL.md) and retain the results. Include external media and independent recovery of secrets. Verify encrypted storage, backup alerts and recovery objectives with the hosting operator.
- Exercise the live provider and physical-device cases above. Check request IDs, sanitized error logs, retry counts and outstanding operations in the deployed environment. Verify access to logs is restricted.
- Review application permissions and dependencies for the exact deployment build. A passing functional suite cannot certify the absence of every bug or vulnerability.
