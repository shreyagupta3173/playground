// Seeing a finger snap: thumb and middle finger press together, then the middle finger
// flicks down into the palm and the two separate, all within a fraction of a second.

const PRESS = 0.34;      // thumb–middle gap (in hand sizes) that counts as pressed together
const APART = 0.5;       // gap that counts as released
const WINDOW_MS = 350;   // the flick has to happen this soon after being pressed
const COOLDOWN_MS = 1500;

export class SnapDetector {
  constructor() {
    this.hands = [];
    this.lastSnap = -1e9;
  }

  /** True while some hand is in the ready-to-snap pose. */
  primed(now) { return this.hands.some((h) => h.ready && now - h.ready.t < 150); }

  /** landmarks: array of 21-point hands, aspect = video width / height. Returns true on a snap. */
  update(landmarks, aspect, now) {
    const dist = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
    const next = [];
    let snapped = false;
    for (const lm of landmarks) {
      const wrist = lm[0];
      // the same hand as last frame is the closest one
      let hand = null, best = 0.25;
      for (const h of this.hands) {
        const d = dist(h.wrist, wrist);
        if (d < best && !next.includes(h)) { best = d; hand = h; }
      }
      hand ||= { ready: null };
      hand.wrist = wrist;
      next.push(hand);

      const size = dist(wrist, lm[9]) || 1e-6;
      const gap = dist(lm[4], lm[12]) / size;
      const reach = dist(wrist, lm[12]) / size;     // how far the middle fingertip is from the wrist
      const toThumbBase = dist(lm[12], lm[2]) / size;

      if (gap < PRESS && reach > 1.0) {
        hand.ready = { t: now, reach };
      } else if (hand.ready) {
        if (now - hand.ready.t > WINDOW_MS) hand.ready = null;
        else if (gap > APART && (hand.ready.reach - reach > 0.2 || toThumbBase < 0.55)) {
          hand.ready = null;
          if (now - this.lastSnap > COOLDOWN_MS) { this.lastSnap = now; snapped = true; }
        }
      }
    }
    this.hands = next;
    return snapped;
  }
}
