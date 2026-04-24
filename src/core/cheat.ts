const MIN_ACTIVE_VOLUME = 1 / 16;

export function getBiasLabel(volume: number) {
  return `Forced ${forceD6Value(volume)}`;
}

export function forceD6Value(volume: number) {
  const normalized = normalizeCheatVolume(volume);
  return Math.max(1, Math.min(6, Math.round(normalized * 5 + 1)));
}

export function isCheatEnabledForVolume(volume: number) {
  return Math.max(0, Math.min(1, volume)) > 0;
}

export function normalizeCheatVolume(volume: number) {
  const clamped = Math.max(0, Math.min(1, volume));
  if (clamped <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(1, (clamped - MIN_ACTIVE_VOLUME) / (1 - MIN_ACTIVE_VOLUME)));
}
