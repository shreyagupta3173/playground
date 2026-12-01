# ✦ Playground

A little space to play, create, and try whimsical webcam experiences.

## **[Open the Playground →](https://shreyagupta3173.github.io/playground/)**

Five camera experiences that run in your browser. Your camera feed never leaves your device.

| Experience | What you do |
| --- | --- |
| 🌫️ [Fog Mirror](#-fog-mirror) | Fog up the screen with your breath and write on it |
| 🎻 [Musical Strings](#-musical-strings) | Stretch neon strings between your hands and play them |
| ⏳ [Sand Shower](#-sand-shower) | Pour sand over your head, then snap to vanish |
| 🍋 [Lemonade Lab](#-lemonade-lab) | A game: squeeze lemons into a glass and dodge the bombs |
| 🎨 [Face Painting](#-face-painting) | Paint your face with your mouse; the paint moves with you |

## Getting started

1. Open the link above on a laptop or desktop, ideally in Chrome or Edge.
2. Pick an experience and press **Start camera**.
3. Allow camera access when your browser asks.

The first visit takes a few seconds while the tracking models download, so you need an internet connection.
Good, even light helps the tracking a lot.

On every experience page, **home** goes back to the main page, **music** plays soft background notes, and
`H` hides the text on screen. The main page has light and dark modes.

No camera? Press `Esc` on any experience to try it with the mouse.

---

## 🌫 Fog Mirror

| Do this | What happens |
| --- | --- |
| 😮 Open your mouth | Fog spreads from your mouth; the longer it stays open, the bigger the cloud |
| 🤏 Pinch your thumb and index finger | Writes in the fog like a pen, with a watery edge |
| 👌 Separate them | The pen lifts |
| ✊ Make a fist and move it | Wipes the fog away |

**Buttons:** fog all (`F`), clear (`C`), settings, debug (`D`).

**Settings:** what the fist does (wipe everything, or erase only the writing), pen size, edge reach
(helps the pen reach the left and right sides), mouth sensitivity, water drips and slow evaporation.

**Mouse:** hold `Space` to breathe at the cursor, drag to write, `Shift`+drag to wipe.

## 🎻 Musical Strings

| Do this | What happens |
| --- | --- |
| 🤏🤏 Pinch with both hands | A neon string stretches between them |
| Let go | The string stays where it is. Open both hands before making the next one |
| ☝️ Touch or swipe it with an index finger | It vibrates and plays; faster swipes are louder |

Shorter strings sound higher. The top third of the screen is an octave up, the bottom third an octave down,
and left or right changes which side you hear it from. All notes belong to one five-note scale, so any
combination sounds good. You can have up to 24 strings.

**Buttons:** undo (`Z`), clear (`C`), settings (volume), debug (`D`).

**Mouse:** drag to draw a string, then sweep across it to play.

## ⏳ Sand Shower

| Do this | What happens |
| --- | --- |
| ✋ Raise your hand | White sand pours over your head; the higher your hand, the heavier the shower |
| Lower your hand to the bottom | The sand stops |
| 🫰 Snap your fingers | You crumble into dust and vanish |
| Snap again | You come back |

Move your hand out of view while it is raised and the sand keeps pouring.

**For the cleanest vanishing act:** keep the camera still, press **capture room** (`B`) and step out of the
picture during the countdown.

**If a snap is missed:** face your hand to the camera and press your thumb and middle finger together until
the label says *ready… snap!*, then snap. The **snap** button (`S`) always works.

**Buttons:** snap (`S`), capture room (`B`), clear (`C`). `↑` / `↓` change the sand too.

**Mouse:** drag up and down for sand.

## 🍋 Lemonade Lab

Fill the glass with lemon juice to win. Squeeze anything that isn't a lemon and you lose.

| Do this | What happens |
| --- | --- |
| 🤏 Pinch a floating lemon | Juice pours out. The lemon follows your hand |
| ✊ Grab the glass with your other hand | Move it under the lemon to catch the juice |
| 🤏 Pinch a bomb 💣 or a watermelon 🍉 | Boom or splat: game over |

- A lemon runs dry in under two seconds. About eight lemons fill the glass if you catch every drop.
- Everything floats faster as you squeeze more.
- Open hands and fists never set off a bomb or melon, and you have a split second to let go.
- Your best time is saved in your browser.

**Buttons:** new game (`R`). After a round, pinch, click or press `R` to play again.

**Mouse:** hold on a lemon to squeeze it, and drag the glass.

## 🎨 Face Painting

| Do this | What happens |
| --- | --- |
| Click a colour (or **+** to mix one) | Loads your brush |
| Hold the mouse button on your face | Paints. The circle shows the brush size |
| Move your head | The paint stays on your skin |
| Pinch or scroll over the picture | Zooms up to 4× towards the mouse, for fine details |
| Right-drag, or arrow keys | Moves around while zoomed |

**Tools:** paint (`B`), glitter (`G`), eraser (`E`), and a size slider.

**Buttons:** zoom `−` / `+` (`-` / `+`, with `0` to reset), undo (`Z`), wash off (`C`).

A hand or hair in front of your face may show paint on top of it. Your painting is lost when you leave the page.

---

## Run it on your computer

Plain HTML, CSS and JavaScript, with nothing to install or build. The camera only works on `https://` or
`localhost`, so serve the folder instead of double-clicking a file:

```bash
git clone https://github.com/shreyagupta3173/playground.git
cd playground
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## How it's organised

Each round of changes was saved as new, numbered files, so any earlier version can be opened again.
`index.html` is the live home page, a copy of the latest one, **`index-22.html`**. `index-1.html` is the very first.

The final version reuses some files with lower numbers, so **a low number doesn't mean a file is unused**.

```
index.html, index-N.html       home page (live copy, and one per version)
assets/css/                    ui-13.css (home), cam-20.css (experience pages)
assets/js/                     features-22.js (list of experiences), home-22.js, ui-22.js (top bar, music)
assets/img/                    card artwork
features/fog-mirror/           main-12.js, fog.js, tracker-3.js (hand and mouth recognition)
features/musical-strings/      main-20.js, hands-4.js, harp-12.js, sound-2.js (string synth)
features/sand-shower/          main-20.js, sand-12.js, dissolve-6.js, hand-level-11.js, snap-6.js
features/lemonade-lab/         main-19.js, lab-19.js (game rules), draw-14.js, draw-15.js, sounds-15.js
features/face-painting/        main-21.js, paint-21.js, render-16.js, zoom-21.js, mesh-16.js
```

Each experience's page is `features/<name>/index-22.html`. Older notes are in `README-1.md` to `README-4.md`.

## Built with

- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/guide) for hand, face and person
  tracking, loaded from a CDN and run entirely on your device
- Canvas, WebGL and Web Audio
- The face mesh in `mesh-16.js` is generated from MediaPipe's canonical face model
  (Copyright The MediaPipe Authors, [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)),
  with the eye and mouth openings removed
- The [Outfit](https://fonts.google.com/specimen/Outfit) font
