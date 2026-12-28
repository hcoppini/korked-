import { pokiService } from '../poki/PokiService.js';

export type RewardedAdProvider = 'poki' | 'crazygames' | 'adsense' | 'dev_sim' | 'none';

export interface RewardedAdResult {
  rewarded: boolean;
  provider: RewardedAdProvider;
}

export interface RewardedAdCallbacks {
  onPauseAudio?: () => void;
  onResumeAudio?: () => void;
}

interface PokiSDKLike {
  rewardedBreak?: () => Promise<boolean>;
}

interface CrazyGamesAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (_error?: unknown) => void;
}

interface CrazyGamesSDKLike {
  SDK?: {
    ad?: {
      requestAd?: (adType: 'rewarded' | 'midgame', callbacks: CrazyGamesAdCallbacks) => void;
    };
  };
}

interface AdBreakPlacementInfo {
  breakStatus?: string;
}

interface AdBreakConfig {
  type: 'reward' | 'start' | 'pause' | 'next' | 'browse';
  name?: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward?: (showAdFn: () => void) => void;
  adDismissed?: () => void;
  adViewed?: () => void;
  adBreakDone?: (placementInfo?: AdBreakPlacementInfo) => void;
}

interface H5PortalWindow extends Window {
  PokiSDK?: PokiSDKLike;
  CrazyGames?: CrazyGamesSDKLike;
  adBreak?: (config: AdBreakConfig) => void;
}

const DEV_SIM_DURATION_MS = 2000;
const DEV_SIM_TICK_MS = 50;
const DEV_SIM_OVERLAY_ID = 'rewarded-ad-sim-overlay';

/**
 * Portal-agnostic rewarded-ad service supporting Poki, CrazyGames,
 * Google AdSense H5 Games Placement API, and a non-blocking local dev simulator.
 */
export class RewardedAdService {
  private inProgress: boolean = false;

  public isAdInProgress(): boolean {
    return this.inProgress;
  }

  public detectProvider(): RewardedAdProvider {
    if (typeof window === 'undefined') {
      return import.meta.env.DEV ? 'dev_sim' : 'none';
    }
    const portalWin = window as H5PortalWindow;
    if (
      typeof portalWin.PokiSDK?.rewardedBreak === 'function' &&
      !pokiService.isAdBlocked()
    ) {
      return 'poki';
    }
    if (typeof portalWin.CrazyGames?.SDK?.ad?.requestAd === 'function') {
      return 'crazygames';
    }
    if (typeof portalWin.adBreak === 'function') {
      return 'adsense';
    }
    return import.meta.env.DEV ? 'dev_sim' : 'none';
  }

  public isAvailable(): boolean {
    return this.detectProvider() !== 'none';
  }

  public async showRewardedAd(
    callbacks: RewardedAdCallbacks = {}
  ): Promise<RewardedAdResult> {
    const provider = this.detectProvider();
    if (provider === 'none' || this.inProgress) {
      return { rewarded: false, provider };
    }

    this.inProgress = true;
    try {
      switch (provider) {
        case 'poki':
          return await this.runPokiRewarded(callbacks);
        case 'crazygames':
          return await this.runCrazyGamesRewarded(callbacks);
        case 'adsense':
          return await this.runAdSenseRewarded(callbacks);
        case 'dev_sim':
          if (!import.meta.env.DEV) {
            return { rewarded: false, provider: 'none' };
          }
          return await this.runDevSimRewarded(callbacks);
      }
    } finally {
      this.inProgress = false;
    }
  }

  private async runPokiRewarded(
    callbacks: RewardedAdCallbacks
  ): Promise<RewardedAdResult> {
    const portalWin = window as H5PortalWindow;
    const rewardedBreak = portalWin.PokiSDK?.rewardedBreak;
    if (typeof rewardedBreak !== 'function') {
      return { rewarded: false, provider: 'poki' };
    }

    callbacks.onPauseAudio?.();
    try {
      const granted = await rewardedBreak.call(portalWin.PokiSDK);
      return { rewarded: Boolean(granted), provider: 'poki' };
    } catch {
      return { rewarded: false, provider: 'poki' };
    } finally {
      callbacks.onResumeAudio?.();
    }
  }

  private runCrazyGamesRewarded(
    callbacks: RewardedAdCallbacks
  ): Promise<RewardedAdResult> {
    const portalWin = window as H5PortalWindow;
    const requestAd = portalWin.CrazyGames?.SDK?.ad?.requestAd;
    const adModule = portalWin.CrazyGames?.SDK?.ad;
    if (typeof requestAd !== 'function' || !adModule) {
      return Promise.resolve({ rewarded: false, provider: 'crazygames' });
    }

    return new Promise<RewardedAdResult>((resolve) => {
      let settled = false;
      let audioPaused = false;

      const finish = (rewarded: boolean) => {
        if (settled) return;
        settled = true;
        if (audioPaused) {
          callbacks.onResumeAudio?.();
        }
        resolve({ rewarded, provider: 'crazygames' });
      };

      try {
        requestAd.call(adModule, 'rewarded', {
          adStarted: () => {
            audioPaused = true;
            callbacks.onPauseAudio?.();
          },
          adFinished: () => finish(true),
          adError: () => finish(false),
        });
      } catch {
        finish(false);
      }
    });
  }

  private runAdSenseRewarded(
    callbacks: RewardedAdCallbacks
  ): Promise<RewardedAdResult> {
    const portalWin = window as H5PortalWindow;
    const adBreak = portalWin.adBreak;
    if (typeof adBreak !== 'function') {
      return Promise.resolve({ rewarded: false, provider: 'adsense' });
    }

    return new Promise<RewardedAdResult>((resolve) => {
      let settled = false;
      let rewarded = false;
      let audioPaused = false;

      const finish = (granted: boolean) => {
        if (settled) return;
        settled = true;
        if (audioPaused) {
          callbacks.onResumeAudio?.();
          audioPaused = false;
        }
        resolve({ rewarded: granted, provider: 'adsense' });
      };

      try {
        adBreak({
          type: 'reward',
          name: 'second_uncork_revive',
          beforeAd: () => {
            audioPaused = true;
            callbacks.onPauseAudio?.();
          },
          beforeReward: (showAdFn) => {
            showAdFn();
          },
          adViewed: () => {
            rewarded = true;
          },
          adDismissed: () => {
            rewarded = false;
          },
          afterAd: () => {
            finish(rewarded);
          },
          adBreakDone: (placementInfo) => {
            const viewed = placementInfo?.breakStatus === 'viewed';
            finish(rewarded || viewed);
          },
        });
      } catch {
        finish(false);
      }
    });
  }

  private runDevSimRewarded(
    callbacks: RewardedAdCallbacks
  ): Promise<RewardedAdResult> {
    if (!import.meta.env.DEV) {
      return Promise.resolve({ rewarded: false, provider: 'none' });
    }
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      callbacks.onPauseAudio?.();
      callbacks.onResumeAudio?.();
      return Promise.resolve({ rewarded: true, provider: 'dev_sim' });
    }

    document.getElementById(DEV_SIM_OVERLAY_ID)?.remove();

    const overlay = document.createElement('div');
    overlay.id = DEV_SIM_OVERLAY_ID;
    overlay.className = 'rewarded-ad-sim-overlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');

    const card = document.createElement('div');
    card.className = 'rewarded-ad-sim-card';

    const label = document.createElement('div');
    label.className = 'rewarded-ad-sim-label';
    label.textContent = 'SPONSORED SECOND UNCORK // REFILLING FIZZ... 2.0s';

    const track = document.createElement('div');
    track.className = 'rewarded-ad-sim-track';

    const fill = document.createElement('div');
    fill.className = 'rewarded-ad-sim-fill';
    fill.style.width = '0%';

    track.appendChild(fill);
    card.append(label, track);
    overlay.appendChild(card);

    const stopProp = (e: Event) => e.stopPropagation();
    overlay.addEventListener('click', stopProp);
    overlay.addEventListener('mousedown', stopProp);
    overlay.addEventListener('pointerdown', stopProp);

    document.body.appendChild(overlay);
    callbacks.onPauseAudio?.();

    const startedAt = Date.now();

    return new Promise<RewardedAdResult>((resolve) => {
      let settled = false;
      let intervalId: number | null = null;
      let timeoutId: number | null = null;

      const finish = () => {
        if (settled) return;
        settled = true;
        if (intervalId !== null) {
          window.clearInterval(intervalId);
        }
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
        }
        overlay.remove();
        callbacks.onResumeAudio?.();
        resolve({ rewarded: true, provider: 'dev_sim' });
      };

      intervalId = window.setInterval(() => {
        const elapsed = Date.now() - startedAt;
        const progress = Math.max(0, Math.min(1, elapsed / DEV_SIM_DURATION_MS));
        const remainingSec = Math.max(0, (DEV_SIM_DURATION_MS - elapsed) / 1000);
        fill.style.width = `${(progress * 100).toFixed(1)}%`;
        label.textContent = `SPONSORED SECOND UNCORK // REFILLING FIZZ... ${remainingSec.toFixed(1)}s`;
      }, DEV_SIM_TICK_MS);

      timeoutId = window.setTimeout(() => {
        fill.style.width = '100%';
        finish();
      }, DEV_SIM_DURATION_MS);
    });
  }
}

export const rewardedAdService = new RewardedAdService();
