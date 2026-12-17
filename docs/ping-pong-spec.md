# Ping-Pong spec

## Goal
Add a Wii-style motion-controlled ping-pong game to Phone Party. Players swing their iPhone like a paddle; the TV/laptop shows a 3D table.

## Who it is for
Phone Party players at a party. 1 player vs AI, or 2 players vs each other on one screen.

## Where it lives
- Inside the existing Phone Party site, not a separate app.
- Home menu gets a second game next to **Olympics**: **Ping-Pong**. After scanning the QR, players choose Olympics or Ping-Pong.
- Reuses the existing lobby, QR join, player slots, Socket.io server and `/play` phone page.
- Back/menu flow works the same as the Olympics events (leave a match, return to the game menu).

## Main parts

### 1. Host screen (TV / laptop)
- Bright, high-contrast 3D table (Three.js, already a dependency).
- **1P:** behind-the-player camera, AI opponent on the far side.
- **2P:** split screen, each player gets a behind-their-paddle view (left and right halves).
- Scoreboard.
- **Auto-footwork:** each paddle tracks the ball's horizontal position along its baseline. Players only swing and set wrist angle.
- Each paddle mirrors its phone's live tilt, so players see forehand / backhand / slice angle before swinging.
- Pre-match menu: match length (**6 or 11**), mode (1P vs AI / 2P), AI difficulty (**Easy / Medium / Hard**) for 1P.

### 2. Physics and spin (Magnus effect)
- `SPIN_MULTIPLIER` constant at the top of the physics file for tuning.
- **Topspin** (`spinX > 0`): pulls the ball down faster, so hard smashes land on the table. Speeds up after the bounce.
- **Backspin / slice** (`spinX < 0`): adds lift, so the ball floats slower. Slows down after the bounce.
- **Side curve** (`spinY`): constant sideways acceleration in flight, so the ball curves left or right.
- **Assisted trajectory:** clamp the launch angle so reasonable swings clear the net and head for the opponent's half. Spin handles placement.
- Keep the physics in a pure logic file with tests, as the Olympics events do (`*-logic.js` + `test/*-logic.test.mjs`).

### 3. Rules
- One game to 6 or 11 (chosen in menu), win by 2. Serve swaps every 2 points (standard table tennis).
- **Serve:** flick the phone upward to toss the ball, then swing to hit it.

### 4. Visual and audio feedback (host)
- Color-coded ball trail: orange/red = topspin, blue = backspin, purple/green = heavy side curve.
- Hit sound made with Web Audio (no sound files). Higher pitch for fast topspin, softer for backspin slices. This is the first sound in Phone Party.

### 5. Phone controller (`/play`)
- **Motion only.** No tap-to-swing fallback.
- "Calibrate & Enable Motion" button calls iOS `DeviceMotionEvent.requestPermission()` and `DeviceOrientationEvent.requestPermission()`.
- Large **Recenter** button in the middle of the screen. It zeroes gyroscope drift at any time.
- **Grip:** held like a paddle handle. Portrait, screen facing sideways, top of the phone pointing up/forward like the blade.
- Reads accelerometer (`DeviceMotionEvent`) and orientation (`DeviceOrientationEvent`) relative to the recentered angle.
- Swing detection with a 300 ms cooldown between swings.
- On swing, emits Socket.io `swing` with:
  - `power`: peak acceleration
  - `spinX`: topspin/backspin from pitch (`beta`)
  - `spinY`: side spin from roll (`gamma`)
- Streams tilt to the host so the paddle can mirror it.
- Detects the upward flick for the serve toss.
- Screen shows: tilt indicator, Recenter button, score, and serve cue (whose serve / "flick to toss").
- No hit feedback on the phone.

## Limits
- **iPhone only** (iOS Safari). Android is not a target.
- Motion sensors need HTTPS. Use the existing hosted deployment (`PUBLIC_URL` / Render), which is already HTTPS. No cloudflared tunnel and no local cert.
- No new npm dependencies expected: Socket.io, Three.js and qrcode are already installed. Express from the original prompt is not needed, because Phone Party uses Node `http`.

## Out of scope
- Phone vibration on hit (iPhone Safari does not support `navigator.vibrate`; user chose no phone feedback).
- Tap / button fallback controls.
- Android support.
- Separate app, `/controller` route, Express, cloudflared setup from the original prompt.
- Online play between different screens.

## Done when
Everything below works on a real iPhone over the hosted site:
- Ping-Pong is on the home menu beside Olympics, and the back/menu flow works.
- 1P vs AI at Easy, Medium and Hard.
- 2P split screen with two phones.
- Match to 6 or 11, win by 2, serve swaps every 2. Flick-to-toss serve works.
- Topspin, backspin and side curve behave as described. `SPIN_MULTIPLIER` tunes them.
- Paddle mirrors phone tilt. Recenter fixes drift.
- Colored trail and pitch-shifted synthesized hit sound.
- Phone shows tilt, Recenter, score and serve cue.
- Physics logic has passing tests (`npm test`).

## Decisions and why
| Decision | Why |
|---|---|
| Inside Phone Party, not a new app | Reuse lobby, QR, rooms, phone page. Same site, players pick the game. |
| AI + 2-player | User wants both. |
| Split screen for 2P | Each player gets an immersive behind-paddle view. |
| Match to 6 or 11, picked in menu | Short party games or full games. |
| Flick-to-toss serve | More Wii-like. |
| Motion only | Pure swing feel. |
| iPhone only | User's target. |
| Hosted HTTPS | Already deployed online. Sensors need HTTPS. |
| Paddle-handle grip | User's choice. |
| Easy/Medium/Hard AI | User's choice. |
| Web Audio synthesized sound | No files, easy pitch shift. |
| No phone hit feedback | iPhone cannot vibrate from the web. |
| "Done" = everything in prompt | User wants the full feature set before calling it done. |

## Open questions (decide while building)
- Swing threshold, peak-accel window and the flick-to-toss threshold: tune on a real iPhone.
- How the paddle-handle grip maps `beta`/`gamma` to paddle angle and spin direction: confirm by testing.
- AI behavior per difficulty (reaction delay, error rate, spin use).
- Whether the hosted site's latency is fine for swing timing. If not, revisit LAN HTTPS.
- What happens if a phone disconnects mid-match: pause like the Olympics events?

## Next steps
1. **First sitting:** add the motion-permission button and a live tilt + swing readout on `/play`. Send `swing` and tilt over Socket.io and log them on the host. Test on the hosted site with your iPhone. This proves the sensors work before any 3D.
2. Add Ping-Pong to the home menu beside Olympics, with the back/menu flow.
3. Write `pingpong-logic.js` (ball flight, Magnus spin, bounce, net, assisted launch, scoring) with tests.
4. Build the 1P 3D table, camera, auto-footwork paddle and tilt mirroring.
5. Add the AI at three difficulties, plus flick-to-toss serve and rules.
6. Add the trail colors and Web Audio hit sound.
7. Add the phone UI (score, serve cue) and 2P split screen.
8. Tune on a real iPhone.
