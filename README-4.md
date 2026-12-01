# Mirror Lab (version 4)

Camera experiments in plain HTML/JS, no build step: **Fog Mirror** and **Musical Strings**.

## Run it

```bash
cd fog-mirror
python3 -m http.server 8000      # or: npx serve .
```

Open **http://localhost:8000/index-4.html** (plain `http://localhost:8000` still shows version 1).
An internet connection is needed the first time (MediaPipe loads from cdn.jsdelivr.net and storage.googleapis.com).
Chrome or Edge work best. Everything runs on your device.

## Versions

Existing files are never edited; each round of changes adds new files with the next number.

| Version | Home page | What it has |
| --- | --- | --- |
| 1 | `index.html` | Fog Mirror (pinch to write, watery effect). Details in `README.md` |
| 2 | `index-2.html` | Version 1 plus Musical Strings |
| 3 | `index-3.html` | Version 2 with steadier Fog Mirror pen tracking, especially near the left and right edges |
| 4 | `index-4.html` | Version 3 without fist-to-remove in Musical Strings |

Version 2 added: `index-2.html`, `README-2.md`, `assets/js/features-2.js`, `features/fog-mirror/index-2.html`
(same Fog Mirror, back button goes to the new home page) and everything in `features/musical-strings/`.
It still uses these version 1 files, so keep them: `assets/css/base.css`, `features/fog-mirror/`
(`main.js`, `fog.js`, `tracker.js`, `fog-mirror.css`).

## What changed in version 3

New: `index-3.html`, `README-3.md`, `assets/js/features-3.js`, `features/fog-mirror/` (`index-3.html`, `main-3.js`,
`tracker-3.js`) and `features/musical-strings/index-3.html` (only the back button differs).

- Hands are followed by position, not by MediaPipe's left/right label.
- A short tracking dropout or a flickering pinch no longer ends the stroke.
- Lower hand-confidence thresholds, and the pinch check also uses 3D landmarks.
- **Edge reach** (⚙︎ panel): the pen is stretched sideways near the edges. Set it to 0 to turn this off.

## What changed in version 4

Musical Strings no longer removes strings with a fist (or Shift+click). Use **Undo** or **Clear all**.
New: `index-4.html`, `README-4.md`, `assets/js/features-4.js`, `features/fog-mirror/index-4.html` (only the back
button differs) and `features/musical-strings/` (`index-4.html`, `main-4.js`, `hands-4.js`).

## Musical Strings controls

| Do this | What happens |
| --- | --- |
| 🤏🤏 Pinch with both hands | A neon string stretches between them; move your hands to set its length and position |
| Let go with either hand | The string stays there. Open both hands before making the next one |
| ☝️ Touch or swipe a string with an index finger | It vibrates and plays its note; faster swipes are louder |
| **Undo** / **Clear all** buttons | Remove the last string / every string |

Sound: shorter strings are higher. The top third of the screen is an octave up and the bottom third an octave down;
higher strings sound brighter; left/right sets the stereo side. Notes use a C pentatonic scale so any mix sounds good.

Keyboard: `Z` undo, `C` clear, `D` debug, `H` hide UI. Up to 24 strings (the oldest drops off).
No camera? Press `Esc`, drag to draw a string and sweep the mouse across it.

## Musical Strings files

```
features/musical-strings/
  index-4.html   page + UI
  main-4.js      camera, hand tracking, render loop
  hands-4.js     gestures → stretch / fix / play
  harp-2.js      string pitch, touch detection, neon drawing
  sound-2.js     plucked-string synth (Web Audio)
```
