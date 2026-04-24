export type ShakeStatus = 'unsupported' | 'idle' | 'ready' | 'denied' | 'cooldown' | 'rolling';

type ShakeOptions = {
  onShake: () => void;
  onStatusChange: (status: ShakeStatus, detail?: string) => void;
  canTriggerShake?: () => boolean;
};

const SHAKE_THRESHOLD = 19;
const SHAKE_COOLDOWN_MS = 1100;

export class ShakeController {
  private readonly options: ShakeOptions;
  private lastMagnitude = 0;
  private lastShakeAt = 0;
  private nativeAttached = false;
  private motionAttached = false;
  private cooldownTimer: number | null = null;
  private status: ShakeStatus = 'idle';

  constructor(options: ShakeOptions) {
    this.options = options;
  }

  async enable() {
    if (typeof window === 'undefined') {
      this.options.onStatusChange('unsupported');
      this.status = 'unsupported';
      return;
    }

    if (!this.nativeAttached) {
      window.addEventListener('dice-shake', this.handleNativeShake as EventListener);
      this.nativeAttached = true;
    }

    if (window.__diceNativeShake) {
      this.status = 'ready';
      this.options.onStatusChange('ready', 'Native shake armed');
      return;
    }

    if (typeof DeviceMotionEvent === 'undefined') {
      this.options.onStatusChange('unsupported');
      this.status = 'unsupported';
      return;
    }

    const permissionEvent = DeviceMotionEvent as typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof permissionEvent.requestPermission === 'function') {
      const state = await permissionEvent.requestPermission();
      if (state !== 'granted') {
        this.status = 'denied';
        this.options.onStatusChange('denied');
        return;
      }
    }

    if (!this.motionAttached) {
      window.addEventListener('devicemotion', this.handleMotion);
      this.motionAttached = true;
    }

    this.status = 'ready';
    this.options.onStatusChange('ready', 'Shake armed');
  }

  dispose() {
    if (this.cooldownTimer !== null) {
      window.clearTimeout(this.cooldownTimer);
      this.cooldownTimer = null;
    }
    if (this.nativeAttached) {
      window.removeEventListener('dice-shake', this.handleNativeShake as EventListener);
      this.nativeAttached = false;
    }
    if (this.motionAttached) {
      window.removeEventListener('devicemotion', this.handleMotion);
      this.motionAttached = false;
    }
  }

  setRolling(active: boolean) {
    if (this.status === 'unsupported' || this.status === 'denied' || (!this.nativeAttached && !this.motionAttached)) {
      return;
    }

    if (active) {
      this.status = 'rolling';
      this.options.onStatusChange('rolling', 'Ignored while dice are rolling');
      return;
    }

    if (Date.now() - this.lastShakeAt < SHAKE_COOLDOWN_MS) {
      this.startCooldown();
      return;
    }

    this.status = 'ready';
    this.options.onStatusChange('ready', 'Shake armed');
  }

  private readonly handleMotion = (event: DeviceMotionEvent) => {
    const acceleration = event.accelerationIncludingGravity;
    if (!acceleration) {
      return;
    }

    const magnitude = Math.hypot(acceleration.x ?? 0, acceleration.y ?? 0, acceleration.z ?? 0);
    const delta = Math.abs(magnitude - this.lastMagnitude);
    this.lastMagnitude = magnitude;

    const now = Date.now();
    if (delta <= SHAKE_THRESHOLD) {
      return;
    }

    if (this.options.canTriggerShake && !this.options.canTriggerShake()) {
      this.status = 'rolling';
      this.options.onStatusChange('rolling', 'Ignored while dice are rolling');
      return;
    }

    if (now - this.lastShakeAt > SHAKE_COOLDOWN_MS) {
      this.lastShakeAt = now;
      this.startCooldown();
      this.options.onShake();
    }
  };

  private readonly handleNativeShake = () => {
    const now = Date.now();
    if (this.options.canTriggerShake && !this.options.canTriggerShake()) {
      this.status = 'rolling';
      this.options.onStatusChange('rolling', 'Ignored while dice are rolling');
      return;
    }

    if (now - this.lastShakeAt > SHAKE_COOLDOWN_MS) {
      this.lastShakeAt = now;
      this.startCooldown();
      this.options.onShake();
    }
  };

  private startCooldown() {
    if (this.cooldownTimer !== null) {
      window.clearTimeout(this.cooldownTimer);
    }

    const tick = () => {
      const remainingMs = Math.max(0, SHAKE_COOLDOWN_MS - (Date.now() - this.lastShakeAt));
      if (remainingMs <= 0) {
        this.cooldownTimer = null;
        if (this.status !== 'rolling') {
          this.status = 'ready';
          this.options.onStatusChange('ready', 'Shake armed');
        }
        return;
      }

      const seconds = (remainingMs / 1000).toFixed(1);
      this.status = 'cooldown';
      this.options.onStatusChange('cooldown', `Cooldown ${seconds}s`);
      this.cooldownTimer = window.setTimeout(tick, 120);
    };

    tick();
  }
}
