// How much sand to pour, set by how high your hand is: low = none, high = a full shower.

const BOTTOM = 0.85;      // hand at or below this height (fraction of the picture, from the top) = 0%
const TOP = 0.2;          // hand at or above this height = 100%
const DROPPED = 0.25;     // if the hand disappears while this low, you put it down: stop the sand

const clamp = (v) => Math.min(1, Math.max(0, v));

export const levelAt = (y) => clamp((BOTTOM - y) / (BOTTOM - TOP));

export class HandLevel {
  constructor() {
    this.target = 0;   // what the hand is asking for
    this.value = 0;    // what is pouring now (follows the target smoothly)
    this._seen = false;
  }

  /**
   * heights: one number per visible hand, 0 = top of the picture, 1 = bottom. The highest hand wins.
   * hold: true while you're snapping, so that doesn't change the sand.
   * A hand that leaves the picture while raised keeps its level, leaving you free to do other things.
   */
  update(heights, hold = false) {
    if (hold) return;
    if (heights.length) {
      this.target = levelAt(Math.min(...heights));
    } else if (this._seen && this.target < DROPPED) {
      this.target = 0;
    }
    this._seen = heights.length > 0;
  }

  set(v) { this.target = clamp(v); }

  /** Advance time and return the amount to pour, 0..1. */
  step(dt) {
    this.value += (this.target - this.value) * (1 - Math.exp(-dt * 8));
    if (this.target === 0 && this.value < 0.005) this.value = 0;
    return this.value;
  }
}
