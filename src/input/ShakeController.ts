type ShakeStatus = 'unsupported' | 'idle' | 'ready' | 'denied';

type ShakeOptions = {
  onShake: () => void;
  onStatusChange: (status: ShakeStatus) => void;
};

const SHAKE_THRESHOLD = 19;
const SHAKE_COOLDOWN_MS = 1100;

export class ShakeController {
  private readonly options: ShakeOptions;
  private lastMagnitude = 0;
  private lastShakeAt = 0;
  private attached = false;

  constructor(options: ShakeOptions) {
    this.options = options;
  }

  async enable() {
    if (typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined') {
      this.options.onStatusChange('unsupported');
      return;
    }

    const permissionEvent = DeviceMotionEvent as typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof permissionEvent.requestPermission === 'function') {
      const state = await permissionEvent.requestPermission();
      if (state !== 'granted') {
        this.options.onStatusChange('denied');
        return;
      }
    }

    if (!this.attached) {
      window.addEventListener('devicemotion', this.handleMotion);
      this.attached = true;
    }

    this.options.onStatusChange('ready');
  }

  dispose() {
    if (this.attached) {
      window.removeEventListener('devicemotion', this.handleMotion);
      this.attached = false;
    }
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
    if (delta > SHAKE_THRESHOLD && now - this.lastShakeAt > SHAKE_COOLDOWN_MS) {
      this.lastShakeAt = now;
      this.options.onShake();
    }
  };
}
