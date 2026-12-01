// Turns hand detections into strings: both hands pinch to stretch one, let go to fix it,
// touch it with an index finger to play it, make a fist on it to remove it.

const START_FRAMES = 2;    // pinch must hold this long to count
const RELEASE_FRAMES = 2;  // and be gone this long to count as let go
const FIST_FRAMES = 5;
const LOST_MS = 300;       // a hand can drop out of tracking this long without being forgotten
const SETTLE_MS = 100;     // fingers drift as they open, so fix the string where it was just before
const MIN_PX = 40;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class HandPlayer {
  /** onPluck(string, strength) is called for every sound the hands should make. */
  constructor(harp, onPluck) {
    this.harp = harp;
    this.onPluck = onPluck;
    this.hands = [];
    this.draft = null; // the string currently stretched between two pinches
  }

  /**
   * detections: [{ gesture: 'pinch'|'fist'|'open', pinch, tip, palm, size, screen }] in screen px.
   * `classify(index, wasPinching)` lets pinch detection use each hand's previous state.
   */
  update(detections, classify, W, H, now) {
    const matched = this._match(detections, W);
    matched.forEach(([hand, det, i]) => {
      const raw = classify(i, hand.pinching || hand.pinchCount > 0);
      this._step(hand, det, raw, W, H, now);
    });
    this.hands = this.hands.filter((h) => now - h.seen <= LOST_MS);
    this._updateDraft(W, H, now);
  }

  /** Follow each hand from frame to frame by position (left/right labels can flip). */
  _match(detections, W) {
    const pairs = [];
    detections.forEach((d, i) => this.hands.forEach((h) => pairs.push({ d, i, h, gap: dist(d.palm, h.palm) })));
    pairs.sort((a, b) => a.gap - b.gap);
    const usedH = new Set(), out = new Map();
    for (const { d, i, h, gap } of pairs) {
      if (gap > W * 0.3 || usedH.has(h) || out.has(i)) continue;
      usedH.add(h); out.set(i, [h, d, i]);
    }
    detections.forEach((d, i) => {
      if (out.has(i)) return;
      const h = { palm: d.palm, pinching: false, pinchCount: 0, openCount: 0, fistCount: 0, used: false,
        history: [], tip: null, finger: { blocked: new Set() }, seen: 0, present: false };
      this.hands.push(h);
      out.set(i, [h, d, i]);
    });
    for (const h of this.hands) h.present = false;
    return [...out.values()];
  }

  _step(h, d, raw, W, H, now) {
    const lastTip = h.present === false && now - h.seen > LOST_MS / 2 ? null : h.tip;
    Object.assign(h, { palm: d.palm, size: d.size, screen: d.screen, pinch: d.pinch, tip: d.tip, seen: now, present: true, raw });

    if (raw === 'pinch') {
      h.openCount = 0;
      if (!h.pinching && ++h.pinchCount >= START_FRAMES) h.pinching = true;
      if (h.pinching) {
        h.history.push({ t: now, p: d.pinch });
        while (h.history.length && now - h.history[0].t > 400) h.history.shift();
      }
    } else {
      h.pinchCount = 0;
      if (h.pinching && ++h.openCount >= RELEASE_FRAMES) {
        this._release(h, W, H, now);
        h.pinching = false; h.used = false; h.history = [];
      }
    }

    h.fistCount = raw === 'fist' ? h.fistCount + 1 : 0;
    if (h.fistCount >= FIST_FRAMES) this.harp.eraseAt(d.palm, Math.max(35, d.size * 0.6), W, H);

    // only a free index finger plays: not while pinching or making a fist
    if (raw === 'open' && !h.pinching) {
      for (const hit of this.harp.touch(h.finger, lastTip, d.tip, W, H, now)) this.onPluck(hit.string, hit.strength);
    }
  }

  _updateDraft(W, H, now) {
    if (this.draft) {
      const [p, q] = this.draft.hands;
      // a hand that vanished for good fixes the string where it was
      const lost = [p, q].find((h) => !this.hands.includes(h));
      if (lost) this._release(lost, W, H, now);
      else { this.draft.a = p.pinch; this.draft.b = q.pinch; }
      return;
    }
    const ready = this.hands.filter((h) => h.pinching && !h.used && h.present);
    if (ready.length >= 2) {
      const [p, q] = ready;
      this.draft = { hands: [p, q], a: p.pinch, b: q.pinch };
    }
  }

  /** One end let go: fix the string in place. */
  _release(h, W, H, now) {
    const draft = this.draft;
    if (!draft || !draft.hands.includes(h)) return;
    this.draft = null;
    const last = h.history.at(-1)?.t ?? now;
    const at = (hand) => {
      const old = [...hand.history].reverse().find((s) => s.t <= last - SETTLE_MS) || hand.history[0];
      return old ? old.p : hand.pinch;
    };
    const [p, q] = draft.hands;
    const a = at(p), b = at(q);
    // both hands must open before they can stretch the next string
    p.used = q.used = true;
    if (dist(a, b) < MIN_PX) return;
    const s = this.harp.add({ x: a.x / W, y: a.y / H }, { x: b.x / W, y: b.y / H });
    // the fingers that placed it are still on it; they must move away before they can play it
    for (const hand of draft.hands) this.harp.block(hand.finger, s.id);
    this.harp.pluck(s, 0.6, 0.5, now);
    this.onPluck(s, 0.6);
  }
}
