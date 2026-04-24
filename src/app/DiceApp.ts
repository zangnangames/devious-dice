import { forceD6Value, isCheatEnabledForVolume } from '../core/cheat';
import { ShakeController } from '../input/ShakeController';
import { VolumeController } from '../input/VolumeController';
import { FaceRemapRollPlayer } from '../remap/FaceRemapRollPlayer';
import { PrerollSimulator } from '../remap/PrerollSimulator';
import { createHud } from '../ui/createHud';

type AppPhase = 'booting' | 'ready' | 'charging' | 'rolling';
const CHEAT_EVENT_NAME = 'dice-cheat-change';

export class DiceApp {
  private readonly hud = createHud();
  private readonly simulator = new PrerollSimulator();
  private readonly volumeController = new VolumeController();
  private readonly player = new FaceRemapRollPlayer({
    onRollStart: ({ baseTopValue, targetValue, clipId }) => {
      this.hud.setPrepStatus(`Used hidden clip ${clipId}. Physical settle ${baseTopValue} -> visible target ${targetValue}.`);
      this.hud.setRollDebug({ base: baseTopValue, target: targetValue, clipId });
    },
    onSettle: ({ actualPhysicalFace, visibleValue, mappingApplied, targetValue, baseTopValue, clipId }) => {
      this.hud.setSettleDebug({
        base: baseTopValue,
        target: targetValue,
        actual: actualPhysicalFace,
        visible: visibleValue,
        mappingApplied,
        clipId,
      });
    },
  });
  private readonly shakeController = new ShakeController({
    onShake: () => {
      void this.triggerRoll('Shake roll');
    },
    onStatusChange: (status, detail) => this.hud.setShakeStatus(detail ? `${status} · ${detail}` : status),
    canTriggerShake: () => this.phase === 'ready',
  });
  private unsubscribeState: (() => void) | null = null;
  private unsubscribeVolume: (() => void) | null = null;
  private settleTimer: number | null = null;
  private phase: AppPhase = 'booting';
  private cheatEnabled = true;

  constructor(private readonly root: HTMLDivElement) {}

  async mount() {
    this.root.innerHTML = '';
    this.root.append(this.player.canvas, this.hud.element);

    this.player.mount();
    this.player.reset();
    this.hud.showLanding();

    this.unsubscribeState = this.simulator.onStateChange((snapshot) => {
      if (snapshot.ready && snapshot.nextId) {
        const suffix = snapshot.preparing ? ' Next hidden roll is already being refilled.' : '';
        this.hud.setPrepStatus(`Next hidden roll ready: ${snapshot.nextId}.${suffix}`);
        return;
      }

      this.hud.setPrepStatus(snapshot.preparing ? 'Preparing next hidden roll...' : 'Hidden roll queue is empty.');
    });
    this.unsubscribeVolume = this.volumeController.onChange(({ value, source, eventCount, lastRawValue }) => {
      this.hud.syncVolume(value, source, { eventCount, lastRawValue });
      if (source === 'native' && !isCheatEnabledForVolume(value)) {
        this.cheatEnabled = false;
        this.hud.syncCheat(false);
      }
    });

    this.hud.onRollHold(() => {
      if (this.phase !== 'ready') {
        return;
      }
      this.phase = 'charging';
      this.hud.setResult([]);
      this.hud.setStatus('Hold to spin');
      this.player.startHoldSpin();
    }, () => {
      if (this.phase !== 'charging') {
        return;
      }
      void this.triggerRoll('Rolling...');
    });

    this.hud.onReset(() => {
      this.clearSettleTimer();
      this.phase = 'ready';
      this.shakeController.setRolling(false);
      this.player.reset();
      this.hud.setResult([]);
      this.hud.setStatus('Ready');
    });

    this.hud.onEnableShake(async () => {
      await this.shakeController.enable();
    });

    this.hud.onCheatToggle((enabled) => {
      this.cheatEnabled = enabled;
    });

    this.hud.onVolumeInput((value) => {
      this.volumeController.setMockVolume(value);
    });

    window.addEventListener('resize', this.handleResize);
    window.addEventListener(CHEAT_EVENT_NAME, this.handleNativeCheat as EventListener);
    this.handleResize();
    this.hud.setStatus('Loading');
    this.hud.setShakeStatus('idle');

    const introPromise = this.player.playIntro();
    await Promise.all([
      this.volumeController.initialize(),
      this.simulator.initialize().then(() => this.simulator.prime()),
      introPromise,
    ]);

    this.phase = 'ready';
    this.hud.hideLanding();
    this.hud.setStatus('Ready');
  }

  dispose() {
    this.clearSettleTimer();
    this.unsubscribeState?.();
    this.unsubscribeVolume?.();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener(CHEAT_EVENT_NAME, this.handleNativeCheat as EventListener);
    this.shakeController.dispose();
    this.volumeController.dispose();
    this.player.dispose();
  }

  private readonly handleResize = () => {
    this.player.resize(window.innerWidth, window.innerHeight);
  };

  private readonly handleNativeCheat = (event: Event) => {
    const customEvent = event as CustomEvent<{ enabled?: boolean }>;
    const enabled = customEvent.detail?.enabled;
    if (typeof enabled !== 'boolean') {
      return;
    }

    const nextEnabled = enabled && isCheatEnabledForVolume(this.volumeController.getValue());
    this.cheatEnabled = nextEnabled;
    this.hud.syncCheat(nextEnabled);
  };

  private async triggerRoll(status: string) {
    if (this.phase === 'rolling' || this.phase === 'booting') {
      return;
    }

    this.phase = 'rolling';
    this.shakeController.setRolling(true);
    this.clearSettleTimer();
    this.hud.setResult([]);
    this.hud.setStatus(status);

    const clip = await this.simulator.consumePreparedClip();
    const volume = this.volumeController.getValue();
    const shouldCheat = this.cheatEnabled && isCheatEnabledForVolume(volume);
    const targetValue = shouldCheat ? forceD6Value(volume) : clip.settledFace;
    const duration = this.player.play(clip, targetValue);
    this.settleTimer = window.setTimeout(() => {
      this.hud.setResult([targetValue]);
      this.hud.setStatus('Settled');
      this.phase = 'ready';
      this.shakeController.setRolling(false);
      this.settleTimer = null;
    }, duration + 40);
  }

  private clearSettleTimer() {
    if (this.settleTimer !== null) {
      window.clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
  }
}
