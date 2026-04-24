export {};

declare global {
  interface Window {
    DiceVolumeBridge?: {
      getVolume?: () => number | Promise<number>;
    };
    DiceCheatBridge?: {
      getEnabled?: () => boolean | Promise<boolean>;
    };
    __diceNativeShake?: boolean;
  }
}
