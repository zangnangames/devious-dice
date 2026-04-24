export {};

declare global {
  interface Window {
    __setDiceBootStatus?: (text: string) => void;
  }
}

window.__setDiceBootStatus?.('bootstrap module loaded');

try {
  await import('./main');
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  window.__setDiceBootStatus?.(`Bootstrap import failed: ${message}`);
  console.error(error);
}
