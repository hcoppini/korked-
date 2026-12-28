interface PokiSDKLike {
  init?: () => Promise<unknown>;
  gameLoadingFinished?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  commercialBreak?: (beforeAd?: () => void) => Promise<void>;
  rewardedBreak?: () => Promise<boolean>;
  happyTime?: (intensity?: number) => void;
}

interface PokiWindow extends Window {
  PokiSDK?: PokiSDKLike;
}

/**
 * Safe singleton wrapper around window.PokiSDK.
 * Never throws when the SDK is absent, blocked by an adblocker, or running outside Poki.
 */
export class PokiService {
  private initPromise: Promise<void> | null = null;
  private loadingFinishedSent: boolean = false;
  private gameplayActive: boolean = false;
  private commercialBreakInProgress: boolean = false;
  private adBlocked: boolean = false;

  private getSdk(): PokiSDKLike | undefined {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const sdk = (window as PokiWindow).PokiSDK;
    if (!sdk || typeof sdk !== 'object') {
      return undefined;
    }
    return sdk;
  }

  public isSdkAvailable(): boolean {
    return this.getSdk() !== undefined;
  }

  public isGameplayActive(): boolean {
    return this.gameplayActive;
  }

  public isCommercialBreakInProgress(): boolean {
    return this.commercialBreakInProgress;
  }

  public isAdBlocked(): boolean {
    return this.adBlocked;
  }

  public canShowCommercialBreak(): boolean {
    const sdk = this.getSdk();
    if (!sdk || typeof sdk.commercialBreak !== 'function') {
      return false;
    }
    if (this.commercialBreakInProgress) {
      return false;
    }
    return true;
  }

  public init(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    const sdk = this.getSdk();
    if (!sdk || typeof sdk.init !== 'function') {
      this.initPromise = Promise.resolve();
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        await sdk.init?.();
        this.adBlocked = false;
      } catch {
        // Adblockers or local non-Poki environments may reject init(); continue safely.
        this.adBlocked = true;
      }
    })();

    return this.initPromise;
  }

  public gameLoadingFinished(): void {
    if (this.loadingFinishedSent) {
      return;
    }
    this.loadingFinishedSent = true;
    const sdk = this.getSdk();
    if (!sdk || typeof sdk.gameLoadingFinished !== 'function') {
      return;
    }
    try {
      sdk.gameLoadingFinished();
    } catch {
      // Ignore SDK errors when blocked or unavailable
    }
  }

  public gameplayStart(): void {
    if (this.gameplayActive) {
      return;
    }
    this.gameplayActive = true;
    const sdk = this.getSdk();
    if (!sdk || typeof sdk.gameplayStart !== 'function') {
      return;
    }
    try {
      sdk.gameplayStart();
    } catch {
      // Ignore SDK errors when blocked or unavailable
    }
  }

  public gameplayStop(): void {
    if (!this.gameplayActive) {
      return;
    }
    this.gameplayActive = false;
    const sdk = this.getSdk();
    if (!sdk || typeof sdk.gameplayStop !== 'function') {
      return;
    }
    try {
      sdk.gameplayStop();
    } catch {
      // Ignore SDK errors when blocked or unavailable
    }
  }

  public async commercialBreak(
    onPause?: () => void,
    onResume?: () => void
  ): Promise<void> {
    const sdk = this.getSdk();
    if (!sdk || typeof sdk.commercialBreak !== 'function') {
      return;
    }
    if (this.commercialBreakInProgress) {
      return;
    }

    this.commercialBreakInProgress = true;
    this.gameplayStop();
    let beforeAdInvoked = false;
    try {
      await sdk.commercialBreak(() => {
        beforeAdInvoked = true;
        onPause?.();
      });
    } catch {
      // Never throw on adblock or failed break
    } finally {
      this.commercialBreakInProgress = false;
      if (beforeAdInvoked) {
        onResume?.();
      }
    }
  }

  public happyTime(intensity?: number): void {
    const sdk = this.getSdk();
    if (!sdk || typeof sdk.happyTime !== 'function') {
      return;
    }
    try {
      if (intensity !== undefined && Number.isFinite(intensity)) {
        const clamped = Math.max(0, Math.min(1, intensity));
        sdk.happyTime(clamped);
      } else {
        sdk.happyTime();
      }
    } catch {
      // Ignore SDK errors when blocked or unavailable
    }
  }
}

export const pokiService = new PokiService();
