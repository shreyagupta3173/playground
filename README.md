# Mirror Lab

A small multi-feature site of camera experiments. Plain HTML/JS, no build step.
Feature #1 is **Fog Mirror**.

## Run it

The camera only works on `https://` or `http://localhost`, so serve the folder instead of double-clicking the file:

```bash
cd fog-mirror
python3 -m http.server 8000      # or: npx serve .
```

Open http://localhost:8000, click **Fog Mirror**, then **Start camera** and allow access.
An internet connection is needed the first time (MediaPipe loads from cdn.jsdelivr.net and storage.googleapis.com).
Chrome or Edge work best. Everything runs on your device; no video is uploaded.

## Fog Mirror controls

| Do this | What happens |
| --- | --- |
| 😮 Open your mouth | Fog appears in front of your mouth and spreads the longer you keep it open |
| 🤏 Pinch thumb and index finger together | Writes in the fog like a pen, from the point where the tips meet (wet-edged strokes with water drips) |
| 👌 Separate them | Pen lifts, writing stops |
| ✊ Make a fist and move it | Wipes the fog away wherever the fist goes |
| ✋ Open hand | A small dot shows where the pen will start |

The ⚙︎ panel lets you switch the fist to **Re-fog** (erases only the writing and keeps the window foggy), change pen size and mouth sensitivity, and turn on slow evaporation.

Keyboard: `F` fog everything, `C` clear, `D` debug overlay (landmarks, mouth ratio, finger ratios, pinch gap, fps), `H` hide UI.
No camera? Hold `Space` to breathe at the cursor, drag to write, `Shift`+drag to wipe.
URL options: `?debug` starts with the debug overlay, `?cpu` forces CPU inference if the GPU path misbehaves.

## Structure

```
index.html                      landing page, lists features from assets/js/features.js
assets/css/base.css             shared styles
assets/js/features.js           feature registry (add new features here)
features/fog-mirror/
  index.html, fog-mirror.css    page + UI
  main.js                       camera, render loop, gestures → fog actions, UI
  tracker.js                    MediaPipe face + hand landmarkers, mouth + gesture classification
  fog.js                        fog mask, breath / write / wipe painting, frosted + wet-edge render
```

To add a feature: create `features/<name>/index.html` (link back to `../../`) and add an entry to `assets/js/features.js`.

## How it works

- Mouth: inner-lip gap (landmarks 13/14) divided by inner-lip width (78/308). Above the threshold = open, with hysteresis so talking doesn't flicker.
- Hands: each finger is extended if wrist→tip is clearly longer than wrist→middle joint. All curled = fist. Thumb tip close to index tip (relative to hand size), with the index tip not folded into the palm = pinch. A gesture must hold for 2–3 frames before it counts, except releasing a pinch, which is instant.
- Fog: a 3/4-resolution alpha mask. The fog layer is a blurred, milky copy of the camera, dotted with droplets, drawn only where the mask is set.
- Water: a second "wet" mask records strokes and drips; its edges are drawn as a bright lip, an inner shadow and a glint.
