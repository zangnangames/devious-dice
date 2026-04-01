export function getBiasLabel(volume: number) {
  return `Forced ${forceD6Value(volume)}`;
}

export function forceD6Value(volume: number) {
  const normalized = Math.max(0, Math.min(1, volume));
  return Math.max(1, Math.min(6, Math.round(normalized * 5 + 1)));
}
