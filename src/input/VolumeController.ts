type VolumeSource = 'mock' | 'native';

type VolumeSnapshot = {
  value: number;
  source: VolumeSource;
  eventCount: number;
  lastRawValue: number | null;
};

type VolumeListener = (snapshot: VolumeSnapshot) => void;

const VOLUME_EVENT_NAME = 'dice-volume-change';

export class VolumeController {
  private value = 0.5;
  private source: VolumeSource = 'mock';
  private listeners = new Set<VolumeListener>();
  private attached = false;
  private eventCount = 0;
  private lastRawValue: number | null = null;

  async initialize() {
    if (this.attached) {
      return;
    }

    window.addEventListener(VOLUME_EVENT_NAME, this.handleNativeVolume as EventListener);
    this.attached = true;
    await this.syncFromNativeBridge();
  }

  dispose() {
    if (!this.attached) {
      return;
    }

    window.removeEventListener(VOLUME_EVENT_NAME, this.handleNativeVolume as EventListener);
    this.attached = false;
  }

  onChange(listener: VolumeListener) {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  setMockVolume(value: number) {
    if (this.source !== 'mock') {
      return;
    }
    this.value = clamp01(value);
    this.emit();
  }

  getValue() {
    return this.value;
  }

  getSource() {
    return this.source;
  }

  private readonly handleNativeVolume = (event: Event) => {
    const customEvent = event as CustomEvent<{ volume?: number }>;
    const nextValue = customEvent.detail?.volume;
    this.eventCount += 1;
    if (typeof nextValue !== 'number') {
      this.emit();
      return;
    }

    this.lastRawValue = nextValue;
    this.source = 'native';
    this.value = clamp01(nextValue);
    this.emit();
  };

  private async syncFromNativeBridge() {
    const bridge = window.DiceVolumeBridge;
    if (!bridge?.getVolume) {
      this.emit();
      return;
    }

    try {
      const nextValue = await bridge.getVolume();
      if (typeof nextValue === 'number') {
        this.source = 'native';
        this.value = clamp01(nextValue);
        this.lastRawValue = nextValue;
      }
    } catch {
      this.source = 'mock';
    }

    this.emit();
  }

  private snapshot(): VolumeSnapshot {
    return {
      value: this.value,
      source: this.source,
      eventCount: this.eventCount,
      lastRawValue: this.lastRawValue,
    };
  }

  private emit() {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}
