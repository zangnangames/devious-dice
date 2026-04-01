import {
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { getFaceMarks, type DiceKind } from './dice';

const WORLD_UP = new Vector3(0, 1, 0);

export function resolveDiceValue(kind: DiceKind, rotation: { x: number; y: number; z: number; w: number }) {
  const faces = getFaceMarks(kind);
  const rotationMatrix = new Matrix4().makeRotationFromQuaternion(
    new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w).normalize(),
  );

  let bestValue = faces[0]?.value ?? 1;
  let bestDot = -Infinity;

  for (const face of faces) {
    const worldNormal = face.normal.clone().applyMatrix4(rotationMatrix).normalize();
    const dot = worldNormal.dot(WORLD_UP);

    if (dot > bestDot) {
      bestDot = dot;
      bestValue = face.value;
    }
  }

  return bestValue;
}
