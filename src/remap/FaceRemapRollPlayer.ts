import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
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
import { getRandomPrecomputedRoll, type PrecomputedRoll } from '../simulation/precomputedRolls';

type MarkerEntry = {
  faceId: number;
  material: MeshToonMaterial;
};

export class FaceRemapRollPlayer {
  readonly canvas = document.createElement('canvas');
  private readonly renderer = new WebGLRenderer({
    canvas: this.canvas,
    antialias: true,
    alpha: false,
  });
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-7.5, 7.5, 7.5, -7.5, 0.1, 100);
  private readonly gradientMap = createGradientMap();
  private readonly faceTextureCache = new Map<number, CanvasTexture>();
  private readonly die = new Group();
  private readonly markers: MarkerEntry[] = [];
  private animationFrame = 0;
  private startedAt = 0;
  private currentClip: PrecomputedRoll = getRandomPrecomputedRoll(1);
  private currentTarget = 1;
  private lockedMapping: Record<number, number> = createIdentityMapping();
  private mappingLocked = false;

  mount() {
    this.canvas.className = 'app-canvas';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new Color('#0b1117');
    this.camera.position.set(0, 11, 0.001);
    this.camera.lookAt(new Vector3(0, 0, 0));
    this.camera.up.set(0, 0, -1);

    this.scene.add(new AmbientLight('#dfe9f7', 2));
    const directional = new DirectionalLight('#c7e0ff', 1.05);
    directional.position.set(5, 12, 4);
    this.scene.add(directional);
    this.scene.add(this.createFloor());
    this.scene.add(this.die);
    this.buildDie();
    this.resize(window.innerWidth, window.innerHeight);
    this.play(6);
  }

  resize(width: number, height: number) {
    const safeWidth = Math.max(width, 1);
    const safeHeight = Math.max(height, 1);
    const aspect = safeWidth / safeHeight;
    const vertical = 6.8;
    this.renderer.setSize(width, height, false);
    this.camera.left = -vertical * aspect;
    this.camera.right = vertical * aspect;
    this.camera.top = vertical;
    this.camera.bottom = -vertical;
    this.camera.updateProjectionMatrix();
  }

  play(targetValue: number) {
    this.currentTarget = Math.max(1, Math.min(6, targetValue));
    const baseClipFace = 1 + Math.floor(Math.random() * 6);
    this.currentClip = getRandomPrecomputedRoll(baseClipFace);
    this.lockedMapping = buildFaceMapping(baseClipFace, this.currentTarget);
    this.mappingLocked = false;
    this.applyMapping(createIdentityMapping());
    this.startedAt = performance.now();
    cancelAnimationFrame(this.animationFrame);
    this.animationFrame = requestAnimationFrame(this.tick);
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
    const duration = 1450;
    const progress = Math.min(1, (timestamp - this.startedAt) / duration);
    const sampled = sampleRoll(this.currentClip, progress);

    this.die.position.set(sampled.position.x, sampled.position.y, sampled.position.z);
    this.die.quaternion.set(sampled.rotation.x, sampled.rotation.y, sampled.rotation.z, sampled.rotation.w);

    if (!this.mappingLocked && (progress > 0.12 || sampled.angularSpeed > 6.8)) {
      this.applyMapping(this.lockedMapping);
      this.mappingLocked = true;
    }

    this.renderer.render(this.scene, this.camera);

    if (progress < 1) {
      this.animationFrame = requestAnimationFrame(this.tick);
    }
  };

  private buildDie() {
    const body = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshToonMaterial({
        color: '#dbe9f8',
        gradientMap: this.gradientMap,
      }),
    );
    this.die.add(body);

    const outline = new Mesh(
      new BoxGeometry(1.06, 1.06, 1.06),
      new MeshToonMaterial({
        color: '#0b151f',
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
        color: '#172636',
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

function sampleRoll(clip: PrecomputedRoll, progress: number) {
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

function lerp(from: number, to: number, t: number) {
  return from + (to - from) * t;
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
  gradient.addColorStop(0, '#0b141c');
  gradient.addColorStop(0.45, '#314d65');
  gradient.addColorStop(1, '#ecf6ff');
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

  context.fillStyle = 'rgba(255,255,255,0.96)';
  context.beginPath();
  context.roundRect(28, 28, 200, 200, 44);
  context.fill();
  context.strokeStyle = '#28465f';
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

  context.fillStyle = '#10212d';
  for (const [x, y] of pips[value] ?? []) {
    context.beginPath();
    context.arc(x, y, 18, 0, Math.PI * 2);
    context.fill();
  }
}

function getNormalizedFaceQuaternion(baseNormal: Vector3, targetNormal: Vector3) {
  const normal = targetNormal.clone().normalize();
  const referenceUp = Math.abs(normal.y) > 0.92 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
  const tangent = new Vector3().crossVectors(referenceUp, normal).normalize();
  const bitangent = new Vector3().crossVectors(normal, tangent).normalize();
  const orientation = new Quaternion().setFromUnitVectors(baseNormal, normal);
  const rotatedUp = new Vector3(0, 1, 0).applyQuaternion(orientation).normalize();
  const targetUp = bitangent;
  const angle = Math.atan2(normal.dot(rotatedUp.clone().cross(targetUp)), rotatedUp.dot(targetUp));
  return orientation.multiply(new Quaternion().setFromAxisAngle(normal, angle));
}
