# Phase 4 production setup

## Backend

Use the backend environment template and a secret manager. Keep all provider secrets on the backend.

- Set NODE_ENV=production and AUTH_MOCK_MODE=false. Configure MongoDB, CORS, JWT secrets, Redis for multiple API instances, public HTTPS URLs, and the existing email, phone and Google providers.
- Use FACE_VERIFICATION_PROVIDER=local. Install the locked backend dependencies. Start the server from the backend directory with the installed model files available. The server needs the Human, face-api and TensorFlow WebAssembly packages at runtime.
- Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET. Check that authenticated image delivery requires a signed URL and the server can read image metadata. Ensure moderators can review evidence using authorized Cloudinary access.
- Set MODERATOR_API_SECRET separately from all provider credentials. Keep it out of the mobile and web apps. Assign reviewers and monitor the 24-hour target.
- Set DIDIT_API_KEY and DIDIT_WEBHOOK_SECRET for the same live account. DIDIT_WEBHOOK_SECRET_PREVIOUS is optional during rotation.
- Set DIDIT_API_BASE_URL=https://verification.didit.me and DIDIT_CALLBACK_URL to the deployed web application's HTTPS /verification-status route. A browser return never grants approval.
- Use separate published workflows. DIDIT_WORKFLOW_ID must produce a liveness check with age estimation enabled and an adult threshold. DIDIT_ID_WORKFLOW_ID must produce a government ID check with an adult age or birth date. Configure face matching and supported documents in the provider console.
- Send Didit status.updated notifications to the public API at /api/v1/webhooks/didit. Enable V2 signing. The service retrieves the current decision before recording a result. Ensure outbound HTTPS to Didit is available.
- Review the existing Release 1 migrations and index checks against a backed-up staging copy before rolling out. Inventory older accounts without verification records and route them through verification if needed.

## Frontend and release checks

Set the production EXPO_PUBLIC_API_URL and public Firebase configuration before rebuilding the Expo app. Leave EXPO_PUBLIC_ISOLATED_E2E unset. Verify HTTPS return routing, mobile camera permissions and device settings recovery.

Check a consenting adult's real live selfie, all three gestures, wrong gestures, camera denial and low lighting. Test both workflows with Didit-approved test cases in staging. Check pending review, rejection, appeal with private evidence, decision retry after an interrupted write and verified app entry. Confirm that a public link cannot display the evidence. Check retention and deletion settings in both provider consoles.

Use the Didit [webhook guide](https://docs.didit.me/integration/webhooks), [session decision reference](https://docs.didit.me/sessions-api/retrieve-session) and [data models](https://docs.didit.me/reference/data-models).
