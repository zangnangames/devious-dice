import { ShakeController } from '../input/ShakeController';
import { resolveDiceValue } from '../core/resultResolver';
import { createHud } from '../ui/createHud';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { SceneView } from '../render/SceneView';

type AppPhase = 'ready' | 'rolling' | 'settled';

export class DiceApp {
  private readonly hud = createHud();
  private readonly physics = new PhysicsWorld();
  private readonly sceneView = new SceneView();
  private readonly shakeController = new ShakeController({
    onShake: () => this.triggerRoll('Shake roll'),
    onStatusChange: (status) => this.hud.setShakeStatus(status),
  });
  private lastFrameTime = 0;
  private animationFrame = 0;
  private phase: AppPhase = 'ready';

  constructor(private readonly root: HTMLDivElement) {}

  async mount() {
    this.root.innerHTML = '';
    this.root.append(this.sceneView.canvas, this.hud.element);

    await this.physics.initialize();
    this.sceneView.initialize();
    this.sceneView.setSceneBounds(this.physics.getBoundsSize());
    this.sceneView.attachBodies(this.physics.getDiceBodies());
    this.hud.syncConfig(this.physics.getConfig());
    this.hud.syncTuning(this.physics.getTuning());
    this.hud.setDiceCount(this.physics.getDiceBodies().length);

    this.hud.onConfigChange((config) => {
      this.physics.rebuildDice(config);
      this.sceneView.attachBodies(this.physics.getDiceBodies());
      this.hud.setDiceCount(this.physics.getDiceBodies().length);
      this.hud.setResult([]);
      this.phase = 'ready';
      this.hud.setStatus('Ready');
    });

    this.hud.onRoll(() => this.triggerRoll('Rolling...'));

    this.hud.onReset(() => {
      this.physics.resetDice();
      this.phase = 'ready';
      this.hud.setResult([]);
      this.hud.setStatus('Ready');
    });

    this.hud.onEnableShake(async () => {
      await this.shakeController.enable();
    });

    this.hud.onTuningChange((tuning) => {
      this.physics.updateTuning(tuning);
    });

    window.addEventListener('resize', this.handleResize);
    this.handleResize();
    this.hud.setStatus('Ready');
    this.hud.setShakeStatus('idle');
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  private readonly handleResize = () => {
    this.sceneView.resize(window.innerWidth, window.innerHeight);
  };

  private readonly animate = (time: number) => {
    const deltaSeconds = this.lastFrameTime === 0 ? 1 / 60 : Math.min((time - this.lastFrameTime) / 1000, 1 / 20);
    this.lastFrameTime = time;

    this.physics.step(deltaSeconds);
    this.sceneView.syncFromPhysics();
    this.sceneView.render();
    this.hud.setVelocity(this.physics.getAverageSpeed());

    if (this.phase === 'rolling' && this.physics.isSettled()) {
      const results = this.physics.getDiceBodies().map((die) =>
        resolveDiceValue(die.kind, die.rigidBody.rotation()),
      );
      this.physics.finishRoll();
      this.hud.setResult(results);
      this.hud.setStatus('Settled');
      this.phase = 'settled';
    }

    this.animationFrame = requestAnimationFrame(this.animate);
  };

  dispose() {
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener('resize', this.handleResize);
    this.shakeController.dispose();
    this.sceneView.dispose();
  }

  private triggerRoll(status: string) {
    if (this.phase === 'rolling') {
      return;
    }

    this.physics.rollDice(this.hud.getVolumeBias());
    this.phase = 'rolling';
    this.hud.setResult([]);
    this.hud.setStatus(status);
  }
}
