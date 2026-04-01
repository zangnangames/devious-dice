import {
  BoxGeometry,
  type BufferGeometry,
  Vector3,
  type Vector3Tuple,
} from 'three';

export type DiceKind = 'd6';

export type DiceDefinition = {
  kind: DiceKind;
  label: string;
  sides: number;
  size: number;
  createGeometry(): BufferGeometry;
  getFaceValues(): number[];
};

export const DICE_DEFINITIONS: Record<DiceKind, DiceDefinition> = {
  d6: {
    kind: 'd6',
    label: 'D6',
    sides: 6,
    size: 1.24,
    createGeometry: () => new BoxGeometry(1, 1, 1),
    getFaceValues: () => [1, 2, 3, 4, 5, 6],
  },
};

export type DiceConfig = {
  kind: DiceKind;
  count: number;
};

export type DiceFaceMark = {
  center: Vector3;
  normal: Vector3;
  value: number;
};

const faceMarkCache = new Map<DiceKind, DiceFaceMark[]>();
const D6_FACE_MARKS: DiceFaceMark[] = [
  { center: new Vector3(0, 0.5, 0), normal: new Vector3(0, 1, 0), value: 1 },
  { center: new Vector3(0, -0.5, 0), normal: new Vector3(0, -1, 0), value: 6 },
  { center: new Vector3(0.5, 0, 0), normal: new Vector3(1, 0, 0), value: 2 },
  { center: new Vector3(-0.5, 0, 0), normal: new Vector3(-1, 0, 0), value: 5 },
  { center: new Vector3(0, 0, 0.5), normal: new Vector3(0, 0, 1), value: 3 },
  { center: new Vector3(0, 0, -0.5), normal: new Vector3(0, 0, -1), value: 4 },
];

export function clampDiceCount(count: number) {
  return Math.max(1, Math.min(5, count));
}

export function getColliderPoints(kind: DiceKind) {
  const geometry = DICE_DEFINITIONS[kind].createGeometry();
  const position = geometry.getAttribute('position');
  const unique = new Map<string, Vector3Tuple>();

  for (let index = 0; index < position.count; index += 1) {
    const point: Vector3Tuple = [
      Number(position.getX(index).toFixed(6)),
      Number(position.getY(index).toFixed(6)),
      Number(position.getZ(index).toFixed(6)),
    ];
    unique.set(point.join(','), point);
  }

  geometry.dispose();
  return new Float32Array(Array.from(unique.values()).flatMap((point) => point));
}

export function getFaceMarks(kind: DiceKind) {
  const cached = faceMarkCache.get(kind);
  if (cached) {
    return cached;
  }

  const faces: DiceFaceMark[] = D6_FACE_MARKS.map((face) => ({
    center: face.center.clone(),
    normal: face.normal.clone(),
    value: face.value,
  }));
  faceMarkCache.set(kind, faces);
  return faces;
}
