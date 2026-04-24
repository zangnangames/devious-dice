import { forceD6Value, getBiasLabel } from '../core/cheat';

type VolumeSource = 'mock' | 'native';

type HudApi = {
  element: HTMLDivElement;
  onRollHold(start: () => void, end: () => void): void;
  onReset(callback: () => void): void;
  onEnableShake(callback: () => void): void;
  onCheatToggle(callback: (enabled: boolean) => void): void;
  onVolumeInput(callback: (value: number) => void): void;
  setStatus(status: string): void;
  setResult(values: number[]): void;
  setShakeStatus(status: string): void;
  setPrepStatus(text: string): void;
  setRollDebug(info: { base: number; target: number; clipId: string }): void;
  setSettleDebug(info: { base: number; target: number; actual: number; visible: number; mappingApplied: boolean; clipId: string }): void;
  syncVolume(value: number, source: VolumeSource, meta?: { eventCount: number; lastRawValue: number | null }): void;
  syncCheat(enabled: boolean): void;
  isCheatEnabled(): boolean;
  showLanding(): void;
  hideLanding(): void;
};

const MIN_ACTIVE_VOLUME = 1 / 16;

function normalizedToRaw(normalized: number) {
  return Math.max(0, Math.min(1, normalized * (1 - MIN_ACTIVE_VOLUME) + MIN_ACTIVE_VOLUME));
}

function formatVolumeRange(face: number) {
  const lowerNorm = (face - 1.5) / 5;
  const upperNorm = (face - 0.5) / 5;
  const lowerRaw = face <= 1 ? 0 : normalizedToRaw(lowerNorm);
  const upperRaw = face >= 6 ? 1 : normalizedToRaw(upperNorm);
  return `${Math.round(lowerRaw * 100)}–${Math.round(upperRaw * 100)}%`;
}

export function createHud(): HudApi {
  const element = document.createElement('div');
  element.className = 'hud hud-minimal';

  const result = document.createElement('div');
  result.className = 'hud-result-banner';
  result.textContent = '';

  const landing = document.createElement('div');
  landing.className = 'hud-landing is-visible';
  landing.innerHTML = `
    <div class="hud-landing-mark">ZANGNAN</div>
    <div class="hud-landing-title">DICE</div>
  `;

  const controls = document.createElement('div');
  controls.className = 'hud-bottom-bar';

  const rollButton = document.createElement('button');
  rollButton.className = 'hud-roll-button';
  rollButton.textContent = 'Roll Dice';

  controls.append(rollButton);

  const debug = document.createElement('div');
  debug.className = 'hud-debug-panel';
  const debugVolume = document.createElement('div');
  debugVolume.className = 'hud-debug-row hud-debug-volume';
  const debugTarget = document.createElement('div');
  debugTarget.className = 'hud-debug-row hud-debug-target';
  const debugRange = document.createElement('div');
  debugRange.className = 'hud-debug-row hud-debug-range';
  const debugSource = document.createElement('div');
  debugSource.className = 'hud-debug-row hud-debug-source';
  const debugRoll = document.createElement('div');
  debugRoll.className = 'hud-debug-row hud-debug-roll';
  debugRoll.textContent = 'Last roll: —';
  const debugSettle = document.createElement('div');
  debugSettle.className = 'hud-debug-row hud-debug-settle';
  debugSettle.textContent = 'Settle: —';
  debug.append(debugVolume, debugTarget, debugRange, debugSource, debugRoll, debugSettle);

  element.append(landing, result, controls, debug);

  const hiddenPanel = document.createElement('div');
  hiddenPanel.className = 'hud-hidden-panel';

  const status = document.createElement('div');
  const prepStatus = document.createElement('div');
  const shakeStatus = document.createElement('div');
  const cheatInput = document.createElement('input');
  cheatInput.type = 'checkbox';
  cheatInput.checked = true;
  const volumeInput = document.createElement('input');
  volumeInput.type = 'range';
  volumeInput.min = '0';
  volumeInput.max = '100';
  volumeInput.step = '1';
  volumeInput.value = '50';
  const resetButton = document.createElement('button');
  const shakeButton = document.createElement('button');
  hiddenPanel.append(status, prepStatus, shakeStatus, cheatInput, volumeInput, resetButton, shakeButton);
  element.append(hiddenPanel);

  let lastMeta: { eventCount: number; lastRawValue: number | null } = {
    eventCount: 0,
    lastRawValue: null,
  };

  const renderVolume = (source: VolumeSource, meta?: { eventCount: number; lastRawValue: number | null }) => {
    if (meta) {
      lastMeta = meta;
    }
    const volume = Number(volumeInput.value) / 100;
    const forcedValue = forceD6Value(volume);
    volumeInput.disabled = source === 'native';
    status.textContent = `${getBiasLabel(volume)} | target ${forcedValue}`;
    debugVolume.textContent = `Volume ${Math.round(volume * 100)}%`;
    debugTarget.textContent = `Target face ${forcedValue}`;
    debugRange.textContent = `Face ${forcedValue} range ${formatVolumeRange(forcedValue)}`;
    const rawLabel = lastMeta.lastRawValue !== null ? lastMeta.lastRawValue.toFixed(3) : '—';
    debugSource.textContent = `Source: ${source} · events ${lastMeta.eventCount} · raw ${rawLabel}`;
  };

  renderVolume('mock');

  return {
    element,
    onRollHold(start, end) {
      let holding = false;

      const finish = () => {
        if (!holding) {
          return;
        }
        holding = false;
        rollButton.classList.remove('is-holding');
        end();
      };

      rollButton.addEventListener('pointerdown', (event) => {
        if (holding) {
          return;
        }
        event.preventDefault();
        holding = true;
        rollButton.classList.add('is-holding');
        rollButton.setPointerCapture(event.pointerId);
        start();
      });

      rollButton.addEventListener('pointerup', finish);
      rollButton.addEventListener('pointercancel', finish);
    },
    onReset(callback) {
      resetButton.addEventListener('click', callback);
    },
    onEnableShake(callback) {
      shakeButton.addEventListener('click', callback);
    },
    onCheatToggle(callback) {
      cheatInput.addEventListener('change', () => {
        renderVolume(volumeInput.disabled ? 'native' : 'mock');
        callback(cheatInput.checked);
      });
    },
    onVolumeInput(callback) {
      volumeInput.addEventListener('input', () => {
        renderVolume('mock');
        callback(Number(volumeInput.value) / 100);
      });
    },
    setStatus(value) {
      status.textContent = value;
    },
    setResult(values) {
      if (values.length === 0) {
        result.textContent = '';
        result.classList.remove('is-visible');
        return;
      }
      result.textContent = `${values.join(', ')}`;
      result.classList.add('is-visible');
    },
    setShakeStatus(value) {
      shakeStatus.textContent = value;
    },
    setPrepStatus(value) {
      prepStatus.textContent = value;
    },
    setRollDebug({ base, target, clipId }) {
      debugRoll.textContent = `Last roll: ${clipId} · base ${base} → target ${target}`;
    },
    setSettleDebug({ base, target, actual, visible, mappingApplied }) {
      const baseOk = actual === base ? 'OK' : `MISMATCH (expected ${base}, actual ${actual})`;
      const visibleOk = visible === target ? 'OK' : `MISMATCH (expected ${target}, visible ${visible})`;
      debugSettle.textContent = `Settle: phys ${baseOk} · remap ${mappingApplied ? 'on' : 'off'} · vis ${visibleOk}`;
    },
    syncVolume(value, source, meta) {
      volumeInput.value = String(Math.round(value * 100));
      renderVolume(source, meta);
    },
    syncCheat(enabled) {
      cheatInput.checked = enabled;
      renderVolume(volumeInput.disabled ? 'native' : 'mock');
    },
    isCheatEnabled() {
      return cheatInput.checked;
    },
    showLanding() {
      landing.classList.add('is-visible');
    },
    hideLanding() {
      landing.classList.remove('is-visible');
    },
  };
}
