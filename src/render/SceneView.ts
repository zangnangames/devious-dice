import {
  AmbientLight,
  BackSide,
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
import { DICE_DEFINITIONS, getFaceMarks, type DiceKind } from '../core/dice';
import type { DiceBody } from '../physics/PhysicsWorld';

export class SceneView {
  readonly canvas = document.createElement('canvas');
  private readonly renderer = new WebGLRenderer({
    canvas: this.canvas,
    antialias: true,
    alpha: false,
  });
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
  private readonly diceMeshes = new Map<string, Group>();
  private readonly diceBodies = new Map<string, DiceBody>();
  private readonly gradientMap = createGradientMap();
  private readonly faceTextureCache = new Map<string, CanvasTexture>();
  private arenaSize = 12;

  initialize() {
    this.canvas.className = 'app-canvas';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new Color('#101820');

    this.camera.position.set(0, 11, 0.001);
    this.camera.lookAt(new Vector3(0, 0, 0));
    this.camera.up.set(0, 0, -1);

    this.scene.add(new AmbientLight('#d8e5f2', 2.1));

    const directional = new DirectionalLight('#b3d7ff', 1.35);
    directional.position.set(4, 12, 5);
    this.scene.add(directional);

    this.scene.add(this.createTable());
  }

  setSceneBounds(size: number) {
    this.arenaSize = size;
    this.updateCameraFraming(window.innerWidth, window.innerHeight);
  }

  attachBodies(diceBodies: DiceBody[]) {
    this.clearDice();

    for (const body of diceBodies) {
      this.diceBodies.set(body.id, body);
      const die = this.createDieMesh(body.kind, body.size);
      this.diceMeshes.set(body.id, die);
      this.scene.add(die);
    }
  }

  syncFromPhysics() {
    for (const [id, mesh] of this.diceMeshes.entries()) {
      const body = this.diceBodies.get(id);
      if (!body) {
        continue;
      }

      const position = body.rigidBody.translation();
      const rotation = body.rigidBody.rotation();
      mesh.position.set(position.x, position.y, position.z);
      mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.updateCameraFraming(width, height);
  }

  dispose() {
    this.clearDice();
    this.gradientMap.dispose();
    this.faceTextureCache.forEach((texture) => texture.dispose());
    this.faceTextureCache.clear();
    this.renderer.dispose();
  }

  private clearDice() {
    for (const mesh of this.diceMeshes.values()) {
      this.scene.remove(mesh);
      mesh.traverse((object) => {
        if ('geometry' in object && object.geometry) {
          (object.geometry as { dispose(): void }).dispose();
        }
        if ('material' in object && object.material) {
          const material = Array.isArray(object.material) ? object.material : [object.material];
          material.forEach((entry) => (entry as Material).dispose());
        }
      });
    }

    this.diceMeshes.clear();
    this.diceBodies.clear();
  }

  private createTable() {
    const group = new Group();

    const floor = new Mesh(
      new PlaneGeometry(14, 14),
      new MeshToonMaterial({
        color: '#203442',
        gradientMap: this.gradientMap,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1;
    group.add(floor);

    return group;
  }

  private createDieMesh(kind: DiceKind, size: number) {
    const group = new Group();
    const geometry = DICE_DEFINITIONS[kind].createGeometry();
    const die = new Mesh(
      geometry,
      new MeshToonMaterial({
        color: '#d5e5f5',
        gradientMap: this.gradientMap,
      }),
    );
    group.add(die);

    const outline = new Mesh(
      geometry.clone(),
      new MeshToonMaterial({
        color: '#12212d',
        side: BackSide,
      }),
    );
    outline.scale.multiplyScalar(1.06);
    group.add(outline);
    this.addFaceMarkers(group, kind);
    group.scale.setScalar(size / 2);

    return group;
  }

  private addFaceMarkers(group: Group, kind: DiceKind) {
    const marks = getFaceMarks(kind);
    const baseNormal = new Vector3(0, 0, 1);

    for (const mark of marks) {
      const texture = this.getFaceTexture(mark.value);
      const markerGeometry = createMarkerGeometry();
      const marker = new Mesh(
        markerGeometry,
        new MeshToonMaterial({
          map: texture,
          transparent: true,
          side: DoubleSide,
          color: '#ffffff',
        }),
      );
      marker.position.copy(mark.center.clone().add(mark.normal.clone().multiplyScalar(0.03)));
      marker.quaternion.copy(getNormalizedFaceQuaternion(baseNormal, mark.normal.clone().normalize()));
      group.add(marker);
    }
  }

  private getFaceTexture(value: number) {
    const key = `d6:${value}`;
    const cached = this.faceTextureCache.get(key);
    if (cached) {
      return cached;
    }

    const texture = createFaceTexture(value);
    this.faceTextureCache.set(key, texture);
    return texture;
  }

  private updateCameraFraming(width: number, height: number) {
    const safeWidth = Math.max(width, 1);
    const safeHeight = Math.max(height, 1);
    const aspect = safeWidth / safeHeight;
    const halfArena = this.arenaSize / 2;
    const padding = 0.9;
    const halfWidth = halfArena + padding;
    const halfHeight = halfArena + padding;
    const vertical = Math.max(halfHeight, halfWidth / Math.max(aspect, 0.1));
    const horizontal = vertical * aspect;

    this.camera.left = -horizontal;
    this.camera.right = horizontal;
    this.camera.top = vertical;
    this.camera.bottom = -vertical;
    this.camera.updateProjectionMatrix();
  }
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
  gradient.addColorStop(0, '#0f1c24');
  gradient.addColorStop(0.45, '#365567');
  gradient.addColorStop(1, '#d9ebff');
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

  context.clearRect(0, 0, canvas.width, canvas.height);
  drawFacePlate(context);

  drawPips(context, value);

  const texture = new CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function drawFacePlate(context: CanvasRenderingContext2D) {
  context.fillStyle = 'rgba(255, 255, 255, 0.96)';
  context.beginPath();
  context.roundRect(28, 28, 200, 200, 44);
  context.fill();
  context.strokeStyle = '#28465f';
  context.lineWidth = 8;
  context.stroke();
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
    2: [
      [positions.left, positions.top],
      [positions.right, positions.bottom],
    ],
    3: [
      [positions.left, positions.top],
      [positions.center, positions.middle],
      [positions.right, positions.bottom],
    ],
    4: [
      [positions.left, positions.top],
      [positions.right, positions.top],
      [positions.left, positions.bottom],
      [positions.right, positions.bottom],
    ],
    5: [
      [positions.left, positions.top],
      [positions.right, positions.top],
      [positions.center, positions.middle],
      [positions.left, positions.bottom],
      [positions.right, positions.bottom],
    ],
    6: [
      [positions.left, positions.top],
      [positions.right, positions.top],
      [positions.left, positions.middle],
      [positions.right, positions.middle],
      [positions.left, positions.bottom],
      [positions.right, positions.bottom],
    ],
  };

  context.fillStyle = '#12212d';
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
  const angle = Math.atan2(
    normal.dot(rotatedUp.clone().cross(targetUp)),
    rotatedUp.dot(targetUp),
  );

  return orientation.multiply(new Quaternion().setFromAxisAngle(normal, angle));
}

function createMarkerGeometry() {
  return new PlaneGeometry(0.48, 0.48);
}
