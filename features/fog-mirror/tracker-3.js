// MediaPipe wrapper + gesture/mouth classification.
import {
  FilesetResolver,
  FaceLandmarker,
  HandLandmarker,
} from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

async function createTask(Cls, fileset, options, preferCpu) {
  const delegates = preferCpu ? ['CPU'] : ['GPU', 'CPU'];
  let lastErr;
  for (const delegate of delegates) {
    try {
      const task = await Cls.createFromOptions(fileset, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate },
      });
      return { task, delegate };
    } catch (err) {
      lastErr = err;
      console.warn(`[fog-mirror] ${Cls.name} ${delegate} delegate failed`, err);
    }
  }
  throw lastErr;
}

export async function createTrackers({ preferCpu = false } = {}) {
  const fileset = await FilesetResolver.forVisionTasks(WASM_ROOT);
  const [face, hand] = await Promise.all([
    createTask(FaceLandmarker, fileset, {
      baseOptions: { modelAssetPath: FACE_MODEL },
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    }, preferCpu),
    createTask(HandLandmarker, fileset, {
      baseOptions: { modelAssetPath: HAND_MODEL },
      runningMode: 'VIDEO',
      numHands: 2,
      // lower than the default, so a hand partly out of frame is not dropped so easily
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.3,
      minTrackingConfidence: 0.3,
    }, preferCpu),
  ]);
  return {
    face: face.task,
    hand: hand.task,
    delegate: `${face.delegate}/${hand.delegate}`,
    detect(video, ts) {
      return {
        face: face.task.detectForVideo(video, ts),
        hand: hand.task.detectForVideo(video, ts),
      };
    },
  };
}

// ---- Geometry helpers (landmarks are normalized; aspect = videoWidth / videoHeight) ----
const dist = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// Face mesh indices
export const LIP = { upperInner: 13, lowerInner: 14, leftInner: 78, rightInner: 308, leftOuter: 61, rightOuter: 291 };

/** Mouth openness = inner-lip gap / inner-lip width (scale invariant). */
export function measureMouth(lm, aspect) {
  const gap = dist(lm[LIP.upperInner], lm[LIP.lowerInner], aspect);
  const width = dist(lm[LIP.leftInner], lm[LIP.rightInner], aspect) || 1e-6;
  return {
    ratio: gap / width,
    center: { x: (lm[LIP.upperInner].x + lm[LIP.lowerInner].x) / 2, y: (lm[LIP.upperInner].y + lm[LIP.lowerInner].y) / 2 },
  };
}

/**
 * Classify a hand pose from its 21 landmarks: 'pinch' (pen down), 'fist' or 'open'.
 * Pinch = thumb tip touching index tip. It has hysteresis: the tips must come close to start,
 * and clearly separate to stop, so a stroke doesn't break up mid-letter.
 */
export function classifyHand(lm, aspect, wasPinching = false, world = null) {
  const w = lm[0];
  const r = (tip, pip) => dist(w, lm[tip], aspect) / (dist(w, lm[pip], aspect) || 1e-6);
  const ratios = { index: r(8, 6), middle: r(12, 10), ring: r(16, 14), pinky: r(20, 18) };
  const curled = (v) => v < 1.0;
  // hand size from two spans, so tilting the hand doesn't shrink it too much
  const size = Math.max(dist(w, lm[9], aspect), dist(lm[5], lm[17], aspect) * 1.3) || 1e-6;
  const pinchGap = dist(lm[4], lm[8], aspect) / size;
  // A fist also puts the thumb near the index tip, but there the tip is folded back into the palm.
  // Near the sides the hand is seen at an angle and looks foreshortened in 2D, so also check in 3D.
  const reach = Math.max(r(8, 5), world ? dist3(world[0], world[8]) / (dist3(world[0], world[5]) || 1e-6) : 0);
  let gesture = 'open';
  if (pinchGap < (wasPinching ? PINCH.release : PINCH.start) && reach > (wasPinching ? 1.0 : 1.08)) {
    gesture = 'pinch';
  } else if (curled(ratios.index) && curled(ratios.middle) && curled(ratios.ring) && curled(ratios.pinky)) {
    gesture = 'fist';
  }
  return { gesture, ratios, pinchGap, reach };
}

/** Thumb–index gap, as a fraction of hand size. */
export const PINCH = { start: 0.26, release: 0.4 };

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
