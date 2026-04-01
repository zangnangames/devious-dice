import RAPIER, {
  type ColliderDesc,
  type RigidBody,
  type World,
} from '@dimforge/rapier3d-compat';
import { Euler, Quaternion, Vector3 } from 'three';
import { forceD6Value } from '../core/cheat';
import { DICE_DEFINITIONS, clampDiceCount, getFaceMarks, type DiceConfig, type DiceKind } from '../core/dice';
import { DEFAULT_CHEAT_TUNING, type CheatTuning } from './tuning';

export type DiceBody = {
  id: string;
  kind: DiceKind;
  rigidBody: RigidBody;
  size: number;
  targetValue: number | null;
};

const GRAVITY = { x: 0, y: -9.81, z: 0 };
const ARENA_HALF_SIZE = 6;
const WALL_HEIGHT = 8;
const WALL_THICKNESS = 1.2;
const FLOOR_Y = -1;
const CEILING_Y = 4.5;
const MAX_ESCAPE_DISTANCE = ARENA_HALF_SIZE + 2;
const IDENTITY_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

export class PhysicsWorld {
  private world: World | null = null;
  private diceBodies: DiceBody[] = [];
  private initialized = false;
  private config: DiceConfig = { kind: 'd6', count: 2 };
  private currentBias = 0.5;
  private cheatActive = false;
  private tuning: CheatTuning = { ...DEFAULT_CHEAT_TUNING };

  async initialize() {
    if (this.initialized) {
      return;
    }

    await RAPIER.init();
    this.world = new RAPIER.World(GRAVITY);
    this.world.integrationParameters.dt = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 8;
    this.world.integrationParameters.numInternalPgsIterations = 2;
    this.createArena();
    this.rebuildDice(this.config);
    this.initialized = true;
  }

  step(deltaSeconds: number) {
    if (!this.world) {
      return;
    }

    this.world.integrationParameters.dt = deltaSeconds;
    this.world.step();
    this.applyCheatAssist();
    this.keepBodiesInsideArena();
  }

  rebuildDice(nextConfig: DiceConfig) {
    if (!this.world) {
      return;
    }

    this.config = {
      kind: nextConfig.kind,
      count: clampDiceCount(nextConfig.count),
    };

    for (const die of this.diceBodies) {
      this.world.removeRigidBody(die.rigidBody);
    }
    this.diceBodies = [];

    this.createDiceBodies(this.config.kind, this.config.count);
    this.resetDice();
  }

  rollDice(volumeBias: number) {
    this.currentBias = volumeBias;
    this.cheatActive = true;
    const biasStrength = Math.abs(volumeBias - 0.5) * 2;

    for (const [index, die] of this.diceBodies.entries()) {
      const spread = index - (this.diceBodies.length - 1) / 2;
      const targetValue = forceD6Value(volumeBias);
      die.targetValue = targetValue;
      this.applyLoadedCenterOfMass(die, targetValue, biasStrength);
      die.rigidBody.setTranslation({ x: spread * 1.3, y: this.tuning.drop_height + index * 0.55, z: 0 }, true);
      die.rigidBody.setRotation(this.getBiasedStartQuaternion(targetValue, biasStrength), true);
      die.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      die.rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      die.rigidBody.wakeUp();

      const lateral = (2.2 + Math.random() * 2.8 + index * 0.2) * this.tuning.launch_force;
      const forward = (Math.random() - 0.5) * 5.8 * this.tuning.launch_force;
      const upward = (0.12 + Math.random() * 0.24) * this.tuning.upward_force;
      die.rigidBody.applyImpulse(
        {
          x: lateral,
          y: upward,
          z: forward + (Math.random() - 0.5) * biasStrength * 0.9 * this.tuning.launch_force,
        },
        true,
      );
      die.rigidBody.applyTorqueImpulse(
        {
          x: (5.6 + Math.random() * 6.8) * this.tuning.spin_force,
          y: (Math.random() - 0.5) * 3.2 * this.tuning.spin_force,
          z: (Math.random() - 0.5) * 7.4 * this.tuning.spin_force,
        },
        true,
      );
    }
  }

  resetDice() {
    this.finishRoll();

    for (const [index, die] of this.diceBodies.entries()) {
      const spread = index - (this.diceBodies.length - 1) / 2;
      die.rigidBody.setTranslation({ x: spread * 1.5, y: 1.15, z: 0 }, true);
      die.rigidBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      die.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      die.rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      die.rigidBody.sleep();
    }
  }

  getConfig() {
    return this.config;
  }

  getTuning() {
    return { ...this.tuning };
  }

  updateTuning(next: CheatTuning) {
    this.tuning = { ...next };
  }

  getDiceBodies() {
    return this.diceBodies;
  }

  getBoundsSize() {
    return ARENA_HALF_SIZE * 2;
  }

  getAverageSpeed() {
    if (this.diceBodies.length === 0) {
      return 0;
    }

    const total = this.diceBodies.reduce((sum, die) => {
      const velocity = die.rigidBody.linvel();
      return sum + Math.hypot(velocity.x, velocity.y, velocity.z);
    }, 0);

    return total / this.diceBodies.length;
  }

  isSettled() {
    return this.diceBodies.every((die) => {
      const linear = die.rigidBody.linvel();
      const angular = die.rigidBody.angvel();
      return Math.hypot(linear.x, linear.y, linear.z) < 0.08 && Math.hypot(angular.x, angular.y, angular.z) < 0.15;
    });
  }

  finishRoll() {
    this.cheatActive = false;
    this.currentBias = 0.5;
    for (const die of this.diceBodies) {
      die.targetValue = null;
      this.clearLoadedCenterOfMass(die);
      die.rigidBody.resetForces(false);
      die.rigidBody.resetTorques(false);
    }
  }

  private createArena() {
    if (!this.world) {
      throw new Error('Physics world not initialized');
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
      const collider: ColliderDesc = RAPIER.ColliderDesc.cuboid(wall.hx, WALL_HEIGHT / 2, wall.hz)
        .setRestitution(0.12)
        .setFriction(1.1);
      this.world.createCollider(collider, body);
    }
  }

  private createDiceBodies(kind: DiceKind, count: number) {
    if (!this.world) {
      throw new Error('Physics world not initialized');
    }

    const definition = DICE_DEFINITIONS[kind];
    for (let index = 0; index < count; index += 1) {
      const spread = index - (count - 1) / 2;
      const rigidBody = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(spread * 1.5, 1.15, 0)
          .setCanSleep(true)
          .setCcdEnabled(true)
          .setLinearDamping(0.55)
          .setAngularDamping(0.45),
      );

      const collider = this.createDieCollider(kind, definition.size)
        .setDensity(1.1)
        .setRestitution(0.08)
        .setFriction(1.15);

      this.world.createCollider(collider, rigidBody);
      rigidBody.sleep();

      this.diceBodies.push({
        id: `${kind}-${index + 1}`,
        kind,
        rigidBody,
        size: definition.size,
        targetValue: null,
      });
    }
  }

  private applyCheatAssist() {
    if (!this.cheatActive) {
      return;
    }

    const biasStrength = Math.abs(this.currentBias - 0.5) * 2;
    if (biasStrength < 0.12) {
      return;
    }

    for (const die of this.diceBodies) {
      if (!die.targetValue) {
        continue;
      }

      // Treat the magnet as a per-frame assist, not a persistent accumulated force.
      die.rigidBody.resetForces(false);
      die.rigidBody.resetTorques(false);

      const linear = die.rigidBody.linvel();
      const angular = die.rigidBody.angvel();
      const linearSpeed = Math.hypot(linear.x, linear.y, linear.z);
      const angularSpeed = Math.hypot(angular.x, angular.y, angular.z);

      if (linearSpeed < 0.02 && angularSpeed < 0.02) {
        continue;
      }

      const bodyRotation = die.rigidBody.rotation();
      const orientation = new Quaternion(bodyRotation.x, bodyRotation.y, bodyRotation.z, bodyRotation.w).normalize();
      const magneticFace = this.getMagneticFaceNormal(die.targetValue);
      const localPoint = magneticFace.clone().multiplyScalar(die.size / 2);
      const worldPointOffset = localPoint.clone().applyQuaternion(orientation);
      const center = die.rigidBody.translation();
      const worldPoint = {
        x: center.x + worldPointOffset.x,
        y: center.y + worldPointOffset.y,
        z: center.z + worldPointOffset.z,
      };
      const floorDistance = worldPoint.y - FLOOR_Y;
      const currentDownFace = magneticFace.clone().applyQuaternion(orientation).normalize();
      const downAlignment = currentDownFace.dot(new Vector3(0, -1, 0));
      const activationDistance = die.size * 0.22;

      if (floorDistance > activationDistance || downAlignment < 0.45) {
        continue;
      }

      const activation = Math.max(0, 1 - floorDistance / activationDistance) * Math.max(0, (downAlignment - 0.35) / 0.65);
      const settlingBoost = linearSpeed < 0.85 && angularSpeed < 1.9 ? 2.2 : 1.15;
      const magneticForce = 34 * this.tuning.magnetic_force * biasStrength * activation * settlingBoost;

      die.rigidBody.addForceAtPoint(
        { x: 0, y: -magneticForce, z: 0 },
        worldPoint,
        true,
      );

      const targetDown = new Vector3(0, -1, 0);
      const correctiveTorque = new Vector3()
        .crossVectors(currentDownFace, targetDown)
        .multiplyScalar(14 * this.tuning.corrective_torque * biasStrength * activation);
      die.rigidBody.addTorque(
        { x: correctiveTorque.x, y: correctiveTorque.y, z: correctiveTorque.z },
        true,
      );

      // Secondary cheat method: as the target face approaches the floor,
      // gently kill excess spin and sideways drift so the die "settles naturally".
      if (activation > 0.2) {
        const damping = (0.16 + activation * biasStrength * 0.34) * this.tuning.settle_damping;
        die.rigidBody.setAngvel(
          {
            x: angular.x * (1 - damping),
            y: angular.y * (1 - damping),
            z: angular.z * (1 - damping),
          },
          true,
        );
        die.rigidBody.setLinvel(
          {
            x: linear.x * (1 - damping * 0.55),
            y: linear.y,
            z: linear.z * (1 - damping * 0.55),
          },
          true,
        );
      }

      // Final lock-in: once the target face is already near the floor and the die
      // is slowing down, strongly converge to the exact target orientation.
      if (
        activation > 0.55 / this.tuning.lock_in &&
        downAlignment > 0.72 &&
        linearSpeed < 0.95 &&
        angularSpeed < 2.1
      ) {
        const targetRotation = this.getTargetQuaternion(die.targetValue);
        die.rigidBody.setRotation(targetRotation, true);
        die.rigidBody.setAngvel(
          {
            x: angular.x * 0.18,
            y: angular.y * 0.18,
            z: angular.z * 0.18,
          },
          true,
        );
        die.rigidBody.setLinvel(
          {
            x: linear.x * 0.72,
            y: linear.y,
            z: linear.z * 0.72,
          },
          true,
        );
      }

      if (
        activation > 0.78 / this.tuning.lock_in &&
        downAlignment > 0.86 &&
        linearSpeed < 0.42 &&
        angularSpeed < 0.85
      ) {
        const targetRotation = this.getTargetQuaternion(die.targetValue);
        die.rigidBody.setRotation(targetRotation, true);
        die.rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        die.rigidBody.setLinvel(
          {
            x: linear.x * 0.35,
            y: linear.y,
            z: linear.z * 0.35,
          },
          true,
        );
      }
    }
  }

  private createDieCollider(kind: DiceKind, size: number) {
    void kind;
    return RAPIER.ColliderDesc.cuboid(size / 2, size / 2, size / 2);
  }

  private keepBodiesInsideArena() {
    const maxPlanar = ARENA_HALF_SIZE - 0.6;

    for (const die of this.diceBodies) {
      const position = die.rigidBody.translation();
      const velocity = die.rigidBody.linvel();
      let nextX = position.x;
      let nextZ = position.z;
      let velX = velocity.x;
      let velZ = velocity.z;
      let changed = false;

      if (position.x > maxPlanar) {
        nextX = maxPlanar;
        velX = Math.min(0, velocity.x) * 0.25;
        changed = true;
      } else if (position.x < -maxPlanar) {
        nextX = -maxPlanar;
        velX = Math.max(0, velocity.x) * 0.25;
        changed = true;
      }

      if (position.z > maxPlanar) {
        nextZ = maxPlanar;
        velZ = Math.min(0, velocity.z) * 0.25;
        changed = true;
      } else if (position.z < -maxPlanar) {
        nextZ = -maxPlanar;
        velZ = Math.max(0, velocity.z) * 0.25;
        changed = true;
      }

      const nextY = Math.min(position.y, CEILING_Y - die.size / 2);
      if (nextY !== position.y) {
        changed = true;
      }

      if (changed) {
        die.rigidBody.setTranslation({ x: nextX, y: nextY, z: nextZ }, true);
        die.rigidBody.setLinvel({ x: velX, y: Math.min(0, velocity.y), z: velZ }, true);
      }

      if (
        Math.abs(position.x) > MAX_ESCAPE_DISTANCE ||
        Math.abs(position.z) > MAX_ESCAPE_DISTANCE ||
        position.y < FLOOR_Y - 2
      ) {
        die.rigidBody.setTranslation({ x: 0, y: 1.6, z: 0 }, true);
        die.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        die.rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        die.rigidBody.wakeUp();
      }
    }
  }

  private getMagneticFaceNormal(targetValue: number) {
    const targetFace = getFaceMarks('d6').find((face) => face.value === targetValue) ?? getFaceMarks('d6')[0];
    return targetFace.normal.clone().multiplyScalar(-1).normalize();
  }

  private getTargetQuaternion(targetValue: number) {
    const targetFace = getFaceMarks('d6').find((face) => face.value === targetValue) ?? getFaceMarks('d6')[0];
    const rotation = new Quaternion().setFromUnitVectors(
      targetFace.normal.clone().normalize(),
      new Vector3(0, 1, 0),
    );
    return { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w };
  }

  private getBiasedStartQuaternion(targetValue: number, biasStrength: number) {
    const random = new Quaternion();
    const seed = this.randomQuaternion();
    random.set(seed.x, seed.y, seed.z, seed.w).normalize();

    const targetFace = getFaceMarks('d6').find((face) => face.value === targetValue) ?? getFaceMarks('d6')[0];
    const target = new Quaternion().setFromUnitVectors(
      targetFace.normal.clone().normalize(),
      new Vector3(0, 1, 0),
    );
    const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.random() * Math.PI * 2);
    target.premultiply(yaw);

    const blend = 0.18 + biasStrength * 0.34;
    random.slerp(target, blend);
    return { x: random.x, y: random.y, z: random.z, w: random.w };
  }

  private applyLoadedCenterOfMass(die: DiceBody, targetValue: number, biasStrength: number) {
    const magneticFace = this.getMagneticFaceNormal(targetValue);
    const centerOffset = magneticFace.multiplyScalar(die.size * (0.2 + biasStrength * 0.3) * this.tuning.com_offset);
    die.rigidBody.setAdditionalMassProperties(
      (0.9 + biasStrength * 1.9) * this.tuning.extra_mass,
      { x: centerOffset.x, y: centerOffset.y, z: centerOffset.z },
      { x: 0.24, y: 0.24, z: 0.24 },
      IDENTITY_ROTATION,
      true,
    );
  }

  private clearLoadedCenterOfMass(die: DiceBody) {
    die.rigidBody.setAdditionalMassProperties(
      0,
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      IDENTITY_ROTATION,
      false,
    );
  }

  private randomQuaternion() {
    const u1 = Math.random();
    const u2 = Math.random();
    const u3 = Math.random();
    const sqrt1 = Math.sqrt(1 - u1);
    const sqrt2 = Math.sqrt(u1);

    const jitter = new Quaternion(
      sqrt1 * Math.sin(2 * Math.PI * u2),
      sqrt1 * Math.cos(2 * Math.PI * u2),
      sqrt2 * Math.sin(2 * Math.PI * u3),
      sqrt2 * Math.cos(2 * Math.PI * u3),
    );
    const twist = new Quaternion().setFromEuler(
      new Euler(
        (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 0.25,
        'XYZ',
      ),
    );
    jitter.multiply(twist);
    return { x: jitter.x, y: jitter.y, z: jitter.z, w: jitter.w };
  }
}
