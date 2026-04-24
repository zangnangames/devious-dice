import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Euler,
  Group,
  Material,
  Mesh,
  MeshToonMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { getFaceMarks } from '../core/dice';
import { resolveDiceValue } from '../core/resultResolver';
import type { PrerollClip } from './PrerollSimulator';

type MarkerEntry = {
  faceId: number;
  material: MeshToonMaterial;
};

type PlayMeta = {
  targetValue: number;
  baseTopValue: number;
  clipId: string;
};

type SettleReport = {
  targetValue: number;
  baseTopValue: number;
  actualPhysicalFace: number;
  visibleValue: number;
  mappingApplied: boolean;
  clipId: string;
};

const REMAP_MIN_PROGRESS = 0.08;
const REMAP_FALLBACK_PROGRESS = 0.2;
const REMAP_ANGULAR_SPEED = 7.4;
const DISPLAY_PLANAR_LIMIT = 4.35;
const DISPLAY_MIN_Y = -0.22;

export class FaceRemapRollPlayer {
  readonly canvas = document.createElement('canvas');
  private renderer!: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-7.5, 7.5, 7.5, -7.5, 0.1, 100);
  private readonly gradientMap = createGradientMap();
  private readonly faceTextureCache = new Map<number, CanvasTexture>();
  private readonly die = new Group();
  private readonly markers: MarkerEntry[] = [];
  private animationFrame = 0;
  private startedAt = 0;
  private currentClip: PrerollClip | null = null;
  private lockedMapping: Record<number, number> = createIdentityMapping();
  private mappingLocked = false;
  private holdSpinActive = false;
  private holdStartedAt = 0;
  private introActive = false;
  private introStartedAt = 0;
  private readonly onRollStart?: (meta: PlayMeta) => void;
  private readonly onSettle?: (report: SettleReport) => void;
  private settleReported = false;
  private currentTarget = 1;

  constructor(options?: {
    onRollStart?: (meta: PlayMeta) => void;
    onSettle?: (report: SettleReport) => void;
  }) {
    this.onRollStart = options?.onRollStart;
    this.onSettle = options?.onSettle;
  }

  mount() {
    this.canvas.className = 'app-canvas';
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new Color('#bfc3c8');
    this.camera.position.set(0, 11, 0.001);
    this.camera.lookAt(new Vector3(0, 0, 0));
    this.camera.up.set(0, 0, -1);

    this.scene.add(new AmbientLight('#ffffff', 2.15));
    const directional = new DirectionalLight('#ffffff', 0.95);
    directional.position.set(5, 12, 4);
    this.scene.add(directional);
    this.scene.add(this.createFloor());
    this.scene.add(this.die);
    this.buildDie();
    this.resize(window.innerWidth, window.innerHeight);
    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number) {
    const safeWidth = Math.max(width, 1);
    const safeHeight = Math.max(height, 1);
    const aspect = safeWidth / safeHeight;
    const vertical = 5.1;
    this.renderer.setSize(width, height, false);
    this.camera.left = -vertical * aspect;
    this.camera.right = vertical * aspect;
    this.camera.top = vertical;
    this.camera.bottom = -vertical;
    this.camera.updateProjectionMatrix();
  }

  play(clip: PrerollClip, targetValue: number) {
    this.introActive = false;
    this.holdSpinActive = false;
    this.currentClip = clip;
    this.currentTarget = clampFace(targetValue);
    this.settleReported = false;
    this.lockedMapping = buildFaceMapping(clip.settledFace, clampFace(targetValue));
    this.mappingLocked = false;
    this.applyMapping(createIdentityMapping());
    this.startedAt = performance.now();
    this.onRollStart?.({
      targetValue: clampFace(targetValue),
      baseTopValue: clip.settledFace,
      clipId: clip.id,
    });
    cancelAnimationFrame(this.animationFrame);
    this.animationFrame = requestAnimationFrame(this.tick);
    return clip.durationMs;
  }

  reset() {
    cancelAnimationFrame(this.animationFrame);
    this.currentClip = null;
    this.holdSpinActive = false;
    this.introActive = false;
    this.mappingLocked = false;
    this.applyMapping(createIdentityMapping());
    this.die.position.set(0, 0.62, 0);
    this.die.quaternion.set(0, 0, 0, 1);
    this.die.scale.setScalar(1.24 / 2);
    this.renderer.render(this.scene, this.camera);
  }

  startHoldSpin() {
    if (this.currentClip || this.holdSpinActive || this.introActive) {
      return;
    }

    cancelAnimationFrame(this.animationFrame);
    this.holdSpinActive = true;
    this.holdStartedAt = performance.now();
    this.applyMapping(createIdentityMapping());
    this.animationFrame = requestAnimationFrame(this.tickHoldSpin);
  }

  playIntro() {
    if (this.currentClip || this.holdSpinActive || this.introActive) {
      return Promise.resolve();
    }

    cancelAnimationFrame(this.animationFrame);
    this.introActive = true;
    this.introStartedAt = performance.now();
    this.applyMapping(createIdentityMapping());

    return new Promise<void>((resolve) => {
      const finish = () => {
        this.introActive = false;
        this.die.position.set(0, 0.62, 0);
        this.die.quaternion.set(0, 0, 0, 1);
        this.die.scale.setScalar(1.24 / 2);
        this.renderer.render(this.scene, this.camera);
        resolve();
      };

      const tick = (timestamp: number) => {
        if (!this.introActive) {
          finish();
          return;
        }

        const duration = 1480;
        const progress = Math.min(1, (timestamp - this.introStartedAt) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        const settle = progress < 0.68 ? 0 : (progress - 0.68) / 0.32;
        const bounce = Math.sin(settle * Math.PI) * (1 - settle) * 0.6;

        this.die.position.set(0, lerp(6.4, 0.62, eased) + bounce, 0);
        this.die.quaternion.setFromEuler(
          new Euler(
            lerp(2.6, 0, eased) + (1 - eased) * 3.2,
            lerp(-1.8, 0, eased) + (1 - eased) * 5.8,
            (1 - eased) * 4.4,
          ),
        );
        this.die.scale.setScalar(lerp(0.44, 1.24 / 2, Math.min(progress / 0.78, 1)));
        this.renderer.render(this.scene, this.camera);

        if (progress < 1) {
          this.animationFrame = requestAnimationFrame(tick);
          return;
        }

        finish();
      };

      this.animationFrame = requestAnimationFrame(tick);
    });
  }

  dispose() {
    cancelAnimationFrame(this.animationFrame);
    this.faceTextureCache.forEach((texture) => texture.dispose());
    this.faceTextureCache.clear();
    this.gradientMap.dispose();
    this.die.traverse((object) => {
      if ('geometry' in object && object.geometry) {
        (object.geometry as { dispose(): void }).dispose();
      }
      if ('material' in object && object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => (material as Material).dispose());
      }
    });
    this.renderer.dispose();
  }

  private readonly tick = (timestamp: number) => {
    if (!this.currentClip) {
      return;
    }

    const duration = this.currentClip.durationMs;
    const progress = Math.min(1, (timestamp - this.startedAt) / duration);
    const sampled = sampleRoll(this.currentClip, progress);

    this.die.position.set(
      clamp(sampled.position.x, -DISPLAY_PLANAR_LIMIT, DISPLAY_PLANAR_LIMIT),
      Math.max(DISPLAY_MIN_Y, sampled.position.y),
      clamp(sampled.position.z, -DISPLAY_PLANAR_LIMIT, DISPLAY_PLANAR_LIMIT),
    );
    this.die.quaternion.set(sampled.rotation.x, sampled.rotation.y, sampled.rotation.z, sampled.rotation.w);

    if (!this.mappingLocked && progress > REMAP_MIN_PROGRESS && sampled.angularSpeed > REMAP_ANGULAR_SPEED) {
      this.applyMapping(this.lockedMapping);
      this.mappingLocked = true;
    }

    if (!this.mappingLocked && progress > REMAP_FALLBACK_PROGRESS) {
      this.applyMapping(this.lockedMapping);
      this.mappingLocked = true;
    }

    this.renderer.render(this.scene, this.camera);

    if (progress < 1) {
      this.animationFrame = requestAnimationFrame(this.tick);
      return;
    }

    if (!this.settleReported && this.currentClip) {
      this.settleReported = true;
      const actualPhysicalFace = resolveDiceValue('d6', {
        x: sampled.rotation.x,
        y: sampled.rotation.y,
        z: sampled.rotation.z,
        w: sampled.rotation.w,
      });
      const activeMapping: Record<number, number> = this.mappingLocked
        ? this.lockedMapping
        : createIdentityMapping();
      const visibleValue = activeMapping[actualPhysicalFace] ?? actualPhysicalFace;
      this.onSettle?.({
        targetValue: this.currentTarget,
        baseTopValue: this.currentClip.settledFace,
        actualPhysicalFace,
        visibleValue,
        mappingApplied: this.mappingLocked,
        clipId: this.currentClip.id,
      });
    }
  };

  private readonly tickHoldSpin = (timestamp: number) => {
    if (!this.holdSpinActive) {
      return;
    }

    const elapsed = (timestamp - this.holdStartedAt) / 1000;
    this.die.position.set(0, 3.9, 0);
    this.die.quaternion.setFromEuler(new Euler(elapsed * 3.8, elapsed * 7.6, elapsed * 5.1));
    this.renderer.render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame(this.tickHoldSpin);
  };

  private buildDie() {
    const body = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshToonMaterial({
        color: '#f7f7f5',
        gradientMap: this.gradientMap,
      }),
    );
    this.die.add(body);

    const outline = new Mesh(
      new BoxGeometry(1.06, 1.06, 1.06),
      new MeshToonMaterial({
        color: '#111111',
        side: BackSide,
      }),
    );
    this.die.add(outline);

    const baseNormal = new Vector3(0, 0, 1);
    for (const face of getFaceMarks('d6')) {
      const material = new MeshToonMaterial({
        map: this.getFaceTexture(face.value),
        transparent: true,
        side: DoubleSide,
        color: '#ffffff',
      });
      const marker = new Mesh(new PlaneGeometry(0.48, 0.48), material);
      marker.position.copy(face.center.clone().add(face.normal.clone().multiplyScalar(0.03)));
      marker.quaternion.copy(getNormalizedFaceQuaternion(baseNormal, face.normal.clone().normalize()));
      this.markers.push({ faceId: face.value, material });
      this.die.add(marker);
    }

    this.die.scale.setScalar(1.24 / 2);
  }

  private applyMapping(mapping: Record<number, number>) {
    for (const marker of this.markers) {
      marker.material.map = this.getFaceTexture(mapping[marker.faceId] ?? marker.faceId);
      marker.material.needsUpdate = true;
    }
  }

  private createFloor() {
    const floor = new Mesh(
      new PlaneGeometry(14, 14),
      new MeshToonMaterial({
        color: '#9ea4aa',
        gradientMap: this.gradientMap,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1;
    return floor;
  }

  private getFaceTexture(value: number) {
    const cached = this.faceTextureCache.get(value);
    if (cached) {
      return cached;
    }

    const texture = createFaceTexture(value);
    this.faceTextureCache.set(value, texture);
    return texture;
  }
}

function buildFaceMapping(baseTopValue: number, targetTopValue: number) {
  const mapping: Record<number, number> = {};
  const oppositeBase = 7 - baseTopValue;
  const oppositeTarget = 7 - targetTopValue;
  mapping[baseTopValue] = targetTopValue;
  mapping[oppositeBase] = oppositeTarget;

  const remainingFaces = [1, 2, 3, 4, 5, 6].filter((face) => face !== baseTopValue && face !== oppositeBase);
  const remainingValues = [1, 2, 3, 4, 5, 6].filter((value) => value !== targetTopValue && value !== oppositeTarget);

  remainingFaces.forEach((face, index) => {
    mapping[face] = remainingValues[index];
  });

  return mapping;
}

function createIdentityMapping() {
  return { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 };
}

function sampleRoll(clip: PrerollClip, progress: number) {
  const frames = clip.keyframes;
  const nextIndex = frames.findIndex((frame) => frame.progress >= progress);

  if (nextIndex <= 0) {
    return { ...frames[0], angularSpeed: 99 };
  }

  const to = nextIndex === -1 ? frames[frames.length - 1] : frames[nextIndex];
  const from = nextIndex === -1 ? frames[frames.length - 2] : frames[nextIndex - 1];
  const local = nextIndex === -1 ? 1 : (progress - from.progress) / Math.max(to.progress - from.progress, 0.0001);
  const fromQ = new Quaternion(from.rotation.x, from.rotation.y, from.rotation.z, from.rotation.w);
  const toQ = new Quaternion(to.rotation.x, to.rotation.y, to.rotation.z, to.rotation.w);
  const rotation = fromQ.clone().slerp(toQ, local);

  return {
    progress,
    position: {
      x: lerp(from.position.x, to.position.x, local),
      y: lerp(from.position.y, to.position.y, local),
      z: lerp(from.position.z, to.position.z, local),
    },
    rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w },
    angularSpeed: quaternionAngle(fromQ, toQ) / Math.max(to.progress - from.progress, 0.0001),
  };
}

function quaternionAngle(from: Quaternion, to: Quaternion) {
  return 2 * Math.acos(Math.min(1, Math.abs(from.dot(to))));
}

function clampFace(value: number) {
  return Math.max(1, Math.min(6, value));
}

function lerp(from: number, to: number, t: number) {
  return from + (to - from) * t;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function createGradientMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 1;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D context unavailable');
  }
  const gradient = context.createLinearGradient(0, 0, 4, 0);
  gradient.addColorStop(0, '#8a8a8a');
  gradient.addColorStop(0.45, '#c8c8c8');
  gradient.addColorStop(1, '#ffffff');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 4, 1);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

function createFaceTexture(value: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D context unavailable');
  }

  context.fillStyle = 'rgba(255,255,255,1)';
  context.beginPath();
  context.roundRect(28, 28, 200, 200, 44);
  context.fill();
  context.strokeStyle = '#111111';
  context.lineWidth = 8;
  context.stroke();
  drawPips(context, value);

  const texture = new CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function drawPips(context: CanvasRenderingContext2D, value: number) {
  const positions = {
    left: 68,
    center: 128,
    right: 188,
    top: 68,
    middle: 128,
    bottom: 188,
  };

  const pips: Record<number, Array<[number, number]>> = {
    1: [[positions.center, positions.middle]],
    2: [[positions.left, positions.top], [positions.right, positions.bottom]],
    3: [[positions.left, positions.top], [positions.center, positions.middle], [positions.right, positions.bottom]],
    4: [[positions.left, positions.top], [positions.right, positions.top], [positions.left, positions.bottom], [positions.right, positions.bottom]],
    5: [[positions.left, positions.top], [positions.right, positions.top], [positions.center, positions.middle], [positions.left, positions.bottom], [positions.right, positions.bottom]],
    6: [[positions.left, positions.top], [positions.right, positions.top], [positions.left, positions.middle], [positions.right, positions.middle], [positions.left, positions.bottom], [positions.right, positions.bottom]],
  };

  context.fillStyle = '#111111';
  for (const [x, y] of pips[value] ?? []) {
    context.beginPath();
    context.arc(x, y, 18, 0, Math.PI * 2);
    context.fill();
  }
}

function getNormalizedFaceQuaternion(fromNormal: Vector3, toNormal: Vector3) {
  const normalizedFrom = fromNormal.clone().normalize();
  const normalizedTo = toNormal.clone().normalize();
  const quaternion = new Quaternion().setFromUnitVectors(normalizedFrom, normalizedTo);
  const tangent = pickStableTangent(normalizedTo);
  const rotatedTangent = new Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
  const twist = new Quaternion().setFromAxisAngle(
    normalizedTo,
    signedAngleAroundAxis(rotatedTangent, tangent, normalizedTo),
  );
  return quaternion.premultiply(twist);
}

function pickStableTangent(normal: Vector3) {
  const reference = Math.abs(normal.y) > 0.8 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  return new Vector3().crossVectors(reference, normal).normalize();
}

function signedAngleAroundAxis(from: Vector3, to: Vector3, axis: Vector3) {
  const projectedFrom = from.clone().projectOnPlane(axis).normalize();
  const projectedTo = to.clone().projectOnPlane(axis).normalize();
  const cross = new Vector3().crossVectors(projectedFrom, projectedTo);
  const dot = projectedFrom.dot(projectedTo);
  return Math.atan2(axis.dot(cross), dot);
}
