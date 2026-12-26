# Release 2 — Game Rules and Edge Cases (10 Games + 3 Experiences)

All rules below match the revised `MeetNow_R2_User_Stories.pdf` and `MeetNow_R2_Master_Screen_Flowbook.pdf` specifications and approved Product Decisions (`PD-R2-001`..`PD-R2-007`).

---

## 1. The 10 Multiplayer Games (`2.133–2.162`)

| Code | Game (Screen IDs) | Mode | Rules, Timers & Winning Condition | Edge Cases, Anti-Cheat & Recovery |
|---|---|---|---|---|
| `G63` | **Neon Air Hockey** (`2.133–2.135`) | Real-time | Warm-up practice (`2.133`, never affects score). **First to 5 goals** wins (`2.134–2.135`). 1 point per goal, triggers new serve. | Neither player can move the opponent's paddle; server validates puck/paddle bounds; pause on disconnect (30s grace) and restore last confirmed score; rematch resets to 0 only after both accept. |
| `G64` | **Co-op Tower Stack** (`2.136–2.138`) | Real-time co-op | Alternating turns; moving block dropped onto tower. Overlapping part stays; overhang falls away (`2.137`). **Tower falls on a miss**; shared height + personal best recorded (`2.138`). | Rejoin same tower on disconnect; restore last settled block and correct turn owner before continuing. |
| `G65` | **Reaction Duel** (`2.139–2.141`) | Real-time reflex | **Best of 5 (first to 3 wins)** (`2.141`). Green cue + `GO` text + sound/vibration (`2.139`). Tapping before `GO` loses the round (`2.140`). | Never reveal delay in advance; ignore repeat taps; replay indistinguishable tie; void round (0 points) if device misses signal or timing cannot be compared fairly. |
| `G66` | **Speed Draw & Guess** (`2.142–2.144`) | Live turn-based | **20-second turn** (`2.142`). Artist draws secret word; guesser sees blank canvas until round starts. First correct guess ends turn & earns 1 point (`2.143`). | Both players must be ready before timer starts; **never send secret word to guesser device**; both players get a turn before comparing scores; report drawing without publishing. |
| `G67` | **Pass-the-Canvas** (`2.145–2.147`) | Async / live creative | Top player draws head & shoulders + places **2 joining neck marks** (`2.145`). Bottom player draws body & legs from the 2 marks without seeing the head (`2.146`). Big Reveal joins both halves (`2.147`). | Keep top image hidden until reveal (send only joining marks & turn status); preserve proportions across screen sizes; locked halves cannot be replaced; save 1 copy to chat only if **both agree**; expired turn returns to chat without revealing partial image. |
| `G68` | **Four in a Row** (`2.148–2.150`) | Turn-based strategy | Pre-match power choice (`Remove a piece` or `Block one column` for 1 opposing turn, **1 use per match**, `2.148`). 7×6 grid; horizontal, vertical, or diagonal 4-in-a-row wins (`2.150`). | Powers cannot be bought mid-match; using a power consumes the turn; gravity settles pieces after removal; reject full/blocked columns without spending a move; simultaneous winning lines or full board = draw. |
| `G69` | **Hidden Treasure Grid** (`2.151–2.153`) | Async / live deduction | Each player hides **3 coffee cups** in 3 distinct cells on a private grid (`2.151`). Lock both boards before first guess. Alternating guesses (`2.152`, playable now or later via chat). **First to find all 3 cups wins** (`2.153`). | Never expose hidden cup positions in opponent payload; reject repeated guesses without losing a turn; **no auto-abandonment on disconnect** (async); abandoned game never reveals remaining cells. |
| `G70` | **Liar's Dice** (`2.154–2.156`) | Turn-based bluff | **3 dice each** (6 total), **no wild faces** (`2.154`). Raise count (max 6) or raise face at same count; only next player can challenge (`2.155`). Challenge lifts both cups (`2.156`): if `actual >= claim`, bidder wins; else challenger wins. | Private dice sent **only** to `user:<id>`; rejoining does **not** reroll dice; reject stale/invalid claims; no money or paid stakes. |
| `G71` | **Beat Battle** (`2.157–2.159`) | Real-time audio | Sound/volume check first (`2.157`). **Best of 5 (first to 3 points wins)** (`2.159`). **3-second cleared royalty-free clip** (`PD-R2-006`) + **4 possible titles** (`2.158`). Fastest correct answer from actual playback earns 1 point. | Load same clip on both devices before countdown; no answer key before both lock or timeout; replay on tie or two wrong answers; void round if playback fails/desyncs; **never publish clip in chat**. |
| `G72` | **Escape the Room** (`2.160–2.162`) | Real-time co-op | Asymmetric roles: **Clue finder** (scene only) & **Lock operator** (keypad/controls only) (`2.160`). **5-minute shared timer** (`2.160–2.162`). Wrong code allows retry; correct code within 5m unlocks room for both (`2.162`). | Clock starts only when both screens are ready; only Lock operator submits; server validates code (solution never sent early); reconnect restores same roles & remaining clock. |

---

## 2. The 3 Shared Dating Experiences (`2.081–2.083`, `2.096–2.098`, `2.114–2.116`)

1. **`G22` Dream Date Builder (`2.081–2.083`, Flowbook p.24):**
   - Setup (`2.081`): Activity, budget, time choices.
   - Interaction (`2.082`): Both vote & compare options without exposing private answers prematurely.
   - Outcome (`2.083`): Confirm shared date plan (can hand off to R1 `plan-date` without forcing an invitation).
2. **`G28` Treasure Hunt (`2.096–2.098`, Flowbook p.25):**
   - Setup (`2.096`): Roles, public area, invite within 3 km; never track a person as a game target.
   - Interaction (`2.097`): Moderated clues, hint, checkpoint; unsafe clue recovery (`2.031`).
   - Outcome (`2.098`): Mutual final reveal and finish; withdrawal and accessible alternative always available.
3. **`G43` Second Spark (`2.114–2.116`, Flowbook p.26):**
   - Setup (`2.114`): Private `Yes`, `Maybe`, `No` selection.
   - Interaction (`2.115`): Wait or withdraw privately.
   - Outcome (`2.116`): **Mutual `Yes` only** reveals match & offers `Plan again`; non-mutual `Maybe`/`No` is never exposed.
