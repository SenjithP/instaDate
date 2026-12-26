# Release 2 — Development Guidelines

1. **Reuse R1 First:** Use existing `authGuard`, `validate`, `AppError` subclasses (`BadRequestError`, `ForbiddenError`, `ConflictError`), `userRepository`, `matchesRepository`, `emitToUser`, `emitToMatch`, and `PrimaryGradientButton` / `SurfaceCard`.
2. **Server Authority:** Never trust client scores, turn order, timers, or win claims. Validate every move and transition on the server.
3. **No Silent In-Memory Fallbacks in Production:** Repositories must require MongoDB when `NODE_ENV === 'production'`.
4. **Strict Zod Validation:** All REST bodies/queries and Socket.IO payloads must be schema-validated before service execution.
5. **Privacy & Safety Parity:** Every R2 screen must respect blocks, unmatches, `isUnderageBlocked`, and provide Back / Exit / Help + Report/Block access.
6. **Optionality:** Never force a user into a game, AI feature, or quest to use core R1 chat or dating.
