import { getBiasLabel } from '../core/cheat';
import { clampDiceCount, type DiceConfig } from '../core/dice';
import { DEFAULT_CHEAT_TUNING, type CheatTuning } from '../physics/tuning';

type HudApi = {
  element: HTMLDivElement;
  onRoll(callback: () => void): void;
  onReset(callback: () => void): void;
  onConfigChange(callback: (config: DiceConfig) => void): void;
  onEnableShake(callback: () => void): void;
  onTuningChange(callback: (tuning: CheatTuning) => void): void;
  setStatus(status: string): void;
  setVelocity(value: number): void;
  setDiceCount(value: number): void;
  setResult(values: number[]): void;
  setShakeStatus(status: string): void;
  getVolumeBias(): number;
  syncConfig(config: DiceConfig): void;
  syncTuning(tuning: CheatTuning): void;
};

type SliderSpec = {
  key: keyof CheatTuning;
  label: string;
  min: number;
  max: number;
  step: number;
};

const TUNING_SPECS: SliderSpec[] = [
  { key: 'drop_height', label: 'Drop Height', min: 2, max: 8, step: 0.1 },
  { key: 'launch_force', label: 'Launch Force', min: 0.2, max: 3, step: 0.05 },
  { key: 'spin_force', label: 'Spin Force', min: 0.2, max: 3, step: 0.05 },
  { key: 'upward_force', label: 'Upward Force', min: 0, max: 3, step: 0.05 },
  { key: 'com_offset', label: 'CoM Offset', min: 0, max: 3, step: 0.05 },
  { key: 'extra_mass', label: 'Extra Mass', min: 0, max: 3, step: 0.05 },
  { key: 'magnetic_force', label: 'Mag Force', min: 0, max: 3, step: 0.05 },
  { key: 'corrective_torque', label: 'Torque', min: 0, max: 3, step: 0.05 },
  { key: 'settle_damping', label: 'Damping', min: 0, max: 3, step: 0.05 },
  { key: 'lock_in', label: 'Lock In', min: 0.2, max: 3, step: 0.05 },
];

export function createHud(): HudApi {
  const element = document.createElement('div');
  element.className = 'hud';

  const title = document.createElement('div');
  title.className = 'hud-title';
  title.textContent = 'Dice Simulator';

  const subtitle = document.createElement('div');
  subtitle.className = 'hud-subtitle';
  subtitle.textContent = 'Three.js + Rapier prototype';

  const status = document.createElement('div');
  status.className = 'hud-status';
  status.textContent = 'Status: Booting';

  const stats = document.createElement('div');
  stats.className = 'hud-stats';
  stats.textContent = 'Dice: 0 | Avg speed: 0.00';

  const result = document.createElement('div');
  result.className = 'hud-result';
  result.textContent = 'Result: -';

  const shakeStatus = document.createElement('div');
  shakeStatus.className = 'hud-shake';
  shakeStatus.textContent = 'Shake: idle';

  const settings = document.createElement('div');
  settings.className = 'hud-settings';

  const fixedKind = document.createElement('div');
  fixedKind.className = 'hud-fixed-kind';
  fixedKind.textContent = 'Die: D6';

  const countLabel = document.createElement('label');
  countLabel.className = 'hud-field';
  countLabel.textContent = 'Count';
  const countInput = document.createElement('input');
  countInput.className = 'hud-range';
  countInput.type = 'range';
  countInput.min = '1';
  countInput.max = '5';
  countInput.step = '1';
  countInput.value = '2';
  const countValue = document.createElement('span');
  countValue.className = 'hud-count';
  countValue.textContent = '2';
  countLabel.append(countInput, countValue);

  const volumeLabel = document.createElement('label');
  volumeLabel.className = 'hud-field';
  volumeLabel.textContent = 'Mock Volume';
  const volumeInput = document.createElement('input');
  volumeInput.className = 'hud-range';
  volumeInput.type = 'range';
  volumeInput.min = '0';
  volumeInput.max = '100';
  volumeInput.step = '1';
  volumeInput.value = '50';
  const volumeValue = document.createElement('span');
  volumeValue.className = 'hud-count';
  volumeValue.textContent = '50% · Fair';
  volumeLabel.append(volumeInput, volumeValue);

  const tuningTitle = document.createElement('div');
  tuningTitle.className = 'hud-fixed-kind';
  tuningTitle.textContent = 'Cheat Tuning';

  const tuningWrap = document.createElement('div');
  tuningWrap.className = 'hud-tuning';

  const tuningInputs = new Map<keyof CheatTuning, HTMLInputElement>();
  const tuningValues = new Map<keyof CheatTuning, HTMLSpanElement>();

  for (const spec of TUNING_SPECS) {
    const label = document.createElement('label');
    label.className = 'hud-field';
    label.textContent = spec.label;

    const input = document.createElement('input');
    input.className = 'hud-range';
    input.type = 'range';
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.value = String(DEFAULT_CHEAT_TUNING[spec.key]);

    const value = document.createElement('span');
    value.className = 'hud-count';
    value.textContent = String(DEFAULT_CHEAT_TUNING[spec.key]);

    tuningInputs.set(spec.key, input);
    tuningValues.set(spec.key, value);
    label.append(input, value);
    tuningWrap.append(label);
  }

  settings.append(fixedKind, countLabel, volumeLabel, tuningTitle, tuningWrap);

  const controls = document.createElement('div');
  controls.className = 'hud-controls';

  const rollButton = document.createElement('button');
  rollButton.className = 'hud-button hud-button-primary';
  rollButton.textContent = 'Roll Dice';

  const resetButton = document.createElement('button');
  resetButton.className = 'hud-button';
  resetButton.textContent = 'Reset';

  const shakeButton = document.createElement('button');
  shakeButton.className = 'hud-button';
  shakeButton.textContent = 'Enable Shake';

  controls.append(rollButton, resetButton, shakeButton);
  element.append(title, subtitle, status, stats, result, shakeStatus, settings, controls);

  let currentDiceCount = 0;
  let currentVelocity = 0;

  const renderStats = () => {
    stats.textContent = `Dice: ${currentDiceCount} | Avg speed: ${currentVelocity.toFixed(2)}`;
  };

  const renderVolume = () => {
    const volume = Number(volumeInput.value) / 100;
    volumeValue.textContent = `${volumeInput.value}% · ${getBiasLabel(volume)}`;
  };

  const getTuning = (): CheatTuning => ({
    drop_height: Number(tuningInputs.get('drop_height')?.value ?? DEFAULT_CHEAT_TUNING.drop_height),
    launch_force: Number(tuningInputs.get('launch_force')?.value ?? DEFAULT_CHEAT_TUNING.launch_force),
    spin_force: Number(tuningInputs.get('spin_force')?.value ?? DEFAULT_CHEAT_TUNING.spin_force),
    upward_force: Number(tuningInputs.get('upward_force')?.value ?? DEFAULT_CHEAT_TUNING.upward_force),
    com_offset: Number(tuningInputs.get('com_offset')?.value ?? DEFAULT_CHEAT_TUNING.com_offset),
    extra_mass: Number(tuningInputs.get('extra_mass')?.value ?? DEFAULT_CHEAT_TUNING.extra_mass),
    magnetic_force: Number(tuningInputs.get('magnetic_force')?.value ?? DEFAULT_CHEAT_TUNING.magnetic_force),
    corrective_torque: Number(tuningInputs.get('corrective_torque')?.value ?? DEFAULT_CHEAT_TUNING.corrective_torque),
    settle_damping: Number(tuningInputs.get('settle_damping')?.value ?? DEFAULT_CHEAT_TUNING.settle_damping),
    lock_in: Number(tuningInputs.get('lock_in')?.value ?? DEFAULT_CHEAT_TUNING.lock_in),
  });

  const renderTuning = () => {
    for (const spec of TUNING_SPECS) {
      const input = tuningInputs.get(spec.key);
      const value = tuningValues.get(spec.key);
      if (input && value) {
        value.textContent = Number(input.value).toFixed(spec.step < 1 ? 2 : 0);
      }
    }
  };

  const emitConfig = (callback: (config: DiceConfig) => void) => {
    callback({
      kind: 'd6',
      count: clampDiceCount(Number(countInput.value)),
    });
  };

  renderVolume();
  renderTuning();

  return {
    element,
    onRoll(callback) {
      rollButton.addEventListener('click', callback);
    },
    onReset(callback) {
      resetButton.addEventListener('click', callback);
    },
    onConfigChange(callback) {
      const handle = () => {
        countValue.textContent = countInput.value;
        emitConfig(callback);
      };
      countInput.addEventListener('input', handle);
      volumeInput.addEventListener('input', renderVolume);
    },
    onEnableShake(callback) {
      shakeButton.addEventListener('click', callback);
    },
    onTuningChange(callback) {
      const handle = () => {
        renderTuning();
        callback(getTuning());
      };
      for (const input of tuningInputs.values()) {
        input.addEventListener('input', handle);
      }
    },
    setStatus(value) {
      status.textContent = `Status: ${value}`;
    },
    setVelocity(value) {
      currentVelocity = value;
      renderStats();
    },
    setDiceCount(value) {
      currentDiceCount = value;
      renderStats();
    },
    setResult(values) {
      if (values.length === 0) {
        result.textContent = 'Result: -';
        return;
      }
      const total = values.reduce((sum, entry) => sum + entry, 0);
      result.textContent = `Result: ${values.join(', ')} | Sum ${total}`;
    },
    setShakeStatus(value) {
      shakeStatus.textContent = `Shake: ${value}`;
    },
    getVolumeBias() {
      return Number(volumeInput.value) / 100;
    },
    syncConfig(config) {
      countInput.value = String(config.count);
      countValue.textContent = String(config.count);
      renderVolume();
    },
    syncTuning(tuning) {
      for (const spec of TUNING_SPECS) {
        const input = tuningInputs.get(spec.key);
        if (input) {
          input.value = String(tuning[spec.key]);
        }
      }
      renderTuning();
    },
  };
}
