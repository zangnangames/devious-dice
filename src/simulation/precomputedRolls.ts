import { Quaternion, Vector3 } from 'three';
import { getFaceMarks } from '../core/dice';

export type RollKeyframe = {
  progress: number;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
};

export type PrecomputedRoll = {
  id: string;
  face: number;
  variant: number;
  keyframes: RollKeyframe[];
};

const VARIANT_COUNT = 30;

export const PRECOMPUTED_D6_ROLLS: Record<number, PrecomputedRoll[]> = Object.fromEntries(
  Array.from({ length: 6 }, (_, faceIndex) => {
    const face = faceIndex + 1;
    const variants = Array.from({ length: VARIANT_COUNT }, (_, variantIndex) =>
      buildRoll(face, variantIndex),
    );
    return [face, variants];
  }),
) as Record<number, PrecomputedRoll[]>;

export function getRandomPrecomputedRoll(face: number) {
  const normalized = Math.max(1, Math.min(6, face));
  const variants = PRECOMPUTED_D6_ROLLS[normalized];
  return variants[Math.floor(Math.random() * variants.length)];
}

function buildRoll(face: number, variant: number): PrecomputedRoll {
  const seed = face * 1000 + variant * 97 + 17;
  const random = createSeededRandom(seed);
  const target = getTargetQuaternion(face);
  const start = new Quaternion()
    .setFromAxisAngle(new Vector3(1, 0, 0), 1.2 + random() * 2.2)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random() * Math.PI * 2))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.5 + random() * 1.8));

  const keyframes: RollKeyframe[] = [];
  const count = 32;
  const amplitude = 0.25 + random() * 0.45;
  const arcHeight = 0.5 + random() * 1.1;
  const spinFrequency = 2.2 + random() * 2.1;
  const startX = -4.4 + random() * 1.1;
  const endX = 2.8 + random() * 1.6;

  for (let index = 0; index < count; index += 1) {
    const progress = index / (count - 1);
    const eased = easeOutCubic(progress);
    const wobble = (1 - progress) * (0.45 + random() * 0.28);
    const height = 4.4 * (1 - eased) + 0.35 + Math.sin(progress * Math.PI) * arcHeight;
    const position = {
      x: startX + (endX - startX) * eased,
      y: height,
      z: Math.sin(progress * Math.PI * spinFrequency + random() * Math.PI * 2) * amplitude * (1 - progress),
    };

    const rotation = start.clone().slerp(target.clone(), eased);
    rotation.multiply(
      new Quaternion().setFromAxisAngle(
        new Vector3(
          Math.sin(seed * 0.011 + progress * 5.1),
          Math.cos(seed * 0.007 + progress * 3.7),
          Math.sin(seed * 0.013 + progress * 4.4),
        ).normalize(),
        wobble,
      ),
    );

    keyframes.push({
      progress,
      position,
      rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w },
    });
  }

  keyframes[keyframes.length - 1] = {
    progress: 1,
    position: { x: endX, y: 0.62, z: 0 },
    rotation: { x: target.x, y: target.y, z: target.z, w: target.w },
  };

  return {
    id: `face-${face}-variant-${variant + 1}`,
    face,
    variant,
    keyframes,
  };
}

function getTargetQuaternion(face: number) {
  const targetFace = getFaceMarks('d6').find((entry) => entry.value === face) ?? getFaceMarks('d6')[0];
  return new Quaternion().setFromUnitVectors(targetFace.normal.clone().normalize(), new Vector3(0, 1, 0));
}

function easeOutCubic(value: number) {
  return 1 - (1 - value) ** 3;
}

function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}
