import RAPIER, { type RigidBody, type World } from '@dimforge/rapier3d-compat';
import { resolveDiceValue } from '../core/resultResolver';

const GRAVITY = { x: 0, y: -9.81, z: 0 };
const FLOOR_Y = -1;
const CEILING_Y = 5;
const ARENA_HALF_SIZE = 6;
const WALL_THICKNESS = 1.2;
const WALL_HEIGHT = 8;
const DIE_SIZE = 1.24;
const DT = 1 / 60;
const PREPARE_TIMEOUT_STEPS = 520;
const START_X = 0;
const START_Y = 4.7;
const START_Z_RANGE = 0.9;
const LINEAR_DAMPING = 0.16;
const ANGULAR_DAMPING = 0.09;
const LAUNCH_X_RANGE = 1.4;
const LAUNCH_Y_MIN = 0.16;
const LAUNCH_Y_RANGE = 0.24;
const LAUNCH_Z_RANGE = 2.8;
const TORQUE_X_MIN = 6.6;
const TORQUE_X_RANGE = 8.8;
const TORQUE_Y_RANGE = 4.8;
const TORQUE_Z_RANGE = 10.6;

export type PrerollFrame = {
  progress: number;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
};

export type PrerollClip = {
  id: string;
  settledFace: number;
  durationMs: number;
  keyframes: PrerollFrame[];
};

type PoolSnapshot = {
  preparing: boolean;
  ready: boolean;
  nextId: string | null;
};

export class PrerollSimulator {
  private static rapierReady: Promise<void> | null = null;
  private world: World | null = null;
  private die: RigidBody | null = null;
  private nextClip: PrerollClip | null = null;
  private pending: Promise<void> | null = null;
  private listeners = new Set<(snapshot: PoolSnapshot) => void>();
  private sequence = 0;

  async initialize() {
    if (this.world && this.die) {
      return;
    }

    if (!PrerollSimulator.rapierReady) {
      PrerollSimulator.rapierReady = RAPIER.init();
    }
    await PrerollSimulator.rapierReady;

    this.world = new RAPIER.World(GRAVITY);
    this.world.integrationParameters.dt = DT;
    this.world.integrationParameters.numSolverIterations = 8;
    this.world.integrationParameters.numInternalPgsIterations = 2;

    this.createArena();
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 1.2, 0)
        .setCanSleep(true)
        .setCcdEnabled(true)
        .setLinearDamping(LINEAR_DAMPING)
        .setAngularDamping(ANGULAR_DAMPING),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(DIE_SIZE / 2, DIE_SIZE / 2, DIE_SIZE / 2)
        .setDensity(1.1)
        .setRestitution(0.12)
        .setFriction(1.15),
      body,
    );
    this.die = body;
  }

  onStateChange(listener: (snapshot: PoolSnapshot) => void) {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  async prime() {
    await this.initialize();
    await this.ensurePrepared();
  }

  async consumePreparedClip() {
    await this.ensurePrepared();
    const clip = this.nextClip;
    if (!clip) {
      throw new Error('Preroll clip unavailable');
    }

    this.nextClip = null;
    this.emit();
    void this.ensurePrepared();
    return clip;
  }

  private async ensurePrepared() {
    if (this.nextClip) {
      return;
    }
    if (!this.pending) {
      this.pending = this.prepareNextClip().finally(() => {
        this.pending = null;
        this.emit();
      });
      this.emit();
    }
    await this.pending;
  }

  private async prepareNextClip() {
    if (!this.world || !this.die) {
      throw new Error('Preroll simulator not initialized');
    }

    const clip = await this.runSimulation();
    this.nextClip = clip;
  }

  private async runSimulation() {
    if (!this.world || !this.die) {
      throw new Error('Preroll simulator not initialized');
    }

    const body = this.die;
    this.sequence += 1;
    body.resetForces(true);
    body.resetTorques(true);
    body.setTranslation(
      { x: START_X + (Math.random() - 0.5) * 0.8, y: START_Y, z: (Math.random() - 0.5) * START_Z_RANGE },
      true,
    );
    body.setRotation(randomQuaternion(), true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.wakeUp();

    body.applyImpulse(
      {
        x: (Math.random() - 0.5) * LAUNCH_X_RANGE,
        y: LAUNCH_Y_MIN + Math.random() * LAUNCH_Y_RANGE,
        z: (Math.random() - 0.5) * LAUNCH_Z_RANGE,
      },
      true,
    );
    body.applyTorqueImpulse(
      {
        x: TORQUE_X_MIN + Math.random() * TORQUE_X_RANGE,
        y: (Math.random() - 0.5) * TORQUE_Y_RANGE,
        z: (Math.random() - 0.5) * TORQUE_Z_RANGE,
      },
      true,
    );

    const frames: PrerollFrame[] = [];
    let settledFrames = 0;

    for (let step = 0; step < PREPARE_TIMEOUT_STEPS; step += 1) {
      this.world.step();
      this.keepDieInsideArena();
      frames.push(captureFrame(body, step));

      const linear = body.linvel();
      const angular = body.angvel();
      const linearSpeed = Math.hypot(linear.x, linear.y, linear.z);
      const angularSpeed = Math.hypot(angular.x, angular.y, angular.z);

      if (linearSpeed < 0.045 && angularSpeed < 0.1 && step > 52) {
        settledFrames += 1;
      } else {
        settledFrames = 0;
      }

      if (settledFrames > 22) {
        break;
      }

      if (step % 12 === 0) {
        await yieldToBrowser();
      }
    }

    const durationMs = Math.max(frames.length - 1, 1) * DT * 1000;
    const normalizedFrames = normalizeFrames(frames);
    const rotation = body.rotation();
    const settledFace = resolveDiceValue('d6', rotation);

    return {
      id: `preroll-${this.sequence}`,
      settledFace,
      durationMs,
      keyframes: normalizedFrames,
    };
  }

  private keepDieInsideArena() {
    if (!this.die) {
      return;
    }

    const position = this.die.translation();
    const velocity = this.die.linvel();
    const maxPlanar = ARENA_HALF_SIZE - 0.62;

    const nextX = clamp(position.x, -maxPlanar, maxPlanar);
    const nextZ = clamp(position.z, -maxPlanar, maxPlanar);
    const nextY = Math.min(position.y, CEILING_Y - DIE_SIZE / 2);

    if (nextX !== position.x || nextY !== position.y || nextZ !== position.z) {
      this.die.setTranslation({ x: nextX, y: nextY, z: nextZ }, true);
      this.die.setLinvel(
        {
          x: nextX === position.x ? velocity.x : -velocity.x * 0.2,
          y: nextY === position.y ? velocity.y : Math.min(0, velocity.y),
          z: nextZ === position.z ? velocity.z : -velocity.z * 0.2,
        },
        true,
      );
    }
  }

  private createArena() {
    if (!this.world) {
      throw new Error('Preroll simulator not initialized');
    }

    const floorBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, FLOOR_Y, 0));
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(ARENA_HALF_SIZE, 0.2, ARENA_HALF_SIZE)
        .setRestitution(0.08)
        .setFriction(1.2),
      floorBody,
    );

    const ceilingBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, CEILING_Y, 0));
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(ARENA_HALF_SIZE, 0.2, ARENA_HALF_SIZE)
        .setRestitution(0)
        .setFriction(0),
      ceilingBody,
    );

    const wallCenter = ARENA_HALF_SIZE + WALL_THICKNESS / 2;
    const walls: Array<{ x: number; z: number; hx: number; hz: number }> = [
      { x: 0, z: -wallCenter, hx: ARENA_HALF_SIZE + WALL_THICKNESS, hz: WALL_THICKNESS / 2 },
      { x: 0, z: wallCenter, hx: ARENA_HALF_SIZE + WALL_THICKNESS, hz: WALL_THICKNESS / 2 },
      { x: -wallCenter, z: 0, hx: WALL_THICKNESS / 2, hz: ARENA_HALF_SIZE + WALL_THICKNESS },
      { x: wallCenter, z: 0, hx: WALL_THICKNESS / 2, hz: ARENA_HALF_SIZE + WALL_THICKNESS },
    ];

    for (const wall of walls) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(wall.x, FLOOR_Y + WALL_HEIGHT / 2, wall.z),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(wall.hx, WALL_HEIGHT / 2, wall.hz)
          .setRestitution(0.12)
          .setFriction(1.1),
        body,
      );
    }
  }

  private snapshot(): PoolSnapshot {
    return {
      preparing: this.pending !== null,
      ready: this.nextClip !== null,
      nextId: this.nextClip?.id ?? null,
    };
  }

  private emit() {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

function captureFrame(body: RigidBody, step: number): PrerollFrame {
  const position = body.translation();
  const rotation = body.rotation();
  return {
    progress: step,
    position: { x: position.x, y: position.y, z: position.z },
    rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w },
  };
}

function normalizeFrames(frames: PrerollFrame[]) {
  const count = Math.max(frames.length - 1, 1);
  return frames.map((frame, index) => ({
    progress: index / count,
    position: frame.position,
    rotation: frame.rotation,
  }));
}

function randomQuaternion() {
  const u1 = Math.random();
  const u2 = Math.random();
  const u3 = Math.random();
  const sqrt1 = Math.sqrt(1 - u1);
  const sqrt2 = Math.sqrt(u1);
  return {
    x: sqrt1 * Math.sin(2 * Math.PI * u2),
    y: sqrt1 * Math.cos(2 * Math.PI * u2),
    z: sqrt2 * Math.sin(2 * Math.PI * u3),
    w: sqrt2 * Math.cos(2 * Math.PI * u3),
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function yieldToBrowser() {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, 0);
  });
}
