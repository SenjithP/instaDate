# Release 2 — Acceptance Test Cases (81 Primary + 25 Boundary/Recovery)

Every primary case below is derived directly from `docs/r2/requirements/MeetNow_R2_User_Stories.pdf`.

## 1. Primary Acceptance Cases (81 Screens)

### TC-R2-2.001 — 2.001 | Play home (Play hub)
- **Actions:** This screen presents Browse games, categories, existing matches. I review the information, enter or select what is needed, then use “Choose game”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.002 (Game details). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Choose game”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.002 — 2.002 | Game details (Play hub)
- **Actions:** This screen presents Rules, duration, accessibility, safety. I review the information, enter or select what is needed, then use “Invite”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.003 (Invitation). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Invite”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.003 — 2.003 | Invitation (Play hub)
- **Actions:** This screen presents Accept, decline, normal chat. I review the information, enter or select what is needed, then use “Respond”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.004 (Game lobby). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Respond”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.004 — 2.004 | Game lobby (Play hub)
- **Actions:** This screen presents Both ready, cancel, reconnect. I review the information, enter or select what is needed, then use “Start”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Start”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.005 — 2.005 | AI introduction (AI controls)
- **Actions:** This screen presents Explain AI, opt in, skip. I review the information, enter or select what is needed, then use “Enable”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.006 (Twin preferences). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Enable”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.006 — 2.006 | Twin preferences (AI controls)
- **Actions:** This screen presents Edit interests, memory, delete. I review the information, enter or select what is needed, then use “Save”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.007 (Sync permissions). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Save”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.007 — 2.007 | Sync permissions (AI controls)
- **Actions:** This screen presents Select permitted preferences, revoke. I review the information, enter or select what is needed, then use “Compare”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.008 (AI privacy). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Compare”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.008 — 2.008 | AI privacy (AI controls)
- **Actions:** This screen presents View memory, delete, disable. I review the information, enter or select what is needed, then use “Save”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Save”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.009 — 2.009 | Natural language search (AI discovery)
- **Actions:** This screen presents Free 45 min, coffee, music. I review the information, enter or select what is needed, then use “Review filters”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.010 (Parsed request). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Review filters”, the app validates required information and permissions before proceeding. Any new-person discovery must enforce mutual eligibility, blocks and the strict 3 km maximum. Never reveal precise coordinates or silently expand the radius.

### TC-R2-2.010 — 2.010 | Parsed request (AI discovery)
- **Actions:** This screen presents Time, activity, 3 km, edit. I review the information, enter or select what is needed, then use “Find nearby”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.011 (Pulse results). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Find nearby”, the app validates required information and permissions before proceeding. Any new-person discovery must enforce mutual eligibility, blocks and the strict 3 km maximum. Never reveal precise coordinates or silently expand the radius.

### TC-R2-2.011 — 2.011 | Pulse results (AI discovery)
- **Actions:** This screen presents Eligible opportunities, why shown. I review the information, enter or select what is needed, then use “View”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.012 (Window). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “View”, the app validates required information and permissions before proceeding. Any new-person discovery must enforce mutual eligibility, blocks and the strict 3 km maximum. Never reveal precise coordinates or silently expand the radius.

### TC-R2-2.012 — 2.012 | Window (AI discovery)
- **Actions:** This screen presents Availability overlap, planned slots. I review the information, enter or select what is needed, then use “Select time”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Select time”, the app validates required information and permissions before proceeding. Any new-person discovery must enforce mutual eligibility, blocks and the strict 3 km maximum. Never reveal precise coordinates or silently expand the radius.

### TC-R2-2.013 — 2.013 | Moments (AI experiences)
- **Actions:** This screen presents Activity and mood, nearby options. I review the information, enter or select what is needed, then use “Explore”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.014 (Spark). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Explore”, the app validates required information and permissions before proceeding. Any new-person discovery must enforce mutual eligibility, blocks and the strict 3 km maximum. Never reveal precise coordinates or silently expand the radius.

### TC-R2-2.014 — 2.014 | Spark (AI experiences)
- **Actions:** This screen presents Private curiosity, mutual reveal only. I review the information, enter or select what is needed, then use “Express interest”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.015 (Confidence). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Express interest”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.015 — 2.015 | Confidence (AI experiences)
- **Actions:** This screen presents Practice opener, private roleplay, skip. I review the information, enter or select what is needed, then use “Practice”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.016 (Places). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Practice”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.016 — 2.016 | Places (AI experiences)
- **Actions:** This screen presents Public venue suggestions, verified hours, accessibility. I review the information, enter or select what is needed, then use “Choose”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Choose”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.017 — 2.017 | AI suggestion review (AI recovery)
- **Actions:** This screen presents Edit, reject, never auto-send. I review the information, enter or select what is needed, then use “Use suggestion”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.018 (AI unavailable). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Use suggestion”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.018 — 2.018 | AI unavailable (AI recovery)
- **Actions:** This screen presents Approved templates, normal chat. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.019 (AI accessibility). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.019 — 2.019 | AI accessibility (AI recovery)
- **Actions:** This screen presents Simplified text, pacing, opt out. I review the information, enter or select what is needed, then use “Save”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.020 (AI feedback). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Save”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.020 — 2.020 | AI feedback (AI recovery)
- **Actions:** This screen presents Incorrect suggestion, report, delete. I review the information, enter or select what is needed, then use “Submit”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Submit”, the app validates required information and permissions before proceeding. AI is optional; show suggestions for review, allow correction and withdrawal, and never send or accept on the user’s behalf.

### TC-R2-2.021 — 2.021 | Treasure Hunt setup (Quest detailed)
- **Actions:** This screen presents Explorer, treasure role, public area. I review the information, enter or select what is needed, then use “Invite”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.022 (Area agreement). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Invite”, the app validates required information and permissions before proceeding. Any new-person discovery must enforce mutual eligibility, blocks and the strict 3 km maximum. Never reveal precise coordinates or silently expand the radius.

### TC-R2-2.022 — 2.022 | Area agreement (Quest detailed)
- **Actions:** This screen presents Both approve venue, boundaries, time. I review the information, enter or select what is needed, then use “Confirm”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.023 (Clue editor). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Confirm”, the app validates required information and permissions before proceeding. Show actual provider status, price and terms where applicable; never invent availability or confirm a payment or booking that has not succeeded.

### TC-R2-2.023 — 2.023 | Clue editor (Quest detailed)
- **Actions:** This screen presents Text, photo, preview, moderation. I review the information, enter or select what is needed, then use “Submit clue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.024 (Clue review). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Submit clue”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.024 — 2.024 | Clue review (Quest detailed)
- **Actions:** This screen presents Approved public checkpoint, edit rejected clue. I review the information, enter or select what is needed, then use “Publish”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Publish”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.025 — 2.025 | Hunt progress (Quest play)
- **Actions:** This screen presents Clue 1, hint, timer, stop. I review the information, enter or select what is needed, then use “Reveal hint”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.026 (Checkpoint). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Reveal hint”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.026 — 2.026 | Checkpoint (Quest play)
- **Actions:** This screen presents Scan signed QR, manual accessible alternative. I review the information, enter or select what is needed, then use “Verify”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.027 (Final meeting point). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Verify”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.027 — 2.027 | Final meeting point (Quest play)
- **Actions:** This screen presents Both approve reveal, no tracking. I review the information, enter or select what is needed, then use “Confirm”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.028 (Quest complete). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Confirm”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.028 — 2.028 | Quest complete (Quest play)
- **Actions:** This screen presents Meet normally, end, report. I review the information, enter or select what is needed, then use “Finish”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Finish”, the app validates required information and permissions before proceeding. Protect the reporter’s privacy, respect blocking immediately and preserve access to reporting after unmatching.

### TC-R2-2.029 — 2.029 | Game paused (Game recovery)
- **Actions:** This screen presents Reconnect, resume, exit. I review the information, enter or select what is needed, then use “Resume”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.030 (Invite declined). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Resume”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.030 — 2.030 | Invite declined (Game recovery)
- **Actions:** This screen presents Normal chat, no penalty. I review the information, enter or select what is needed, then use “Back”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.031 (Unsafe clue). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Back”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.031 — 2.031 | Unsafe clue (Game recovery)
- **Actions:** This screen presents Report, replace, stop game. I review the information, enter or select what is needed, then use “Exit”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.032 (Switch to normal date). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Exit”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.032 — 2.032 | Switch to normal date (Game recovery)
- **Actions:** This screen presents Both review ordinary plan. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.033 — 2.033 | Test membership (Sandbox billing)
- **Actions:** This screen presents Sandbox only, test account. I review the information, enter or select what is needed, then use “Test purchase”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.034 (Test checkout). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Test purchase”, the app validates required information and permissions before proceeding. Show clear terms and actual purchase status. No charge in test flows; paid access requires verified entitlement. Core dating and safety remain free.

### TC-R2-2.034 — 2.034 | Test checkout (Sandbox billing)
- **Actions:** This screen presents Simulated success, failure, cancel. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.035 (Test entitlement). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Show clear terms and actual purchase status. No charge in test flows; paid access requires verified entitlement. Core dating and safety remain free.

### TC-R2-2.035 — 2.035 | Test entitlement (Sandbox billing)
- **Actions:** This screen presents Restore, expiry, refund simulation. I review the information, enter or select what is needed, then use “Test restore”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Test restore”, the app validates required information and permissions before proceeding. Show clear terms and actual purchase status. No charge in test flows; paid access requires verified entitlement. Core dating and safety remain free.

### TC-R2-2.130 — 2.130 | Chat invitation (Play Together)
- **Actions:** Existing match, 10 games and date activities, Rules and duration. I can choose “Choose game”.
- **Expected Outcome:** Open Play Together in chat and choose a game to review its rules at 2.002. Send an invitation only when I confirm.
- **Acceptance Criteria:** Only active matches may invite. A decline returns to chat without a penalty. Both must be ready at 2.004.

### TC-R2-2.131 — 2.131 | Live session (Play Together)
- **Actions:** Reactions and chat, Pause or leave. I can choose “Resume”.
- **Expected Outcome:** I can return to the current turn after checking a message. An interruption opens 2.029.
- **Acceptance Criteria:** Only the two players can join. Reconnect restores the agreed state. Block or unmatch closes access immediately.

### TC-R2-2.132 — 2.132 | After the game (Play Together)
- **Actions:** Result and rematch, Chat or plan a date. I can choose “Return to chat”.
- **Expected Outcome:** I can return to our chat, invite my match to a rematch or open the existing date planner.
- **Acceptance Criteria:** A rematch needs a fresh acceptance. Planning never sends an invitation automatically. Save a shared highlight only with consent.

### TC-R2-2.133 — 2.133 | Hockey warm-up (G63 / Neon Air Hockey)
- **Actions:** Your end of the rink, Drag to move, First to five. I can choose “Ready”.
- **Expected Outcome:** Both players see their own goal at the bottom. The serve begins only after both confirm. On completion, continue to 2.134.
- **Acceptance Criteria:** Practice never affects the score. Show an accessible control option and a visible start signal.

### TC-R2-2.134 — 2.134 | Defend your goal (G63 / Neon Air Hockey)
- **Actions:** Live puck and paddles, Score and reactions. I can choose “Play”.
- **Expected Outcome:** I drag the paddle across my end. A puck crossing the goal line scores one point and triggers a new serve. After the round, continue to 2.135.
- **Acceptance Criteria:** Use one agreed score. Neither player can move the other paddle. At five goals, stop play.

### TC-R2-2.135 — 2.135 | Final score (G63 / Neon Air Hockey)
- **Actions:** Goals and winner, Rematch or chat. I can choose “Finish”.
- **Expected Outcome:** We see the same final score. I can react, ask for another match or return to chat.
- **Acceptance Criteria:** Record a win once at five goals. A new round starts at zero only after both accept.

### TC-R2-2.136 — 2.136 | Tower setup (G64 / Co-op Tower Stack)
- **Actions:** Shared tower, Alternating turns, First player. I can choose “Ready”.
- **Expected Outcome:** We see the same starting platform, starting player and shared height of zero. On completion, continue to 2.137.
- **Acceptance Criteria:** Both must be ready. Only the active player can drop a block.

### TC-R2-2.137 — 2.137 | Drop a block (G64 / Co-op Tower Stack)
- **Actions:** Moving block, Landing zone and height. I can choose “Drop”.
- **Expected Outcome:** The overlapping part stays on the tower. The overhang falls away and the turn passes to my partner. After the round, continue to 2.138.
- **Acceptance Criteria:** Count each successful drop once. A complete miss ends the run. A late tap cannot play the next turn.

### TC-R2-2.138 — 2.138 | Tower result (G64 / Co-op Tower Stack)
- **Actions:** Shared height, Personal best together. I can choose “Finish”.
- **Expected Outcome:** The tower falls on a miss. We see our height and can try to beat our previous best.
- **Acceptance Criteria:** Both get the same result. Leaving during a pause does not count as a miss.

### TC-R2-2.139 — 2.139 | Duel setup (G65 / Reaction Duel)
- **Actions:** Best of five, Tap only on GO, Visual and sound cues. I can choose “Ready”.
- **Expected Outcome:** Both devices confirm readiness before the random wait begins. On completion, continue to 2.140.
- **Acceptance Criteria:** Pair the green cue with GO text. Offer sound or vibration. Never reveal the delay in advance.

### TC-R2-2.140 — 2.140 | Wait for GO (G65 / Reaction Duel)
- **Actions:** Wait or GO, Round score. I can choose “Tap”.
- **Expected Outcome:** A valid tap records my reaction time. Tapping early loses the round. After the round, continue to 2.141.
- **Acceptance Criteria:** Compare elapsed time from the cue. Ignore repeat taps. Replay an indistinguishable tie.

### TC-R2-2.141 — 2.141 | Duel result (G65 / Reaction Duel)
- **Actions:** Reaction times, Round wins. I can choose “Finish”.
- **Expected Outcome:** We see the winning times and any false starts. The match finishes at three wins.
- **Acceptance Criteria:** Do not award a point for a void round. Stop when a player wins the match.

### TC-R2-2.142 — 2.142 | Secret prompt (G66 / Speed Draw & Guess)
- **Actions:** Artist and guesser, Private word, 20-second turn. I can choose “Start”.
- **Expected Outcome:** Only the artist sees the prompt. The guesser sees a blank canvas until the round starts. On completion, continue to 2.143.
- **Acceptance Criteria:** Both players must be ready before the timer starts. Never send the answer to the guessing device.

### TC-R2-2.143 — 2.143 | Draw and guess (G66 / Speed Draw & Guess)
- **Actions:** Live strokes and timer, Guess field and replies. I can choose “Submit guess”.
- **Expected Outcome:** The artist draws with a finger. A correct guess ends the turn and earns a point. After the round, continue to 2.144.
- **Acceptance Criteria:** Accept guesses only from the guesser while the turn is open. Count the first correct answer once.

### TC-R2-2.144 — 2.144 | Swap roles (G66 / Speed Draw & Guess)
- **Actions:** Answer and points, Next artist. I can choose “Switch roles”.
- **Expected Outcome:** Reveal the answer after a correct guess or timeout. I can draw next or leave for chat.
- **Acceptance Criteria:** Both players get a turn before comparing scores. Report a drawing without sharing it publicly.

### TC-R2-2.145 — 2.145 | Draw the top (G67 / Pass-the-Canvas)
- **Actions:** Head and shoulders, Two neck marks, Private preview. I can choose “Send half”.
- **Expected Outcome:** I draw the head and shoulders, place the two joining marks and submit my half. On completion, continue to 2.146.
- **Acceptance Criteria:** Keep the image hidden from my partner. Send only the joining marks and turn status until reveal.

### TC-R2-2.146 — 2.146 | Draw the bottom (G67 / Pass-the-Canvas)
- **Actions:** Two joining marks, Body and legs. I can choose “Send half”.
- **Expected Outcome:** I draw a body from the marks without seeing the head. Submitting locks my half. After the round, continue to 2.147.
- **Acceptance Criteria:** Keep the same proportions across screen sizes. Neither player may replace a locked half.

### TC-R2-2.147 — 2.147 | Big reveal (G67 / Pass-the-Canvas)
- **Actions:** Combined picture, Save to chat or discard. I can choose “Reveal”.
- **Expected Outcome:** After both halves arrive, we see the joined drawing and can choose to save it in our chat.
- **Acceptance Criteria:** Save one copy only if both agree. Allow reporting and discard without publishing.

### TC-R2-2.148 — 2.148 | Choose a power (G68 / Four in a Row)
- **Actions:** Remove a piece, Block one column, One use per match. I can choose “Ready”.
- **Expected Outcome:** We each choose one power and see the rules and starting player. On completion, continue to 2.149.
- **Acceptance Criteria:** Offer both players the same choices. A power cannot be bought mid-match.

### TC-R2-2.149 — 2.149 | Play your turn (G68 / Four in a Row)
- **Actions:** Grid and current turn, Drop or use power. I can choose “Drop piece”.
- **Expected Outcome:** I drop into an open column. Alternatively I can remove an opposing piece or block a column for one opposing turn. After the round, continue to 2.150.
- **Acceptance Criteria:** A power consumes the turn. Settle pieces after removal. Reject full or blocked columns without spending a move.

### TC-R2-2.150 — 2.150 | Winning line (G68 / Four in a Row)
- **Actions:** Four in a row or draw, Rematch and chat. I can choose “Finish”.
- **Expected Outcome:** Highlight four connected pieces horizontally, vertically or diagonally. A full board without a line is a draw.
- **Acceptance Criteria:** Check both colours after gravity settles. Simultaneous winning lines count as a draw. End the match before any further move.

### TC-R2-2.151 — 2.151 | Hide your treasures (G69 / Hidden Treasure Grid)
- **Actions:** Private grid, Three coffee cups, Change placement. I can choose “Lock grid”.
- **Expected Outcome:** I place a cup in each of three different cells and confirm. My partner sees only that I am ready. On completion, continue to 2.152.
- **Acceptance Criteria:** Lock both boards before the first guess. Never include hidden positions in the other player's view.

### TC-R2-2.152 — 2.152 | Search the grid (G69 / Hidden Treasure Grid)
- **Actions:** Untried squares, Hits and misses. I can choose “Search”.
- **Expected Outcome:** I select a square and see a hit or miss. My partner takes the next turn, now or later. After the round, continue to 2.153.
- **Acceptance Criteria:** Reject repeated guesses without losing a turn. Reveal only the selected cell. Allow a return through chat.

### TC-R2-2.153 — 2.153 | Treasures found (G69 / Hidden Treasure Grid)
- **Actions:** Cups found, Final result. I can choose “Finish”.
- **Expected Outcome:** Finding the third cup ends the game. We can rematch with fresh hiding places.
- **Acceptance Criteria:** An abandoned game never reveals the remaining cells. Stop turn notifications on exit or block.

### TC-R2-2.154 — 2.154 | Private roll (G70 / Liar's Dice)
- **Actions:** Three dice each, Hidden cup, No wild faces. I can choose “Roll”.
- **Expected Outcome:** We each receive three private dice. Only I can see my roll. On completion, continue to 2.155.
- **Acceptance Criteria:** Use fresh rolls and keep my partner's dice hidden. Rejoining does not reroll.

### TC-R2-2.155 — 2.155 | Raise or challenge (G70 / Liar's Dice)
- **Actions:** Current claim, Count and face. I can choose “Raise”.
- **Expected Outcome:** I claim at least a given number of one face across all six dice, or challenge the last claim. After the round, continue to 2.156.
- **Acceptance Criteria:** Raise the count or raise the face at the same count. No count above six. Only the next player can challenge.

### TC-R2-2.156 — 2.156 | Lift the cups (G70 / Liar's Dice)
- **Actions:** Both rolls, Claim and actual count. I can choose “Reveal”.
- **Expected Outcome:** Reveal both cups after a challenge. If the count meets or exceeds the claim, the bidder wins. Otherwise the challenger wins.
- **Acceptance Criteria:** Show the counted dice and the reason for the result. No money or paid stakes change hands.

### TC-R2-2.157 — 2.157 | Sound check (G71 / Beat Battle)
- **Actions:** Audio preview, Volume check, Best of five. I can choose “Ready”.
- **Expected Outcome:** We test playback before the first round and can choose another game if audio is unavailable. On completion, continue to 2.158.
- **Acceptance Criteria:** Use only cleared clips. Load the same clip on both devices before the countdown.

### TC-R2-2.158 — 2.158 | Name that beat (G71 / Beat Battle)
- **Actions:** Three-second clip, Four possible titles. I can choose “Choose title”.
- **Expected Outcome:** We hear the clip together. Each player locks one choice. The fastest correct answer earns the point. After the round, continue to 2.159.
- **Acceptance Criteria:** Compare time from actual playback. No answer key before both lock or time runs out. Replay a tie or two wrong answers.

### TC-R2-2.159 — 2.159 | Beat results (G71 / Beat Battle)
- **Actions:** Correct title, Round score and chat. I can choose “Finish”.
- **Expected Outcome:** Show the correct title and points after each round. The first player to three points wins.
- **Acceptance Criteria:** Do not replay a settled round or publish the clip in chat.

### TC-R2-2.160 — 2.160 | Choose roles (G72 / Escape the Room)
- **Actions:** Clue finder, Lock operator, Five-minute limit. I can choose “Ready”.
- **Expected Outcome:** We agree on complementary roles. The shared clock starts only when both screens are ready. On completion, continue to 2.161.
- **Acceptance Criteria:** Only the clue finder receives the scene. Only the operator receives the controls.

### TC-R2-2.161 — 2.161 | Solve together (G72 / Escape the Room)
- **Actions:** Private clues or keypad, Shared chat and clock. I can choose “Try code”.
- **Expected Outcome:** I describe the clues in chat or use my partner's clues to enter a code. A wrong code allows another attempt. After the round, continue to 2.162.
- **Acceptance Criteria:** Only the operator submits. Validate the code on the server. Neither device receives the solution early.

### TC-R2-2.162 — 2.162 | Room result (G72 / Escape the Room)
- **Actions:** Escaped or time up, Solution and replay. I can choose “Finish”.
- **Expected Outcome:** A correct code within five minutes unlocks the room for both. Otherwise the timer ends the puzzle.
- **Acceptance Criteria:** Show one shared outcome. Offer a new puzzle or a role swap by agreement. Keep exit available throughout.

### TC-R2-2.081 — 2.081 | Dream Date Builder setup (G22 / Dream Date Builder)
- **Actions:** This screen presents Activity, budget, time choices. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.082 (Dream Date Builder interaction). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.082 — 2.082 | Dream Date Builder interaction (G22 / Dream Date Builder)
- **Actions:** This screen presents Both vote, compare options. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.083 (Dream Date Builder outcome). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.083 — 2.083 | Dream Date Builder outcome (G22 / Dream Date Builder)
- **Actions:** This screen presents Confirm shared date plan. I review the information, enter or select what is needed, then use “Finish”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Finish”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.096 — 2.096 | Treasure Hunt setup (G28 / Treasure Hunt)
- **Actions:** This screen presents Roles, public area, invite. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.097 (Treasure Hunt interaction). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.097 — 2.097 | Treasure Hunt interaction (G28 / Treasure Hunt)
- **Actions:** This screen presents Moderated clues, hint, checkpoint. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.098 (Treasure Hunt outcome). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.098 — 2.098 | Treasure Hunt outcome (G28 / Treasure Hunt)
- **Actions:** This screen presents Mutual final reveal, finish. I review the information, enter or select what is needed, then use “Finish”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Finish”, the app validates required information and permissions before proceeding. Use approved public checkpoints or limited mutually agreed sharing. Never track a person as a game target; allow withdrawal and an accessible alternative.

### TC-R2-2.114 — 2.114 | Second Spark setup (G43 / Second Spark)
- **Actions:** This screen presents Private yes, maybe, no. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.115 (Second Spark interaction). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.115 — 2.115 | Second Spark interaction (G43 / Second Spark)
- **Actions:** This screen presents Wait, withdraw. I review the information, enter or select what is needed, then use “Continue”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.116 (Second Spark outcome). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Continue”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.116 — 2.116 | Second Spark outcome (G43 / Second Spark)
- **Actions:** This screen presents Mutual yes only, plan again. I review the information, enter or select what is needed, then use “Finish”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Finish”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.126 — 2.126 | Loading / pending (Shared recovery states)
- **Actions:** This screen presents Progress, cancel where safe, no duplicate action. I review the information, enter or select what is needed, then use “Wait”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.127 (Error / offline). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Wait”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.127 — 2.127 | Error / offline (Shared recovery states)
- **Actions:** This screen presents Explain failure, retry, retain safe draft. I review the information, enter or select what is needed, then use “Retry”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.128 (Empty / denied). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Retry”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.128 — 2.128 | Empty / denied (Shared recovery states)
- **Actions:** This screen presents Explain missing data or permission, alternative. I review the information, enter or select what is needed, then use “Back”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to 2.129 (Success / exit). Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Back”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

### TC-R2-2.129 — 2.129 | Success / exit (Shared recovery states)
- **Actions:** This screen presents Confirmation, undo where possible, return. I review the information, enter or select what is needed, then use “Done”.
- **Expected Outcome:** MeetNow acknowledges my action and shows the relevant result. Where the action succeeds and the next illustrated step applies, I can move to the relevant hub or originating screen. Otherwise I stay in the current journey or return to its entry point.
- **Acceptance Criteria:** Given I have access to this screen, when I choose “Done”, the app validates required information and permissions before proceeding. Participation is optional; respect consent, allow skipping or exiting, and keep ordinary chat or dating available. Do not expose private answers before agreed reveal.

## 2. Boundary & Recovery Cases (25 Scenarios)

- **TC-R2-BND-001** (`2.003` / Play hub — `BOUNDARY_EXPIRY`): Live invite expires at 120s; async invite expires at 15m → Returns 409 INVITE_EXPIRED and prevents late join
- **TC-R2-BND-002** (`2.004` / Play hub — `BOUNDARY_DISCONNECT`): Participant disconnects in live lobby/active game → Transitions to PAUSED for 30s grace window then ABANDONED on timeout
- **TC-R2-BND-003** (`2.008` / AI controls — `BOUNDARY_PRIVACY`): User revokes AI consent and deletes memory → Purges AI twin memory immediately and blocks /ai/generate with 403
- **TC-R2-BND-004** (`2.010` / AI discovery — `BOUNDARY_RADIUS`): NL discovery requests > 3 km → Clamps or rejects radius > 3 km for new-person discovery
- **TC-R2-BND-005** (`2.018` / AI recovery — `RECOVERY_AI_QUOTA`): User exceeds 20 req/day AI cap or provider fails → Returns 429/503 and renders AI unavailable recovery without blocking chat
- **TC-R2-BND-006** (`2.026` / Quest play — `BOUNDARY_IDEMPOTENCY`): Duplicate checkpoint completion request → Idempotent 200 without double-awarding XP/reward
- **TC-R2-BND-007** (`2.033` / Sandbox billing — `BOUNDARY_SANDBOX`): Attempt non-sandbox/real charge in production → Blocked with 403 SANDBOX_ONLY; zero real charges
- **TC-R2-BND-008** (`2.132` / Play Together — `BOUNDARY_REMATCH`): One player requests rematch; other declines → Returns to chat; new session never starts without mutual accept
- **TC-R2-BND-009** (`2.134` / G63 / Neon Air Hockey — `BOUNDARY_SCORE_AUTH`): Player attempts to move opponent paddle or score at 5 goals → Rejects opponent paddle move; ends match once at 5 goals
- **TC-R2-BND-010** (`2.137` / G64 / Co-op Tower Stack — `RECOVERY_REJOIN`): Disconnect mid-drop in Co-op Tower Stack → Restores last settled block and correct turn owner on rejoin
- **TC-R2-BND-011** (`2.140` / G65 / Reaction Duel — `BOUNDARY_FALSE_START`): Tap before GO cue, repeat tap, or missed signal → Early tap loses round; repeat taps ignored; indistinguishable tie replayed; missed signal voids round (0 pts)
- **TC-R2-BND-012** (`2.142` / G66 / Speed Draw & Guess — `BOUNDARY_SECRET_LEAK`): Inspect guesser socket/REST payload during 20s turn → Secret word is never sent to guesser device; first correct guess counted once
- **TC-R2-BND-013** (`2.146` / G67 / Pass-the-Canvas — `BOUNDARY_PRIVACY_EXPIRE`): Bottom turn expires or one player declines save to chat → Partial image never revealed on expiry; saved to chat only on mutual agreement
- **TC-R2-BND-014** (`2.149` / G68 / Four in a Row — `BOUNDARY_POWER_MOVE`): Use Block Column or Remove Piece power twice or on full column → Rejects 2nd power use; full/blocked column rejected without spending turn
- **TC-R2-BND-015** (`2.150` / G68 / Four in a Row — `BOUNDARY_SIMULTANEOUS_WIN`): Gravity drop creates simultaneous 4-in-a-row for both → Resolves as draw and locks board against further moves
- **TC-R2-BND-016** (`2.152` / G69 / Hidden Treasure Grid — `BOUNDARY_ASYNC_DISCONNECT`): Player closes app mid-game in Hidden Treasure Grid → Remains ACTIVE (no auto-abandon); repeated guess rejected without losing turn
- **TC-R2-BND-017** (`2.153` / G69 / Hidden Treasure Grid — `BOUNDARY_ABANDON_PRIVACY`): Player abandons Hidden Treasure Grid → Remaining hidden coffee cup cells are never revealed
- **TC-R2-BND-018** (`2.155` / G70 / Liar's Dice — `BOUNDARY_PRIVATE_DICE`): Reconnect mid-round or bid >6 dice → Does not reroll dice; opponent dice hidden; bids >6 rejected
- **TC-R2-BND-019** (`2.158` / G71 / Beat Battle — `RECOVERY_AUDIO_DESYNC`): Audio clip fails to load or starts desynced → Voids round without penalty and offers alternate clip; never posts clip to chat
- **TC-R2-BND-020** (`2.161` / G72 / Escape the Room — `BOUNDARY_ROLE_ISOLATION`): Clue finder attempts code submit or timer expires mid-submit → Only Lock operator can submit; server decides timeout vs unlock atomically
- **TC-R2-BND-021** (`2.082` / G22 / Dream Date Builder — `BOUNDARY_PRIVATE_VOTES`): Player votes before partner in Dream Date Builder → Private options stay hidden until both vote
- **TC-R2-BND-022** (`2.097` / G28 / Treasure Hunt — `BOUNDARY_SAFETY_CLUE`): Unsafe or non-public clue submitted → Triggers 2.031 Unsafe clue recovery and blocks unsafe clue
- **TC-R2-BND-023** (`2.116` / G43 / Second Spark — `BOUNDARY_MUTUAL_ONLY`): One selects Yes and other selects Maybe/No → Never reveals non-mutual response
- **TC-R2-BND-024** (`2.127` / Shared recovery states — `RECOVERY_OFFLINE_RETRY`): Duplicate actionId sent after network reconnect → Idempotent handling without double scoring or state corruption
- **TC-R2-BND-025** (`2.128` / Shared recovery states — `BOUNDARY_BLOCK_UNMATCH`): User blocks or unmatches mid-session → Immediately terminates active game/experience and evicts match room
