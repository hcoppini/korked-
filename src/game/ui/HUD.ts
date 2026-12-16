import {
  DEFAULT_WARDROBE_LOADOUT,
  GameConfig,
  WARDROBE_CATALOG,
} from '../config/GameConfig.js';
import type { InputManager } from '../../engine/input/InputManager.js';
import {
  FIZZ_PERK_CATALOG,
  type CombatState,
  type EquippedPerk,
  type FizzPerkCard,
  type FizzPerkId,
  type GameScreen,
  type HitFeedbackKind,
  type KillSource,
  type PopgunVariantId,
  type ShivVariantId,
  type WardrobeCategory,
  type WardrobeFinish,
  type WardrobeItemId,
  type WardrobeItemMeta,
  type WardrobeLoadout,
  type WeaponSlot,
  type WingBlingId,
} from '../types/CombatTypes.js';
import type { WorldId } from '../types/WorldTypes.js';

const ARC_LEN = 90;
const FOCUS_ARC_LEN = 56;
const JOYSTICK_MAX_RADIUS = 46;
const JOYSTICK_DEADZONE = 0.18;
const TOUCH_AIM_LOOK_SCALE = 2.0;

const FEATHER_SVG =
  '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">' +
  '<path d="M20.2 3.8c-4.7.2-9.6 2.8-12.7 7.1-1.9 2.6-2.9 5.5-3.2 8.4l-.8 1.9 1.4.6.9-2.1c2.8-.3 5.7-1.4 8.2-3.3 4.2-3.2 6.5-8 6.2-12.6z" fill="#fdf6e9" stroke="#0f0d0c" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path d="M6.2 17.8L17.4 6.6" stroke="#d95d39" stroke-width="1.5" stroke-linecap="round"/>' +
  '</svg>';

type MugshotMood = 'idle' | 'smirk' | 'overdrive' | 'critical' | 'hurt';
type MugshotLook = -1 | 0 | 1;

function renderPigeonMugshotSvg(mood: MugshotMood, look: MugshotLook, blink: boolean): string {
  const px = look;
  const ruffled =
    mood === 'critical' || mood === 'hurt'
      ? '<rect x="5" y="1" width="1" height="2" fill="#475569"/><rect x="8" y="1" width="1" height="2" fill="#64748b"/><rect x="11" y="2" width="1" height="1" fill="#475569"/>'
      : '';

  let eyes = '';
  if (mood === 'overdrive') {
    eyes =
      '<rect x="3" y="6" width="10" height="3" fill="#0b0a0a"/>' +
      '<rect x="4" y="7" width="3" height="1" fill="#f59e0b"/>' +
      '<rect x="9" y="7" width="3" height="1" fill="#f59e0b"/>' +
      '<rect x="4" y="6" width="1" height="1" fill="#ffd32a"/>' +
      '<rect x="9" y="6" width="1" height="1" fill="#ffd32a"/>';
  } else if (mood === 'hurt') {
    eyes =
      '<rect x="4" y="6" width="2" height="1" fill="#0b0a0a"/>' +
      '<rect x="5" y="7" width="2" height="1" fill="#0b0a0a"/>' +
      '<rect x="4" y="8" width="2" height="1" fill="#0b0a0a"/>' +
      '<rect x="10" y="6" width="2" height="1" fill="#0b0a0a"/>' +
      '<rect x="9" y="7" width="2" height="1" fill="#0b0a0a"/>' +
      '<rect x="10" y="8" width="2" height="1" fill="#0b0a0a"/>';
  } else if (blink && mood === 'idle') {
    eyes =
      '<rect x="4" y="7" width="3" height="1" fill="#0b0a0a"/>' +
      '<rect x="9" y="7" width="3" height="1" fill="#0b0a0a"/>';
  } else {
    const irisColor = mood === 'critical' ? '#f97316' : '#f59e0b';
    const eyeH = mood === 'smirk' ? 2 : 3;
    const eyeY = mood === 'smirk' ? 7 : 6;
    const leftPupilX = 5 + px;
    const rightPupilX = 10 + px;
    eyes =
      `<rect x="4" y="${eyeY}" width="3" height="${eyeH}" fill="${irisColor}"/>` +
      `<rect x="9" y="${eyeY}" width="3" height="${eyeH}" fill="${irisColor}"/>` +
      `<rect x="${leftPupilX}" y="7" width="1" height="1" fill="#0b0a0a"/>` +
      `<rect x="${rightPupilX}" y="7" width="1" height="1" fill="#0b0a0a"/>` +
      '<rect x="3" y="5" width="3" height="1" fill="#0b0a0a"/>' +
      '<rect x="6" y="6" width="1" height="1" fill="#0b0a0a"/>' +
      '<rect x="10" y="5" width="3" height="1" fill="#0b0a0a"/>' +
      '<rect x="9" y="6" width="1" height="1" fill="#0b0a0a"/>';
  }

  const beak =
    mood === 'hurt'
      ? '<rect x="6" y="9" width="4" height="3" fill="#d95d39"/><rect x="7" y="10" width="2" height="1" fill="#1c1917"/>'
      : mood === 'smirk'
        ? '<rect x="6" y="9" width="4" height="2" fill="#f59e0b"/><rect x="10" y="9" width="1" height="1" fill="#ffd32a"/><rect x="7" y="11" width="2" height="1" fill="#b45309"/>'
        : '<rect x="6" y="9" width="4" height="2" fill="#f59e0b"/><rect x="7" y="11" width="2" height="1" fill="#b45309"/>';

  const extras =
    mood === 'critical'
      ? '<rect x="13" y="4" width="1" height="2" fill="#38bdf8"/>'
      : mood === 'smirk'
        ? '<rect x="13" y="2" width="1" height="1" fill="#ffd32a"/><rect x="12" y="3" width="3" height="1" fill="#ffd32a"/><rect x="13" y="4" width="1" height="1" fill="#ffd32a"/>'
        : '';

  return (
    '<svg viewBox="0 0 16 16" width="48" height="48" shape-rendering="crispEdges" aria-hidden="true">' +
    '<rect width="16" height="16" fill="#181513"/>' +
    '<rect x="2" y="13" width="12" height="3" fill="#334155"/>' +
    '<rect x="4" y="12" width="8" height="2" fill="#10b981"/>' +
    '<rect x="5" y="13" width="6" height="1" fill="#0d9488"/>' +
    ruffled +
    '<rect x="4" y="2" width="8" height="2" fill="#64748b"/>' +
    '<rect x="3" y="4" width="10" height="8" fill="#94a3b8"/>' +
    '<rect x="3" y="4" width="2" height="8" fill="#64748b"/>' +
    '<rect x="11" y="4" width="2" height="8" fill="#64748b"/>' +
    '<rect x="5" y="3" width="6" height="2" fill="#cbd5e1"/>' +
    eyes +
    '<rect x="7" y="8" width="2" height="1" fill="#e2e8f0"/>' +
    beak +
    extras +
    '</svg>'
  );
}

export interface StragglerIndicator {
  screenX: number;
  screenY: number;
  angleRad: number;
  distanceMeters: number;
  isOffscreen: boolean;
}

export interface BossHudIndicator {
  screenX: number;
  screenY: number;
  angleRad: number;
  isOffscreen: boolean;
  distanceMeters: number;
}

export interface DamagePopupOptions {
  isHeadshot?: boolean;
  isWeakpoint?: boolean;
  isRebound?: boolean;
  bounceCount?: number;
  isKill?: boolean;
  isFreeze?: boolean;
}

interface WeaponWheelSlotMeta {
  slot: WeaponSlot;
  keyLabel: string;
  name: string;
  tagline: string;
  lockHint: string;
  accent: string;
}

const WEAPON_WHEEL_SLOTS: readonly WeaponWheelSlotMeta[] = [
  {
    slot: 'popgun',
    keyLabel: '[1]',
    name: 'POPGUN',
    tagline: 'SNAP-POP & RAILGUN',
    lockHint: 'STARTER',
    accent: '#ffd24c',
  },
  {
    slot: 'scatter',
    keyLabel: '[2]',
    name: 'FIZZ SCATTER',
    tagline: '6-PELLET SHRAPNEL CONE',
    lockHint: 'STARTER',
    accent: '#f97316',
  },
  {
    slot: 'seltzer',
    keyLabel: '[3]',
    name: 'BURST SELTZER',
    tagline: '3-ROUND HIGH-VEL BOLT',
    lockHint: 'STARTER',
    accent: '#34d399',
  },
  {
    slot: 'glacier',
    keyLabel: '[4]',
    name: 'GLACIER ICE',
    tagline: 'CRYO FREEZE + SHATTER',
    lockHint: 'DEFEAT ICE PIGEON',
    accent: '#38bdf8',
  },
  {
    slot: 'prism',
    keyLabel: '[5]',
    name: 'NICOBAR PRISM',
    tagline: 'REBOUND PRISM SPLITTER',
    lockHint: 'DEFEAT NICOBAR',
    accent: '#e879f9',
  },
  {
    slot: 'archangel',
    keyLabel: '[6]',
    name: 'ARCHANGEL HALO',
    tagline: 'CHAINING DIVINE BEAM',
    lockHint: 'DEFEAT ARCHANGEL',
    accent: '#fde047',
  },
  {
    slot: 'shiv',
    keyLabel: '[7]',
    name: 'TOOTHPICK SHIV',
    tagline: '+20% SPD • PARRY & LUNGE',
    lockHint: 'ALWAYS EQUIPPED',
    accent: '#fb7185',
  },
] as const;

const MAX_DAMAGE_POPUPS = 28;
const WHEEL_CENTER_DEADZONE_PX = 18;
const WHEEL_CURSOR_CLAMP_PX = 145;

const MAX_STRAGGLER_PIPS = 3;

const PIGEONS_HUD_STYLE = `
.pigeon-mugshot {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  margin-right: 8px;
  background: #141210;
  border: 2px solid #d6c8b2;
  box-shadow: 0 3px 0 #090807, inset 0 0 0 2px #2b2623;
  image-rendering: pixelated;
  overflow: hidden;
  flex-shrink: 0;
  transition: transform 0.08s steps(2), border-color 0.1s ease;
}

.pigeon-mugshot::after {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0) 0px,
    rgba(0, 0, 0, 0) 2px,
    rgba(0, 0, 0, 0.22) 2px,
    rgba(0, 0, 0, 0.22) 4px
  );
  pointer-events: none;
}

.pigeon-mugshot[data-mood='overdrive'] {
  border-color: #ffd32a;
  box-shadow: 0 3px 0 #090807, 0 0 12px rgba(255, 211, 42, 0.45);
}

.pigeon-mugshot[data-mood='smirk'] {
  border-color: #34d399;
  transform: scale(1.06);
}

.pigeon-mugshot[data-mood='hurt'] {
  border-color: #d95d39;
  transform: translate(-2px, 2px) scale(0.95);
}

.pigeon-mugshot[data-mood='critical'] {
  border-color: #f97316;
}

/* Compact Krunker-style 4-Tick Crosshair with subtle soft outline */
#crosshair-dot {
  --xhair-gap: 4px;
  --xhair-tick-len: 5px;
  --xhair-color: #fdf6e9;
  position: relative;
  width: 2.5px !important;
  height: 2.5px !important;
  box-shadow: 0 0 0 0.8px rgba(10, 9, 8, 0.65) !important;
}

#crosshair-dot.rush-active {
  --xhair-color: #ffd32a;
}

#crosshair-dot.gold-locked {
  --xhair-color: #ffd32a;
}

#crosshair-dot.in-flight {
  --xhair-color: #94a3b8;
}

.xhair-tick {
  position: absolute;
  left: 50%;
  top: 50%;
  background: var(--xhair-color);
  box-shadow: 0 0 0 0.8px rgba(10, 9, 8, 0.65);
  border-radius: 1px;
  pointer-events: none;
  transition: transform 0.055s ease-out, background-color 0.08s ease;
}

.xhair-tick.t-top {
  width: 1.7px;
  height: var(--xhair-tick-len);
  transform: translate(-50%, calc(-100% - var(--xhair-gap)));
}

.xhair-tick.t-bottom {
  width: 1.7px;
  height: var(--xhair-tick-len);
  transform: translate(-50%, var(--xhair-gap));
}

.xhair-tick.t-left {
  width: var(--xhair-tick-len);
  height: 1.7px;
  transform: translate(calc(-100% - var(--xhair-gap)), -50%);
}

.xhair-tick.t-right {
  width: var(--xhair-tick-len);
  height: 1.7px;
  transform: translate(var(--xhair-gap), -50%);
}

#crosshair-dot.xhair-hit {
  --xhair-color: #34d399;
}

#crosshair-dot.xhair-kill {
  --xhair-color: #ffd32a;
}

/* Hide legacy bulky left/right side SVG brackets (DOM & #focus-arc-group preserved for E2E); replaced by under-crosshair stamina slider & cork strip */
svg.reticle-arcs > path,
#glide-arc-group {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* Sleek horizontal stamina / glide slider directly under the crosshair */
#crosshair-stamina-bar {
  position: absolute;
  left: 50%;
  top: calc(50% + 18px);
  transform: translateX(-50%);
  width: 42px;
  height: 3.5px;
  background: rgba(12, 11, 10, 0.56);
  border: 1px solid rgba(253, 246, 233, 0.24);
  border-radius: 999px;
  overflow: hidden;
  pointer-events: none;
  opacity: 0.9;
  transition: opacity 0.14s ease;
}

#crosshair-stamina-fill {
  height: 100%;
  width: 100%;
  background: #34d399;
  border-radius: 999px;
  transition: width 0.06s linear, background-color 0.12s ease;
}

/* Remaining cork ammo strip directly above the bottom-left health/feathers bar */
#bottom-left-hud {
  overflow: visible !important;
}

#cork-ammo-strip {
  position: absolute;
  left: 0;
  bottom: calc(100% + 7px);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  background: rgba(15, 13, 12, 0.78);
  border-left: 3px solid #ffd32a;
  pointer-events: none;
}

.cork-pip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 18px;
  transition: transform 0.12s ease, opacity 0.12s ease, filter 0.12s ease;
}

.cork-pip.spent {
  opacity: 0.2;
  transform: scale(0.84);
  filter: grayscale(0.8);
}

.cork-pip.rush {
  filter: drop-shadow(0 0 4px rgba(255, 211, 42, 0.85));
  transform: scale(1.06);
}

.cork-ammo-tag {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #fdf6e9;
  margin-left: 3px;
  opacity: 0.85;
}

/* Subtle speed-reactive radial edge motion blur (keeps center crosshair razor-sharp) */
#speed-motion-blur {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 4;
  opacity: 0;
  backdrop-filter: blur(2.6px);
  -webkit-backdrop-filter: blur(2.6px);
  -webkit-mask-image: radial-gradient(circle at center, transparent 52%, rgba(0, 0, 0, 0.92) 98%);
  mask-image: radial-gradient(circle at center, transparent 52%, rgba(0, 0, 0, 0.92) 98%);
  transition: opacity 0.08s linear;
}

.birds-left-counter {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 2px;
  padding: 2px 10px;
  background: var(--ink-panel, rgba(15, 13, 12, 0.88));
  color: var(--cream, #fdf6e9);
  border-left: 3px solid var(--gold, #ffd32a);
  border-right: 3px solid var(--gold, #ffd32a);
  font-family: var(--font-mono, monospace);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.14em;
  line-height: 1.25;
  text-shadow: 1px 1px 0 rgba(15, 13, 12, 0.95);
  transition: color 0.12s ease, border-color 0.12s ease, background-color 0.12s ease;
}

.birds-left-counter[hidden] {
  display: none !important;
}

.birds-left-counter[data-straggler='true'] {
  color: var(--gold, #ffd32a);
  border-left-color: var(--orange, #f97316);
  border-right-color: var(--orange, #f97316);
  animation: birds-left-straggler-pulse 0.85s ease-in-out infinite alternate;
}

.birds-left-counter[data-clear='true'] {
  color: var(--emerald, #34d399);
  border-left-color: var(--emerald, #34d399);
  border-right-color: var(--emerald, #34d399);
  animation: none;
}

@keyframes birds-left-straggler-pulse {
  from {
    box-shadow: 0 0 0 rgba(249, 115, 22, 0);
  }
  to {
    box-shadow: 0 0 12px rgba(255, 211, 42, 0.45);
  }
}

.straggler-locator-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 11;
  overflow: hidden;
}

.straggler-pip {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  pointer-events: none;
  color: #ffd32a;
  filter: drop-shadow(0 1px 2px rgba(15, 13, 12, 0.95));
  animation: straggler-pip-pulse 1.1s ease-in-out infinite alternate;
}

.straggler-pip[hidden] {
  display: none !important;
}

.straggler-pip-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  transform-origin: center center;
}

.straggler-pip.is-offscreen .straggler-pip-arrow {
  color: #f97316;
}

.straggler-pip-dist {
  padding: 1px 5px;
  background: rgba(15, 13, 12, 0.82);
  border: 1px solid rgba(255, 211, 42, 0.55);
  color: #ffd32a;
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
  line-height: 1.1;
  white-space: nowrap;
}

.straggler-pip.is-offscreen .straggler-pip-dist {
  border-color: rgba(249, 115, 22, 0.72);
  color: #fdf6e9;
}

@keyframes straggler-pip-pulse {
  from {
    opacity: 0.72;
  }
  to {
    opacity: 1;
  }
}

/* Gold-Tier (Rank 2) Upgrade Card Clarity */
.perk-card.is-awaken {
  border: 1.5px solid #ffd32a;
  border-left: 5px solid #ffd32a;
  background: linear-gradient(145deg, rgba(64, 44, 10, 0.96), rgba(18, 14, 10, 0.96));
  box-shadow:
    0 0 24px rgba(255, 211, 42, 0.42),
    inset 0 0 18px rgba(255, 211, 42, 0.12),
    4px 4px 0 rgba(255, 211, 42, 0.8);
}

.perk-gold-delta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.perk-gold-delta {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  background: linear-gradient(90deg, #ffd32a, #f59e0b);
  color: #0f0d0c;
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  box-shadow: 2px 2px 0 rgba(15, 13, 12, 0.88);
}

.perk-desc.perk-gold-desc {
  color: #fef08a;
  font-weight: 700;
  line-height: 1.35;
}

.perk-base-desc {
  margin-top: 2px;
  font-size: 10px;
  color: rgba(230, 213, 184, 0.68);
  line-height: 1.25;
}

/* Gold Proc Flash near Reticle */
.gold-proc-flash {
  position: fixed;
  top: calc(50% + 48px);
  left: 50%;
  transform: translate(-50%, 6px) scale(0.92);
  padding: 2px 10px;
  background: linear-gradient(90deg, rgba(28, 20, 6, 0.92), rgba(48, 34, 8, 0.92));
  border: 1.5px solid #ffd32a;
  color: #ffd32a;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  text-shadow: 0 1px 2px rgba(15, 13, 12, 0.95);
  box-shadow: 0 0 14px rgba(255, 211, 42, 0.45);
  pointer-events: none;
  opacity: 0;
  z-index: 16;
  white-space: nowrap;
}

.gold-proc-flash.show {
  animation: gold-proc-pop 0.85s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes gold-proc-pop {
  0% {
    opacity: 0;
    transform: translate(-50%, 10px) scale(0.86);
  }
  16% {
    opacity: 1;
    transform: translate(-50%, 0px) scale(1.06);
  }
  72% {
    opacity: 0.95;
    transform: translate(-50%, -4px) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -10px) scale(0.96);
  }
}

/* Boss 50% Phase Notch, Phase 2 Glow & Off-Screen Directional Chevron */
.boss-hp-track {
  position: relative;
}

.boss-hp-notch {
  position: absolute;
  left: 50%;
  top: -2px;
  bottom: -2px;
  width: 2px;
  transform: translateX(-50%);
  background: #fdf6e9;
  box-shadow: 0 0 6px rgba(255, 211, 42, 0.9);
  z-index: 2;
  pointer-events: none;
}

.boss-hud.is-phase-2 {
  border-color: #ffd32a;
  box-shadow:
    0 0 22px rgba(220, 38, 38, 0.55),
    0 0 14px rgba(255, 211, 42, 0.45),
    4px 4px 0 rgba(15, 13, 12, 0.92);
  animation: boss-phase2-pulse 1.1s ease-in-out infinite alternate;
}

.boss-hud.is-phase-2 .boss-phase-tag {
  background: #dc2626;
  color: #fdf6e9;
  box-shadow: 0 0 10px rgba(255, 211, 42, 0.6);
}

.boss-hud.is-phase-2 .boss-hp-fill {
  background: linear-gradient(90deg, #7f1d1d, #ef4444 45%, #ffd32a);
  box-shadow: 0 0 14px rgba(255, 211, 42, 0.78);
}

@keyframes boss-phase2-pulse {
  from {
    filter: drop-shadow(0 0 2px rgba(220, 38, 38, 0.4));
  }
  to {
    filter: drop-shadow(0 0 10px rgba(255, 211, 42, 0.55));
  }
}

.boss-offscreen-indicator {
  position: fixed;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  pointer-events: none;
  z-index: 15;
  color: #ef4444;
  filter: drop-shadow(0 2px 4px rgba(15, 13, 12, 0.95));
  animation: boss-indicator-pulse 0.8s ease-in-out infinite alternate;
}

.boss-offscreen-indicator[hidden] {
  display: none !important;
}

.boss-offscreen-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  transform-origin: center center;
}

.boss-offscreen-tag {
  padding: 1px 6px;
  background: rgba(15, 13, 12, 0.9);
  border: 1.5px solid #ffd32a;
  color: #ffd32a;
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.1em;
  line-height: 1.15;
  white-space: nowrap;
}

@keyframes boss-indicator-pulse {
  from {
    opacity: 0.78;
    transform: translate(-50%, -50%) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1.06);
  }
}

/* Dynamic Wave Mutator Pill & Wave Banner Twist */
.wave-mutator-pill {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  margin-top: 4px;
  padding: 4px 10px;
  max-width: 248px;
  background: linear-gradient(135deg, rgba(18, 15, 13, 0.94), rgba(32, 24, 16, 0.92));
  border-left: 1px solid rgba(255, 211, 42, 0.35);
  border-right: 3px solid var(--mutator-accent, #ffd32a);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
  text-align: right;
  pointer-events: none;
}

.wave-mutator-pill[hidden] {
  display: none !important;
}

.wave-mutator-pill-name {
  font-family: var(--font-display, sans-serif);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.12em;
  line-height: 1.1;
  color: var(--mutator-accent, #ffd32a);
  text-shadow: 1px 1px 0 rgba(15, 13, 12, 0.95);
  text-transform: uppercase;
}

.wave-mutator-pill-effect {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.25;
  color: rgba(253, 246, 233, 0.88);
}

.wave-banner.has-mutator {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 10px 30px;
  border-left: 6px solid var(--mutator-accent, var(--gold, #ffd32a));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  text-align: center;
}

.wave-banner-title {
  line-height: 1.05;
}

.wave-banner-mutator {
  font-family: var(--font-display, sans-serif);
  font-size: 18px;
  letter-spacing: 0.14em;
  line-height: 1.15;
  color: var(--mutator-accent, #ffd32a);
  text-transform: uppercase;
}

.wave-banner-mutator-effect {
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.07em;
  line-height: 1.25;
  color: var(--cream, #fdf6e9);
  opacity: 0.92;
}

/* Boss Defeat Reward Showcase */
.boss-reward-overlay {
  position: fixed;
  inset: 0;
  z-index: 36;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: radial-gradient(circle at 50% 42%, rgba(42, 28, 6, 0.72), rgba(10, 9, 8, 0.84));
  backdrop-filter: blur(5px);
  pointer-events: auto;
}

.boss-reward-overlay[hidden] {
  display: none !important;
}

.boss-reward-overlay.is-entering .boss-reward-card {
  animation: boss-reward-slam 0.42s cubic-bezier(0.2, 1.15, 0.35, 1) forwards;
}

@keyframes boss-reward-slam {
  from {
    opacity: 0;
    transform: scale(0.88) translateY(16px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.boss-reward-card {
  width: min(560px, 94vw);
  padding: 22px 26px 18px;
  background: linear-gradient(155deg, rgba(24, 19, 13, 0.98), rgba(12, 10, 8, 0.98));
  border: 2px solid #ffd32a;
  box-shadow:
    0 0 38px rgba(255, 211, 42, 0.34),
    inset 0 0 26px rgba(255, 211, 42, 0.1),
    8px 8px 0 rgba(15, 13, 12, 0.94);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
  color: #fdf6e9;
}

.boss-reward-kicker {
  padding: 3px 12px;
  background: linear-gradient(90deg, #ffd32a, #f59e0b);
  color: #0f0d0c;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  box-shadow: 2px 2px 0 rgba(15, 13, 12, 0.9);
}

.boss-reward-title {
  font-family: var(--font-display, sans-serif);
  font-size: clamp(24px, 3.6vw, 34px);
  font-weight: 900;
  letter-spacing: 0.08em;
  line-height: 1.05;
  color: #fef08a;
  text-shadow: 2px 2px 0 rgba(15, 13, 12, 0.95);
  text-transform: uppercase;
}

.boss-reward-currencies {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.boss-reward-currency-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  background: rgba(255, 211, 42, 0.12);
  border: 1.5px solid rgba(255, 211, 42, 0.65);
  font-family: var(--font-mono, monospace);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.1em;
  color: #ffd32a;
}

.boss-reward-currency-pill.is-crown {
  background: rgba(245, 158, 11, 0.2);
  border-color: #ffd32a;
  color: #fef08a;
}

.boss-reward-unlocks {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 2px;
}

.boss-reward-unlock-card {
  width: 100%;
  padding: 10px 14px;
  background: linear-gradient(90deg, rgba(255, 211, 42, 0.16), rgba(249, 115, 22, 0.12));
  border: 1.5px solid #ffd32a;
  border-left: 5px solid #ffd32a;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  text-align: left;
  box-shadow: 3px 3px 0 rgba(15, 13, 12, 0.85);
}

.boss-reward-unlock-tag {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.18em;
  color: #ffd32a;
  text-transform: uppercase;
}

.boss-reward-unlock-name {
  font-family: var(--font-display, sans-serif);
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.08em;
  color: #fdf6e9;
  text-transform: uppercase;
}

.boss-reward-next {
  margin-top: 2px;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: rgba(253, 246, 233, 0.78);
  text-transform: uppercase;
}

.boss-reward-continue-btn {
  margin-top: 2px;
  padding: 8px 20px;
  background: linear-gradient(90deg, #ffd32a, #f59e0b);
  border: 2px solid #0f0d0c;
  color: #0f0d0c;
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  box-shadow: 3px 3px 0 #0f0d0c;
  transition: transform 0.1s ease;
}

.boss-reward-continue-btn:hover {
  transform: translate(-1px, -1px);
}

.boss-reward-progress-track {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
  margin-top: 4px;
}

.boss-reward-progress-fill {
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, #ffd32a, #f97316);
  transform-origin: left center;
}

/* Upgraded Punchy Hitmarkers */
.hitmarker.kind-normal line {
  stroke: #ffffff;
  stroke-width: 2.5;
}

.hitmarker.kind-headshot.show,
.hitmarker.kind-weakpoint.show {
  transform: scale(1.42);
  filter: drop-shadow(0 0 7px rgba(255, 210, 76, 0.9));
}

.hitmarker.kind-headshot line,
.hitmarker.kind-weakpoint line {
  stroke: #ffd24c;
  stroke-width: 3.4;
}

.hitmarker.kind-rebound.show {
  transform: scale(1.18);
  filter: drop-shadow(0 0 6px rgba(56, 232, 255, 0.85));
}

.hitmarker.kind-rebound line {
  stroke: #38e8ff;
  stroke-width: 3;
}

.hitmarker.kind-kill.show,
.hitmarker.kind-bank_kill.show {
  transform: scale(1.3);
  filter: drop-shadow(0 0 8px rgba(255, 59, 92, 0.9));
}

.hitmarker.kind-kill line,
.hitmarker.kind-bank_kill line {
  stroke: #ff3b5c;
  stroke-width: 3.3;
}

.hitmarker.kind-freeze.show {
  transform: scale(1.18);
  filter: drop-shadow(0 0 6px rgba(142, 243, 255, 0.85));
}

.hitmarker.kind-freeze line {
  stroke: #8ef3ff;
  stroke-width: 3;
}

.hitmarker.kind-parry line {
  stroke: #ffd24c;
  stroke-width: 3.2;
}

.hitmarker.kind-armor_break line {
  stroke: #f97316;
  stroke-width: 3;
}

/* Floating Damage Popups */
.damage-popup-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 22;
  overflow: hidden;
}

.damage-popup {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate(-50%, -50%);
  font-family: var(--font-display, 'Impact', sans-serif);
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.06em;
  line-height: 1;
  color: #fdf6e9;
  text-shadow:
    -1.5px -1.5px 0 #0f0d0c,
    1.5px -1.5px 0 #0f0d0c,
    -1.5px 1.5px 0 #0f0d0c,
    1.5px 1.5px 0 #0f0d0c,
    0 3px 6px rgba(0, 0, 0, 0.65);
  white-space: nowrap;
  will-change: transform, opacity;
  animation: damage-popup-float 0.65s cubic-bezier(0.18, 0.92, 0.32, 1) forwards;
}

.damage-popup.is-rebound {
  color: #38e8ff;
  font-size: 20px;
}

.damage-popup.is-freeze {
  color: #8ef3ff;
  font-size: 19px;
}

.damage-popup.is-kill {
  color: #ff3b5c;
  font-size: 22px;
}

.damage-popup.is-headshot,
.damage-popup.is-weakpoint {
  color: #ffd24c;
  font-size: 23px;
  text-shadow:
    -1.5px -1.5px 0 #0f0d0c,
    1.5px -1.5px 0 #0f0d0c,
    -1.5px 1.5px 0 #0f0d0c,
    1.5px 1.5px 0 #0f0d0c,
    0 0 12px rgba(255, 210, 76, 0.72);
}

@keyframes damage-popup-float {
  0% {
    opacity: 0;
    transform: translate(-50%, -40%) scale(0.72);
  }
  16% {
    opacity: 1;
    transform: translate(-50%, -62%) scale(1.16);
  }
  38% {
    opacity: 1;
    transform: translate(-50%, -82%) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -148%) scale(0.92);
  }
}

/* Radial Weapon Wheel & Slow-Mo Vignette */
.weapon-wheel-vignette {
  position: fixed;
  inset: 0;
  z-index: 27;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle at center, rgba(15, 13, 12, 0.12) 28%, rgba(8, 10, 14, 0.62) 100%);
  transition: opacity 0.14s ease;
}

.weapon-wheel-vignette.is-open {
  opacity: 1;
}

.weapon-wheel-vignette.is-slowmo {
  backdrop-filter: saturate(0.55) contrast(1.06);
  -webkit-backdrop-filter: saturate(0.55) contrast(1.06);
  animation: wheel-slowmo-pulse 1.5s ease-in-out infinite alternate;
}

@keyframes wheel-slowmo-pulse {
  from {
    box-shadow: inset 0 0 70px rgba(56, 232, 255, 0.16), inset 0 0 120px rgba(255, 210, 76, 0.12);
  }
  to {
    box-shadow: inset 0 0 110px rgba(56, 232, 255, 0.32), inset 0 0 160px rgba(255, 210, 76, 0.22);
  }
}

.weapon-wheel-overlay {
  position: fixed;
  inset: 0;
  z-index: 28;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.weapon-wheel-overlay[hidden],
.weapon-wheel-vignette[hidden] {
  display: none !important;
}

.weapon-wheel-container {
  position: relative;
  width: min(74vmin, 430px);
  height: min(74vmin, 430px);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: weapon-wheel-pop 0.14s cubic-bezier(0.2, 1.15, 0.35, 1) forwards;
}

@keyframes weapon-wheel-pop {
  from {
    opacity: 0;
    transform: scale(0.88);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.weapon-wheel-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
  filter: drop-shadow(0 12px 26px rgba(0, 0, 0, 0.6));
}

.ww-wedge {
  transition: transform 0.08s ease, opacity 0.1s ease;
  transform-origin: 215px 215px;
}

.ww-wedge-path {
  fill: rgba(16, 14, 13, 0.86);
  stroke: rgba(253, 246, 233, 0.22);
  stroke-width: 1.5;
  transition: fill 0.08s ease, stroke 0.08s ease, stroke-width 0.08s ease;
}

.ww-wedge.is-active .ww-wedge-path {
  fill: rgba(34, 28, 20, 0.92);
  stroke: var(--ww-accent, #ffd24c);
  stroke-width: 2.2;
}

.ww-wedge.is-hovered {
  transform: scale(1.045);
}

.ww-wedge.is-hovered .ww-wedge-path {
  fill: rgba(28, 25, 22, 0.96);
  stroke: var(--ww-accent, #ffd24c);
  stroke-width: 3;
  filter: drop-shadow(0 0 10px var(--ww-accent, #ffd24c));
}

.ww-wedge.is-locked .ww-wedge-path {
  fill: rgba(12, 11, 11, 0.62);
  stroke: rgba(148, 163, 184, 0.18);
  stroke-dasharray: 4 3;
}

.ww-wedge.is-locked.is-hovered {
  transform: scale(1.015);
}

.ww-wedge.is-locked.is-hovered .ww-wedge-path {
  fill: rgba(20, 18, 18, 0.78);
  stroke: rgba(148, 163, 184, 0.5);
  stroke-width: 2;
  filter: none;
}

.ww-wedge-key {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 800;
  fill: rgba(253, 246, 233, 0.65);
  text-anchor: middle;
}

.ww-wedge-label {
  font-family: var(--font-display, sans-serif);
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.06em;
  fill: #fdf6e9;
  text-anchor: middle;
}

.ww-wedge.is-hovered .ww-wedge-label,
.ww-wedge.is-active .ww-wedge-label {
  fill: var(--ww-accent, #ffd24c);
}

.ww-wedge.is-locked .ww-wedge-key,
.ww-wedge.is-locked .ww-wedge-label {
  fill: rgba(148, 163, 184, 0.45);
}

.ww-wedge-lock {
  font-family: var(--font-mono, monospace);
  font-size: 9px;
  font-weight: 800;
  fill: rgba(148, 163, 184, 0.65);
  text-anchor: middle;
}

.ww-center-hub {
  position: absolute;
  width: 146px;
  height: 146px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(22, 18, 15, 0.96), rgba(11, 10, 9, 0.98));
  border: 2px solid var(--ww-hub-accent, #ffd24c);
  box-shadow:
    0 0 24px rgba(0, 0, 0, 0.75),
    inset 0 0 18px rgba(255, 210, 76, 0.12);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 12px;
  gap: 3px;
}

.ww-hub-key {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: var(--ww-hub-accent, #ffd24c);
}

.ww-hub-name {
  font-family: var(--font-display, sans-serif);
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 0.08em;
  line-height: 1.05;
  color: #fdf6e9;
  text-transform: uppercase;
}

.ww-hub-tagline {
  font-family: var(--font-mono, monospace);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.2;
  color: rgba(253, 246, 233, 0.76);
  text-transform: uppercase;
}

.ww-hub-slowmo {
  margin-top: 2px;
  padding: 1px 6px;
  background: rgba(56, 232, 255, 0.16);
  border: 1px solid rgba(56, 232, 255, 0.55);
  color: #38e8ff;
  font-family: var(--font-mono, monospace);
  font-size: 8.5px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.ww-cursor-dot {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fdf6e9;
  border: 2px solid #0f0d0c;
  box-shadow: 0 0 10px rgba(255, 210, 76, 0.9);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.stance-active-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 4px;
  padding: 1px 6px;
  background: rgba(255, 211, 42, 0.16);
  border: 1px solid rgba(255, 211, 42, 0.65);
  color: #ffd32a;
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.stance-active-badge[hidden] {
  display: none !important;
}
`;

export interface WaveMutatorHudInfo {
  id: string;
  name: string;
  effect: string;
  accentColor?: string;
}

export interface DraftCardView extends FizzPerkCard {
  isAwaken?: boolean;
  currentRank?: 1 | 2;
}

export interface HUDMenuCallbacks {
  onPlaySurvival: () => void;
  onPlayClassic: () => void;
  onSkipWarmup?: () => void;
  onResume: () => void;
  onRestart: () => void;
  onRetryCheckpoint?: () => void;
  onWatchAdRevive?: () => void;
  onSelectWorldShortcut?: (worldId: WorldId) => void;
  onSelectPerk?: (index: number) => void;
  onSwapPerkSlot?: (slotIndex: number) => void;
  onQuitToTitle: () => void;
  onFovChange: (fov: number) => void;
  onSensitivityChange: (sens: number) => void;
  onVolumeChange: (vol: number) => void;
  onMuteToggle: () => void;
  onWardrobeChange?: (finish: WardrobeFinish) => void;
  onWardrobeLoadoutChange: (loadout: WardrobeLoadout) => void;
  onWardrobeUnlockRequest?: (item: WardrobeItemMeta) => void;
  onDismissBossReward?: () => void;
}

export class HUD {
  private hudOverlay: HTMLElement;
  private bottomLeftHudEl: HTMLElement | null;
  private mugshotEl: HTMLElement | null = null;
  private mugshotMood: MugshotMood = 'idle';
  private mugshotLook: MugshotLook = 0;
  private mugshotBlink: boolean = false;
  private mugshotOverrideMood: MugshotMood | null = null;
  private mugshotOverrideTimeoutId: number | null = null;
  private mugshotIdleIntervalId: number | null = null;
  private mugshotIsRush: boolean = false;
  private feathersContainer: HTMLElement;
  private featherCountEl: HTMLElement | null;
  private scoreEl: HTMLElement;
  private bankCounterEl: HTMLElement | null;
  private wavePrefixEl: HTMLElement | null;
  private waveValueEl: HTMLElement | null;
  private waveProgressFill: HTMLElement | null;
  private birdsLeftCounterEl: HTMLElement | null = null;
  private waveMutatorPillEl: HTMLElement | null = null;
  private waveMutatorPillNameEl: HTMLElement | null = null;
  private waveMutatorPillEffectEl: HTMLElement | null = null;
  private stragglerPips: Array<{ root: HTMLElement; arrow: HTMLElement; dist: HTMLElement }> = [];
  private waveFrenzyPill: HTMLElement | null;
  private skipWarmupBtn: HTMLButtonElement | null;
  private waveBannerEl: HTMLElement | null;
  private styleBadgeEl: HTMLElement | null;
  private styleRankEl: HTMLElement | null;
  private styleHeatFill: HTMLElement | null;
  private speedLinesEl: HTMLElement | null;

  private titleScreenEl: HTMLElement | null;
  private pauseMenuEl: HTMLElement | null;
  private settingsDrawerEl: HTMLElement | null;
  private wardrobeDrawerEl: HTMLElement | null;
  private wardrobeListEl: HTMLElement | null;
  private wardrobeLoadoutSummaryEl: HTMLElement | null;
  private wardrobeTabBtns: HTMLButtonElement[] = [];
  private activeWardrobeTab: WardrobeCategory = 'popgun';
  private wardrobeLoadout: WardrobeLoadout = { ...DEFAULT_WARDROBE_LOADOUT };
  private unlockedWardrobeIds: Set<WardrobeItemId> = new Set(
    WARDROBE_CATALOG.filter((item) => item.unlockedByDefault).map((item) => item.id)
  );
  private deathScreenEl: HTMLElement | null;
  private deathWaveEl: HTMLElement | null;
  private deathScoreEl: HTMLElement | null;
  private deathKillsEl: HTMLElement | null;
  private deathBanksEl: HTMLElement | null;
  private deathStyleEl: HTMLElement | null;
  private deathKickerEl: HTMLElement | null;
  private deathBreadcrumbsEarnedEl: HTMLElement | null;
  private deathRetryPromptEl: HTMLElement | null;
  private watchAdReviveBtn: HTMLButtonElement | null;
  private retryCheckpointBtn: HTMLButtonElement | null;
  private freshRunBtn: HTMLButtonElement | null;

  private metaBreadcrumbsPillEl: HTMLElement | null;
  private worldShortcutBtns: HTMLButtonElement[] = [];

  private bossHudEl: HTMLElement | null;
  private bossNameEl: HTMLElement | null;
  private bossSubtitleEl: HTMLElement | null;
  private bossHpFillEl: HTMLElement | null;
  private bossPhaseTagEl: HTMLElement | null;
  private bossOffscreenIndicatorEl: HTMLElement | null = null;
  private bossOffscreenArrowEl: HTMLElement | null = null;
  private bossOffscreenTagEl: HTMLElement | null = null;
  private goldProcFlashEl: HTMLElement | null = null;
  private goldProcTimeoutId: number | null = null;

  private bossIntroOverlayEl: HTMLElement | null;
  private bossIntroKickerEl: HTMLElement | null;
  private bossIntroNameEl: HTMLElement | null;
  private bossIntroSubtitleEl: HTMLElement | null;

  private bossRewardOverlayEl: HTMLElement | null = null;
  private bossRewardTitleEl: HTMLElement | null = null;
  private bossRewardCurrenciesEl: HTMLElement | null = null;
  private bossRewardUnlocksEl: HTMLElement | null = null;
  private bossRewardNextEl: HTMLElement | null = null;
  private bossRewardProgressFillEl: HTMLElement | null = null;

  private perkSlotEls: HTMLElement[] = [];

  private weaponStanceHudEl: HTMLElement | null;
  private stancePopgunEl: HTMLElement | null;
  private stanceGlacierEl: HTMLElement | null;
  private stancePrismEl: HTMLElement | null;
  private stanceShivEl: HTMLElement | null;
  private quickShivPillEl: HTMLElement | null;

  private crosshairDot: HTMLElement;
  private speedBlurEl: HTMLElement | null = null;
  private crosshairBloomPx: number = 0;
  private crosshairCurrentGap: number = 6;
  private crosshairFlashTimeoutId: number | null = null;
  private goldLockRing: HTMLElement | null;
  private fizzArcFill: SVGPathElement | null;
  private fizzArcSegs: SVGPathElement | null;
  private glideArcGroup: SVGGElement | null;
  private glideArcFill: SVGPathElement | null;
  private focusArcGroup: SVGGElement | null;
  private focusArcFill: SVGPathElement | null;
  private perkDraftBannerEl: HTMLElement | null;
  private perkDraftCardsEl: HTMLElement | null;
  private perkSwapPromptEl: HTMLElement | null;
  private perkOwnedStripEl: HTMLElement | null;
  private threatChevrons: HTMLElement[] = [];
  private killFeed: HTMLElement;
  private hitmarker: HTMLElement;
  private damageVignette: HTMLElement;
  private rushVignette: HTMLElement;
  private infraredVignette: HTMLElement | null;
  private staminaBarEl: HTMLElement | null = null;
  private staminaFillEl: HTMLElement | null = null;
  private corkPipEls: HTMLElement[] = [];
  private corkTagEl: HTMLElement | null = null;
  private stanceActiveBadgeEl: HTMLElement | null = null;

  private weaponWheelVignetteEl: HTMLElement | null = null;
  private weaponWheelOverlayEl: HTMLElement | null = null;
  private weaponWheelWedgeEls: SVGGElement[] = [];
  private weaponWheelHubEl: HTMLElement | null = null;
  private weaponWheelHubKeyEl: HTMLElement | null = null;
  private weaponWheelHubNameEl: HTMLElement | null = null;
  private weaponWheelHubTaglineEl: HTMLElement | null = null;
  private weaponWheelSlowMoTagEl: HTMLElement | null = null;
  private weaponWheelCursorDotEl: HTMLElement | null = null;

  private weaponWheelOpen: boolean = false;
  private weaponWheelIsSlowMo: boolean = false;
  private weaponWheelUnlocked: Set<WeaponSlot> = new Set();
  private weaponWheelActiveSlot: WeaponSlot = 'popgun';
  private weaponWheelHoveredSlot: WeaponSlot | null = null;
  private weaponWheelHoveredIndex: number = -1;
  private weaponWheelCursorX: number = 0;
  private weaponWheelCursorY: number = 0;

  private damagePopupLayerEl: HTMLElement | null = null;
  private damagePopupPool: HTMLElement[] = [];
  private damagePopupTimers = new Map<HTMLElement, number>();

  private muteBtn: HTMLButtonElement | null;
  private fovSlider: HTMLInputElement | null;
  private fovValueEl: HTMLElement | null;
  private sensitivitySlider: HTMLInputElement | null;
  private sensitivityValue: HTMLElement | null;
  private volumeSlider: HTMLInputElement | null;
  private volumeValueEl: HTMLElement | null;

  private touchControlsEl: HTMLElement | null;
  private touchJoystickZoneEl: HTMLElement | null;
  private touchJoystickBaseEl: HTMLElement | null;
  private touchJoystickKnobEl: HTMLElement | null;
  private touchAimZoneEl: HTMLElement | null;
  private touchFireBtn: HTMLButtonElement | null;
  private touchRailgunBtn: HTMLButtonElement | null;
  private touchJumpBtn: HTMLButtonElement | null;
  private touchSlideBtn: HTMLButtonElement | null;
  private touchShivBtn: HTMLButtonElement | null;
  private touchSwapBtn: HTMLButtonElement | null;

  private killTimeoutId: number | null = null;
  private hitmarkerTimeoutId: number | null = null;
  private damageTimeoutId: number | null = null;
  private featherBreakTimeoutId: number | null = null;
  private featherHitTimeoutId: number | null = null;
  private featherHealTimeoutId: number | null = null;
  private waveBannerTimeoutId: number | null = null;

  private lastFeathers: number = -1;
  private killCount: number = 0;
  private bankCount: number = 0;
  private currentScreen: GameScreen = 'title';
  private menusBound: boolean = false;
  private touchControlsBound: boolean = false;
  private isTouchDevice: boolean = false;
  private touchInput: InputManager | null = null;
  private joystickTouchId: number | null = null;
  private joystickOriginX: number = 0;
  private joystickOriginY: number = 0;
  private aimTouchId: number | null = null;
  private aimLastX: number = 0;
  private aimLastY: number = 0;
  private touchResetters: Array<() => void> = [];
  private callbacks: HUDMenuCallbacks | null = null;
  private perkClickHandler: ((index: number) => void) | null = null;

  constructor() {
    this.hudOverlay = document.getElementById('hud-overlay')!;
    this.bottomLeftHudEl = document.getElementById('bottom-left-hud');
    this.feathersContainer = document.getElementById('feathers-display')!;
    this.featherCountEl = document.getElementById('feather-count');
    this.mountPigeonMugshot();
    this.scoreEl = document.getElementById('score-value')!;
    this.bankCounterEl = document.getElementById('bank-counter');
    this.wavePrefixEl = document.getElementById('wave-prefix');
    this.waveValueEl = document.getElementById('wave-value');
    this.waveProgressFill = document.getElementById('wave-progress-fill');
    this.waveFrenzyPill = document.getElementById('wave-frenzy-pill');
    this.skipWarmupBtn = document.getElementById('skip-warmup-btn') as HTMLButtonElement | null;
    this.waveBannerEl = document.getElementById('wave-banner');
    this.styleBadgeEl = document.getElementById('style-badge');
    this.styleRankEl = document.getElementById('style-rank');
    this.styleHeatFill = document.getElementById('style-heat-fill');
    this.speedLinesEl = document.getElementById('speed-lines');

    this.titleScreenEl = document.getElementById('title-screen');
    this.pauseMenuEl = document.getElementById('pause-menu');
    this.settingsDrawerEl = document.getElementById('settings-drawer');
    this.wardrobeDrawerEl = document.getElementById('wardrobe-drawer');
    this.wardrobeListEl = document.getElementById('wardrobe-list');
    this.wardrobeLoadoutSummaryEl = document.getElementById('wardrobe-loadout-summary');
    this.wardrobeTabBtns = Array.from(
      document.querySelectorAll<HTMLButtonElement>('#wardrobe-drawer button[data-wardrobe-tab]')
    );
    this.deathScreenEl = document.getElementById('death-screen');
    this.deathWaveEl = document.getElementById('death-wave');
    this.deathScoreEl = document.getElementById('death-score');
    this.deathKillsEl = document.getElementById('death-kills');
    this.deathBanksEl = document.getElementById('death-banks');
    this.deathStyleEl = document.getElementById('death-style');
    this.deathKickerEl = this.deathScreenEl?.querySelector('.death-kicker') ?? null;
    this.deathBreadcrumbsEarnedEl = document.getElementById('death-breadcrumbs-earned');
    this.deathRetryPromptEl = this.deathScreenEl?.querySelector('.death-retry-prompt') ?? null;
    this.watchAdReviveBtn = document.getElementById('btn-watch-ad-revive') as HTMLButtonElement | null;
    this.retryCheckpointBtn = document.getElementById('btn-retry-checkpoint') as HTMLButtonElement | null;
    this.freshRunBtn = document.getElementById('btn-fresh-run') as HTMLButtonElement | null;

    this.metaBreadcrumbsPillEl = document.getElementById('meta-breadcrumbs-pill');
    this.worldShortcutBtns = Array.from(
      document.querySelectorAll<HTMLButtonElement>('#world-shortcut-row button[data-world-shortcut]')
    );
    this.worldShortcutBtns.forEach((btn) => {
      if (btn.dataset.worldShortcut === 'cathedral') {
        btn.dataset.worldShortcut = 'newyork';
        btn.textContent = 'W3 NEW YORK';
        btn.title = 'New York Rooftops';
      }
    });

    this.bossHudEl = document.getElementById('boss-hud');
    this.bossNameEl = document.getElementById('boss-name');
    this.bossSubtitleEl = document.getElementById('boss-subtitle');
    this.bossHpFillEl = document.getElementById('boss-hp-fill');
    this.bossPhaseTagEl = document.getElementById('boss-phase-tag');

    this.bossIntroOverlayEl = document.getElementById('boss-intro-overlay');
    this.bossIntroKickerEl = document.getElementById('boss-intro-kicker');
    this.bossIntroNameEl = document.getElementById('boss-intro-name');
    this.bossIntroSubtitleEl = document.getElementById('boss-intro-subtitle');

    this.perkSlotEls = Array.from(
      document.querySelectorAll<HTMLElement>('#perk-slots-hud .perk-hud-slot')
    );

    this.weaponStanceHudEl = document.getElementById('weapon-stance-hud');
    this.stancePopgunEl = document.getElementById('stance-popgun');
    this.stanceGlacierEl = document.getElementById('stance-glacier');
    this.stancePrismEl = document.getElementById('stance-prism');
    this.stanceShivEl = document.getElementById('stance-shiv');
    this.quickShivPillEl = document.getElementById('quick-shiv-pill');

    this.crosshairDot = document.getElementById('crosshair-dot')!;
    this.mountDynamicCrosshairTicks();
    this.mountSpeedMotionBlur();
    this.goldLockRing = document.getElementById('gold-lock-ring');
    this.fizzArcFill = document.getElementById('fizz-arc-fill') as SVGPathElement | null;
    this.fizzArcSegs = document.getElementById('fizz-arc-segs') as SVGPathElement | null;
    this.glideArcGroup = document.getElementById('glide-arc-group') as SVGGElement | null;
    this.glideArcFill = document.getElementById('glide-arc-fill') as SVGPathElement | null;
    this.focusArcGroup = document.getElementById('focus-arc-group') as SVGGElement | null;
    this.focusArcFill = document.getElementById('focus-arc-fill') as SVGPathElement | null;
    this.perkDraftBannerEl = document.getElementById('perk-draft-banner');
    this.perkDraftCardsEl = document.getElementById('perk-draft-cards');
    this.perkSwapPromptEl = document.getElementById('perk-swap-prompt');
    this.perkOwnedStripEl = document.getElementById('perk-owned-strip');
    this.threatChevrons = Array.from(
      document.querySelectorAll<HTMLElement>('#threat-ring .threat-chevron')
    );

    this.killFeed = document.getElementById('kill-feed')!;
    this.hitmarker = document.getElementById('hitmarker')!;
    this.damageVignette = document.getElementById('damage-vignette')!;
    this.rushVignette = document.getElementById('rush-vignette')!;
    this.infraredVignette = document.getElementById('infrared-vignette');

    this.muteBtn = document.getElementById('mute-btn') as HTMLButtonElement | null;
    this.fovSlider = document.getElementById('fov-slider') as HTMLInputElement | null;
    this.fovValueEl = document.getElementById('fov-value');
    this.sensitivitySlider = document.getElementById('sensitivity-slider') as HTMLInputElement | null;
    this.sensitivityValue = document.getElementById('sensitivity-value');
    this.volumeSlider = document.getElementById('volume-slider') as HTMLInputElement | null;
    this.volumeValueEl = document.getElementById('volume-value');

    this.touchControlsEl = document.getElementById('touch-controls');
    this.touchJoystickZoneEl = document.getElementById('touch-joystick-zone');
    this.touchJoystickBaseEl = document.getElementById('touch-joystick-base');
    this.touchJoystickKnobEl = document.getElementById('touch-joystick-knob');
    this.touchAimZoneEl = document.getElementById('touch-aim-zone');
    this.touchFireBtn = document.getElementById('touch-btn-fire') as HTMLButtonElement | null;
    this.touchRailgunBtn = document.getElementById('touch-btn-railgun') as HTMLButtonElement | null;
    this.touchJumpBtn = document.getElementById('touch-btn-jump') as HTMLButtonElement | null;
    this.touchSlideBtn = document.getElementById('touch-btn-slide') as HTMLButtonElement | null;
    this.touchShivBtn = document.getElementById('touch-btn-shiv') as HTMLButtonElement | null;
    this.touchSwapBtn = document.getElementById('touch-btn-swap') as HTMLButtonElement | null;

    this.isTouchDevice = this.detectTouchDevice();
    this.initPigeonsHudElements();
    this.initTouchDeviceWatchers();
    this.initClickIsolation();
    this.updateTouchControlsVisibility(false);
    const defaultMaxFeathers = this.isTouchDevice
      ? GameConfig.mobile.maxFeathers
      : GameConfig.player.maxFeathers;
    this.updateFeathers(defaultMaxFeathers, defaultMaxFeathers);
    this.updateWeaponStance('popgun', true);
  }

  private initPigeonsHudElements(): void {
    if (typeof document === 'undefined') return;

    if (!document.getElementById('corked-pigeons-hud-style')) {
      const styleEl = document.createElement('style');
      styleEl.id = 'corked-pigeons-hud-style';
      styleEl.textContent = PIGEONS_HUD_STYLE;
      document.head.appendChild(styleEl);
    }

    const existingCounter = document.getElementById('birds-left-counter');
    if (existingCounter) {
      this.birdsLeftCounterEl = existingCounter;
    } else {
      const counter = document.createElement('div');
      counter.id = 'birds-left-counter';
      counter.className = 'birds-left-counter';
      counter.hidden = true;
      counter.textContent = '0 LEFT';
      const topRightHud = this.hudOverlay.querySelector('.top-right-hud');
      const waveTrack = topRightHud?.querySelector('.wave-progress-track');
      if (waveTrack) {
        waveTrack.insertAdjacentElement('afterend', counter);
      } else if (topRightHud) {
        topRightHud.appendChild(counter);
      }
      this.birdsLeftCounterEl = counter;
    }

    const existingMutatorPill = document.getElementById('wave-mutator-pill');
    if (existingMutatorPill) {
      this.waveMutatorPillEl = existingMutatorPill;
      this.waveMutatorPillNameEl = existingMutatorPill.querySelector('.wave-mutator-pill-name');
      this.waveMutatorPillEffectEl = existingMutatorPill.querySelector('.wave-mutator-pill-effect');
    } else {
      const pill = document.createElement('div');
      pill.id = 'wave-mutator-pill';
      pill.className = 'wave-mutator-pill';
      pill.hidden = true;

      const nameEl = document.createElement('span');
      nameEl.className = 'wave-mutator-pill-name';
      const effectEl = document.createElement('span');
      effectEl.className = 'wave-mutator-pill-effect';
      pill.append(nameEl, effectEl);

      if (this.birdsLeftCounterEl) {
        this.birdsLeftCounterEl.insertAdjacentElement('afterend', pill);
      } else {
        const topRightHud = this.hudOverlay.querySelector('.top-right-hud');
        const waveTrack = topRightHud?.querySelector('.wave-progress-track');
        if (waveTrack) {
          waveTrack.insertAdjacentElement('afterend', pill);
        } else if (topRightHud) {
          topRightHud.appendChild(pill);
        }
      }
      this.waveMutatorPillEl = pill;
      this.waveMutatorPillNameEl = nameEl;
      this.waveMutatorPillEffectEl = effectEl;
    }

    const existingLayer = document.getElementById('straggler-locator-layer');
    const layer = existingLayer ?? document.createElement('div');
    if (!existingLayer) {
      layer.id = 'straggler-locator-layer';
      layer.className = 'straggler-locator-layer';
      layer.setAttribute('aria-hidden', 'true');
      this.hudOverlay.appendChild(layer);
    }
    this.stragglerPips.length = 0;

    const existingPips = Array.from(layer.querySelectorAll<HTMLElement>('.straggler-pip'));
    for (let i = 0; i < MAX_STRAGGLER_PIPS; i++) {
      let pip = existingPips[i];
      if (!pip) {
        pip = document.createElement('div');
        pip.className = 'straggler-pip';
        pip.hidden = true;
        const arrow = document.createElement('span');
        arrow.className = 'straggler-pip-arrow';
        arrow.innerHTML =
          '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">' +
          '<path d="M8 1.5L14 12.5L8 9.5L2 12.5Z" fill="currentColor" stroke="#0f0d0c" stroke-width="1.4" stroke-linejoin="round"/>' +
          '</svg>';
        const dist = document.createElement('span');
        dist.className = 'straggler-pip-dist';
        dist.textContent = '0M';
        pip.appendChild(arrow);
        pip.appendChild(dist);
        layer.appendChild(pip);
        this.stragglerPips.push({ root: pip, arrow, dist });
      } else {
        const arrow =
          pip.querySelector<HTMLElement>('.straggler-pip-arrow') ?? document.createElement('span');
        const dist =
          pip.querySelector<HTMLElement>('.straggler-pip-dist') ?? document.createElement('span');
        pip.hidden = true;
        this.stragglerPips.push({ root: pip, arrow, dist });
      }
    }
    this.hudOverlay.dataset.stragglerCount = '0';

    // 50% Phase Notch inside boss HP track
    const bossHpTrack = this.bossHudEl?.querySelector<HTMLElement>('.boss-hp-track');
    if (bossHpTrack && !bossHpTrack.querySelector('.boss-hp-notch')) {
      const notch = document.createElement('div');
      notch.className = 'boss-hp-notch';
      notch.setAttribute('aria-hidden', 'true');
      bossHpTrack.appendChild(notch);
    }

    // Off-screen directional Boss chevron indicator
    const existingBossInd = document.getElementById('boss-offscreen-indicator');
    if (existingBossInd) {
      this.bossOffscreenIndicatorEl = existingBossInd;
      this.bossOffscreenArrowEl = existingBossInd.querySelector('.boss-offscreen-arrow');
      this.bossOffscreenTagEl = existingBossInd.querySelector('.boss-offscreen-tag');
    } else {
      const bossInd = document.createElement('div');
      bossInd.id = 'boss-offscreen-indicator';
      bossInd.className = 'boss-offscreen-indicator';
      bossInd.hidden = true;
      bossInd.setAttribute('aria-hidden', 'true');

      const arrow = document.createElement('span');
      arrow.className = 'boss-offscreen-arrow';
      arrow.innerHTML =
        '<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true">' +
        '<path d="M10 1.5L18.5 16.5L10 12.2L1.5 16.5Z" fill="#ef4444" stroke="#ffd32a" stroke-width="1.6" stroke-linejoin="round"/>' +
        '</svg>';

      const tag = document.createElement('span');
      tag.className = 'boss-offscreen-tag';
      tag.textContent = 'BOSS 0M';

      bossInd.append(arrow, tag);
      this.hudOverlay.appendChild(bossInd);
      this.bossOffscreenIndicatorEl = bossInd;
      this.bossOffscreenArrowEl = arrow;
      this.bossOffscreenTagEl = tag;
    }

    // Non-intrusive Gold-tier perk proc flash near reticle
    const existingGoldFlash = document.getElementById('gold-proc-flash');
    if (existingGoldFlash) {
      this.goldProcFlashEl = existingGoldFlash;
    } else {
      const goldFlash = document.createElement('div');
      goldFlash.id = 'gold-proc-flash';
      goldFlash.className = 'gold-proc-flash';
      goldFlash.setAttribute('aria-hidden', 'true');
      this.hudOverlay.appendChild(goldFlash);
      this.goldProcFlashEl = goldFlash;
    }

    // Boss Defeat Reward Showcase overlay
    const existingReward = document.getElementById('boss-reward-overlay');
    if (existingReward) {
      this.bossRewardOverlayEl = existingReward;
      this.bossRewardTitleEl = existingReward.querySelector('.boss-reward-title');
      this.bossRewardCurrenciesEl = existingReward.querySelector('.boss-reward-currencies');
      this.bossRewardUnlocksEl = existingReward.querySelector('.boss-reward-unlocks');
      this.bossRewardNextEl = existingReward.querySelector('.boss-reward-next');
      this.bossRewardProgressFillEl = existingReward.querySelector('.boss-reward-progress-fill');
    } else {
      const overlay = document.createElement('div');
      overlay.id = 'boss-reward-overlay';
      overlay.className = 'boss-reward-overlay';
      overlay.hidden = true;
      overlay.setAttribute('aria-live', 'polite');

      const card = document.createElement('div');
      card.className = 'boss-reward-card';

      const kicker = document.createElement('div');
      kicker.className = 'boss-reward-kicker';
      kicker.textContent = 'BOSS VANQUISHED';

      const title = document.createElement('div');
      title.className = 'boss-reward-title';

      const currencies = document.createElement('div');
      currencies.className = 'boss-reward-currencies';

      const unlocks = document.createElement('div');
      unlocks.className = 'boss-reward-unlocks';

      const nextEl = document.createElement('div');
      nextEl.className = 'boss-reward-next';

      const continueBtn = document.createElement('button');
      continueBtn.type = 'button';
      continueBtn.className = 'boss-reward-continue-btn';
      continueBtn.textContent = '[SPACE / CLICK] CONTINUE';
      continueBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks?.onDismissBossReward?.();
      });

      const progressTrack = document.createElement('div');
      progressTrack.className = 'boss-reward-progress-track';
      const progressFill = document.createElement('div');
      progressFill.className = 'boss-reward-progress-fill';
      progressTrack.appendChild(progressFill);

      card.append(kicker, title, currencies, unlocks, nextEl, continueBtn, progressTrack);
      overlay.appendChild(card);
      overlay.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks?.onDismissBossReward?.();
      });

      this.hudOverlay.appendChild(overlay);
      this.bossRewardOverlayEl = overlay;
      this.bossRewardTitleEl = title;
      this.bossRewardCurrenciesEl = currencies;
      this.bossRewardUnlocksEl = unlocks;
      this.bossRewardNextEl = nextEl;
      this.bossRewardProgressFillEl = progressFill;
    }

    // Floating Damage Popup Layer
    const existingPopupLayer = document.getElementById('damage-popup-layer');
    if (existingPopupLayer) {
      this.damagePopupLayerEl = existingPopupLayer;
    } else {
      const popupLayer = document.createElement('div');
      popupLayer.id = 'damage-popup-layer';
      popupLayer.className = 'damage-popup-layer';
      popupLayer.setAttribute('aria-hidden', 'true');
      this.hudOverlay.appendChild(popupLayer);
      this.damagePopupLayerEl = popupLayer;
    }

    // Active weapon pill inside bottom-right weapon stance bar
    if (this.weaponStanceHudEl && !document.getElementById('stance-active-badge')) {
      const stanceRow = this.weaponStanceHudEl.querySelector('.stance-row');
      if (stanceRow) {
        const badge = document.createElement('span');
        badge.id = 'stance-active-badge';
        badge.className = 'stance-active-badge';
        badge.hidden = true;
        stanceRow.appendChild(badge);
        this.stanceActiveBadgeEl = badge;
      }
    }

    this.mountWeaponWheelElements();
  }

  private mountWeaponWheelElements(): void {
    if (typeof document === 'undefined' || !this.hudOverlay) return;

    if (!document.getElementById('weapon-wheel-vignette')) {
      const vignette = document.createElement('div');
      vignette.id = 'weapon-wheel-vignette';
      vignette.className = 'weapon-wheel-vignette';
      vignette.hidden = true;
      vignette.setAttribute('aria-hidden', 'true');
      this.hudOverlay.appendChild(vignette);
      this.weaponWheelVignetteEl = vignette;
    } else {
      this.weaponWheelVignetteEl = document.getElementById('weapon-wheel-vignette');
    }

    const existingWheel = document.getElementById('weapon-wheel-overlay');
    if (existingWheel) {
      this.weaponWheelOverlayEl = existingWheel;
      return;
    }

    const overlay = document.createElement('div');
    overlay.id = 'weapon-wheel-overlay';
    overlay.className = 'weapon-wheel-overlay';
    overlay.hidden = true;
    overlay.setAttribute('aria-hidden', 'true');

    const container = document.createElement('div');
    container.className = 'weapon-wheel-container';

    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', '0 0 430 430');
    svg.setAttribute('class', 'weapon-wheel-svg');

    const cx = 215;
    const cy = 215;
    const rIn = 82;
    const rOut = 194;
    const rText = 139;
    const count = WEAPON_WHEEL_SLOTS.length;
    const sector = (Math.PI * 2) / count;
    const gap = 0.036;

    this.weaponWheelWedgeEls = [];

    for (let i = 0; i < count; i++) {
      const meta = WEAPON_WHEEL_SLOTS[i];
      const centerAngle = -Math.PI / 2 + i * sector;
      const a0 = centerAngle - sector * 0.5 + gap * 0.5;
      const a1 = centerAngle + sector * 0.5 - gap * 0.5;

      const x0Out = cx + rOut * Math.cos(a0);
      const y0Out = cy + rOut * Math.sin(a0);
      const x1Out = cx + rOut * Math.cos(a1);
      const y1Out = cy + rOut * Math.sin(a1);
      const x1In = cx + rIn * Math.cos(a1);
      const y1In = cy + rIn * Math.sin(a1);
      const x0In = cx + rIn * Math.cos(a0);
      const y0In = cy + rIn * Math.sin(a0);

      const d = [
        `M ${x0Out.toFixed(2)} ${y0Out.toFixed(2)}`,
        `A ${rOut} ${rOut} 0 0 1 ${x1Out.toFixed(2)} ${y1Out.toFixed(2)}`,
        `L ${x1In.toFixed(2)} ${y1In.toFixed(2)}`,
        `A ${rIn} ${rIn} 0 0 0 ${x0In.toFixed(2)} ${y0In.toFixed(2)}`,
        'Z',
      ].join(' ');

      const g = document.createElementNS(svgNs, 'g');
      g.setAttribute('class', 'ww-wedge');
      g.dataset.slot = meta.slot;
      g.style.setProperty('--ww-accent', meta.accent);

      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('class', 'ww-wedge-path');
      path.setAttribute('d', d);

      const tx = cx + rText * Math.cos(centerAngle);
      const ty = cy + rText * Math.sin(centerAngle);

      const keyText = document.createElementNS(svgNs, 'text');
      keyText.setAttribute('class', 'ww-wedge-key');
      keyText.setAttribute('x', tx.toFixed(1));
      keyText.setAttribute('y', (ty - 10).toFixed(1));
      keyText.textContent = meta.keyLabel;

      const labelText = document.createElementNS(svgNs, 'text');
      labelText.setAttribute('class', 'ww-wedge-label');
      labelText.setAttribute('x', tx.toFixed(1));
      labelText.setAttribute('y', (ty + 5).toFixed(1));
      labelText.textContent = meta.name.split(' ').slice(-1)[0];

      const lockText = document.createElementNS(svgNs, 'text');
      lockText.setAttribute('class', 'ww-wedge-lock');
      lockText.setAttribute('x', tx.toFixed(1));
      lockText.setAttribute('y', (ty + 19).toFixed(1));
      lockText.textContent = 'LOCKED';
      lockText.setAttribute('visibility', 'hidden');

      g.append(path, keyText, labelText, lockText);
      svg.appendChild(g);
      this.weaponWheelWedgeEls.push(g);
    }

    const hub = document.createElement('div');
    hub.className = 'ww-center-hub';

    const hubKey = document.createElement('div');
    hubKey.className = 'ww-hub-key';

    const hubName = document.createElement('div');
    hubName.className = 'ww-hub-name';

    const hubTagline = document.createElement('div');
    hubTagline.className = 'ww-hub-tagline';

    const slowMoTag = document.createElement('div');
    slowMoTag.className = 'ww-hub-slowmo';
    slowMoTag.textContent = '0.22x SLOW-MO';
    slowMoTag.hidden = true;

    hub.append(hubKey, hubName, hubTagline, slowMoTag);

    const cursorDot = document.createElement('div');
    cursorDot.className = 'ww-cursor-dot';

    container.append(svg, hub, cursorDot);
    overlay.appendChild(container);
    this.hudOverlay.appendChild(overlay);

    this.weaponWheelOverlayEl = overlay;
    this.weaponWheelHubEl = hub;
    this.weaponWheelHubKeyEl = hubKey;
    this.weaponWheelHubNameEl = hubName;
    this.weaponWheelHubTaglineEl = hubTagline;
    this.weaponWheelSlowMoTagEl = slowMoTag;
    this.weaponWheelCursorDotEl = cursorDot;
  }

  private detectTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    const hasCoarse =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const hasTouchEvent = 'ontouchstart' in window;
    const hasTouchPoints =
      typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
    return hasCoarse || hasTouchEvent || hasTouchPoints;
  }

  private initTouchDeviceWatchers(): void {
    if (typeof window === 'undefined') return;
    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(pointer: coarse)');
      const onChange = () => {
        this.isTouchDevice = this.detectTouchDevice();
        this.updateTouchControlsVisibility(this.currentScreen === 'playing');
      };
      mql.addEventListener?.('change', onChange);
    }
    if (!this.isTouchDevice) {
      const onFirstTouch = () => {
        this.isTouchDevice = true;
        this.updateTouchControlsVisibility(this.currentScreen === 'playing');
      };
      window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    }
  }

  private updateTouchControlsVisibility(isPlaying: boolean): void {
    const show = isPlaying && this.isTouchDevice;
    if (this.touchControlsEl) {
      this.touchControlsEl.hidden = !show;
      this.touchControlsEl.dataset.active = String(show);
    }
    if (!show) {
      this.resetTouchState();
    }
  }

  private initClickIsolation(): void {
    const stopProp = (e: Event) => e.stopPropagation();
    const panels = [
      this.settingsDrawerEl,
      this.wardrobeDrawerEl,
      this.pauseMenuEl,
      this.titleScreenEl,
      this.skipWarmupBtn,
      this.perkDraftBannerEl,
      this.bossRewardOverlayEl,
      this.touchControlsEl,
    ];
    for (const p of panels) {
      if (!p) continue;
      p.addEventListener('click', stopProp);
      p.addEventListener('mousedown', stopProp);
      p.addEventListener('pointerdown', stopProp);
    }
  }

  public setScreen(screen: GameScreen, pointerLocked: boolean): void {
    this.currentScreen = screen;
    const isPlaying = screen === 'playing';

    if (this.titleScreenEl) {
      this.titleScreenEl.style.display = screen === 'title' ? 'flex' : 'none';
    }
    if (this.pauseMenuEl) {
      this.pauseMenuEl.hidden = screen !== 'paused';
    }
    if (this.deathScreenEl) {
      this.deathScreenEl.hidden = screen !== 'dead';
    }
    if (screen === 'playing' || screen === 'dead') {
      this.openSettingsDrawer(false);
      this.openWardrobeDrawer(false);
    }

    this.hudOverlay.dataset.active = String(isPlaying);
    this.hudOverlay.dataset.pointerLocked = String(pointerLocked);
    this.updateTouchControlsVisibility(isPlaying);
    if (!isPlaying) {
      this.rushVignette.classList.remove('active');
      this.updateInfraredVisor(false);
      this.updateSpeedLines(0);
      this.updateStragglerIndicators([], 0);
      this.showBossIntroOverlay(false);
      this.showBossRewardOverlay(false);
      this.closeWeaponWheel();
      if (this.bossOffscreenIndicatorEl) {
        this.bossOffscreenIndicatorEl.hidden = true;
      }
      if (this.goldProcFlashEl) {
        this.goldProcFlashEl.classList.remove('show');
      }
    }
  }

  public setActive(active: boolean, pointerLocked: boolean = active): void {
    if (this.currentScreen === 'dead') {
      this.hudOverlay.dataset.pointerLocked = String(pointerLocked);
      return;
    }
    if (active) {
      this.setScreen('playing', pointerLocked);
    } else if (this.currentScreen === 'playing') {
      this.setScreen('paused', false);
    } else {
      this.setScreen(this.currentScreen, pointerLocked);
    }
  }

  public openSettingsDrawer(open: boolean): void {
    if (!this.settingsDrawerEl) return;
    this.settingsDrawerEl.hidden = !open;
    if (open) {
      this.openWardrobeDrawer(false);
    }
  }

  public openWardrobeDrawer(open: boolean): void {
    if (!this.wardrobeDrawerEl) return;
    this.wardrobeDrawerEl.hidden = !open;
    if (open) {
      this.openSettingsDrawer(false);
      this.renderWardrobeDrawer();
    }
  }

  public setWardrobeLoadout(
    loadout: WardrobeLoadout,
    unlockedWardrobeIds?: readonly WardrobeItemId[]
  ): void {
    this.wardrobeLoadout = { ...loadout };
    if (unlockedWardrobeIds !== undefined) {
      this.unlockedWardrobeIds = new Set(unlockedWardrobeIds);
    }
    this.renderWardrobeDrawer();
  }

  public bindMenuActions(
    callbacks: HUDMenuCallbacks,
    initial: {
      fov: number;
      sens: number;
      volume: number;
      muted: boolean;
      finish?: WardrobeFinish;
      wardrobeLoadout: WardrobeLoadout;
      unlockedWardrobeIds?: readonly WardrobeItemId[];
    }
  ): void {
    this.callbacks = callbacks;

    if (this.fovSlider) {
      this.fovSlider.value = String(Math.round(initial.fov));
    }
    if (this.fovValueEl) {
      this.fovValueEl.textContent = `${Math.round(initial.fov)}°`;
    }
    if (this.sensitivitySlider) {
      this.sensitivitySlider.value = String(initial.sens);
    }
    if (this.sensitivityValue) {
      this.sensitivityValue.textContent = `${initial.sens.toFixed(2)}×`;
    }
    if (this.volumeSlider) {
      const pct = Math.round(initial.volume * 100);
      this.volumeSlider.value = String(pct);
      if (this.volumeValueEl) this.volumeValueEl.textContent = `${pct}%`;
    }
    this.setMuted(initial.muted);
    this.setWardrobeLoadout(initial.wardrobeLoadout, initial.unlockedWardrobeIds);

    if (this.menusBound) return;
    this.menusBound = true;

    document.getElementById('btn-play-survival')?.addEventListener('click', () => {
      this.callbacks?.onPlaySurvival();
    });
    const classicBtn = document.getElementById('btn-play-classic') as HTMLButtonElement | null;
    classicBtn?.addEventListener('click', () => {
      if (classicBtn.disabled) return;
      this.callbacks?.onPlayClassic();
    });
    this.skipWarmupBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks?.onSkipWarmup?.();
    });
    document.getElementById('btn-wardrobe')?.addEventListener('click', () => {
      this.openWardrobeDrawer(Boolean(this.wardrobeDrawerEl?.hidden));
    });
    document.getElementById('btn-settings')?.addEventListener('click', () => {
      this.openSettingsDrawer(Boolean(this.settingsDrawerEl?.hidden));
    });
    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
      this.openSettingsDrawer(false);
    });
    document.getElementById('btn-close-wardrobe')?.addEventListener('click', () => {
      this.openWardrobeDrawer(false);
    });

    document.getElementById('btn-resume')?.addEventListener('click', () => {
      this.callbacks?.onResume();
    });
    document.getElementById('btn-pause-restart')?.addEventListener('click', () => {
      this.callbacks?.onRestart();
    });
    document.getElementById('btn-pause-wardrobe')?.addEventListener('click', () => {
      this.openWardrobeDrawer(true);
    });
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => {
      this.openSettingsDrawer(true);
    });
    document.getElementById('btn-quit-title')?.addEventListener('click', () => {
      this.callbacks?.onQuitToTitle();
    });

    this.watchAdReviveBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.watchAdReviveBtn?.disabled) return;
      this.callbacks?.onWatchAdRevive?.();
    });
    this.retryCheckpointBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      (this.callbacks?.onRetryCheckpoint ?? this.callbacks?.onRestart)?.();
    });
    this.freshRunBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks?.onRestart();
    });
    document.getElementById('death-quit-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks?.onQuitToTitle();
    });

    this.worldShortcutBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.disabled) return;
        const rawWorld = btn.dataset.worldShortcut;
        const worldId: WorldId | undefined =
          rawWorld === 'cathedral'
            ? 'newyork'
            : (rawWorld as WorldId | undefined);
        if (!worldId) return;
        this.worldShortcutBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        this.callbacks?.onSelectWorldShortcut?.(worldId);
      });
    });

    this.muteBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks?.onMuteToggle();
    });

    if (this.fovSlider) {
      const onFov = () => {
        if (!this.fovSlider) return;
        const val = Math.max(
          GameConfig.player.minFov,
          Math.min(GameConfig.player.maxFov, Number.parseFloat(this.fovSlider.value) || 92)
        );
        if (this.fovValueEl) this.fovValueEl.textContent = `${Math.round(val)}°`;
        this.callbacks?.onFovChange(val);
      };
      this.fovSlider.addEventListener('input', onFov);
      this.fovSlider.addEventListener('change', onFov);
    }

    if (this.sensitivitySlider) {
      const onSens = () => {
        if (!this.sensitivitySlider) return;
        const val = Math.min(2.0, Math.max(0.2, Number.parseFloat(this.sensitivitySlider.value) || 1.0));
        if (this.sensitivityValue) this.sensitivityValue.textContent = `${val.toFixed(2)}×`;
        this.callbacks?.onSensitivityChange(val);
      };
      this.sensitivitySlider.addEventListener('input', onSens);
      this.sensitivitySlider.addEventListener('change', onSens);
    }

    if (this.volumeSlider) {
      const onVol = () => {
        if (!this.volumeSlider) return;
        const pct = Math.min(100, Math.max(0, Number.parseFloat(this.volumeSlider.value) || 0));
        if (this.volumeValueEl) this.volumeValueEl.textContent = `${Math.round(pct)}%`;
        this.callbacks?.onVolumeChange(pct / 100);
      };
      this.volumeSlider.addEventListener('input', onVol);
      this.volumeSlider.addEventListener('change', onVol);
    }

    this.wardrobeTabBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tab = btn.dataset.wardrobeTab as WardrobeCategory | undefined;
        if (!tab) return;
        this.setActiveWardrobeTab(tab);
      });
    });
  }

  private setActiveWardrobeTab(tab: WardrobeCategory): void {
    this.activeWardrobeTab = tab;
    this.renderWardrobeDrawer();
  }

  private isWardrobeItemUnlocked(item: WardrobeItemMeta): boolean {
    return this.unlockedWardrobeIds.has(item.id);
  }

  private isWardrobeItemEquipped(item: WardrobeItemMeta): boolean {
    switch (item.category) {
      case 'popgun':
        return this.wardrobeLoadout.popgun === item.id;
      case 'shiv':
        return this.wardrobeLoadout.shiv === item.id;
      case 'wingBling':
        return this.wardrobeLoadout.wingBling === item.id;
    }
  }

  private equipWardrobeItem(item: WardrobeItemMeta): void {
    if (!this.isWardrobeItemUnlocked(item)) {
      this.callbacks?.onWardrobeUnlockRequest?.(item);
      return;
    }

    if (item.category === 'popgun') {
      this.wardrobeLoadout = {
        ...this.wardrobeLoadout,
        popgun: item.id as PopgunVariantId,
      };
    } else if (item.category === 'shiv') {
      this.wardrobeLoadout = {
        ...this.wardrobeLoadout,
        shiv: item.id as ShivVariantId,
      };
    } else {
      this.wardrobeLoadout = {
        ...this.wardrobeLoadout,
        wingBling: item.id as WingBlingId,
      };
    }

    this.renderWardrobeDrawer();
    this.callbacks?.onWardrobeLoadoutChange({ ...this.wardrobeLoadout });
    if (item.category === 'popgun' && item.dioramaFinish) {
      this.callbacks?.onWardrobeChange?.(item.dioramaFinish);
    }
  }

  private renderWardrobeDrawer(): void {
    this.wardrobeTabBtns.forEach((btn) => {
      const isActive = btn.dataset.wardrobeTab === this.activeWardrobeTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    this.renderWardrobeItems();
    this.renderWardrobeSummary();
  }

  private renderWardrobeItems(): void {
    if (!this.wardrobeListEl) return;
    this.wardrobeListEl.replaceChildren();

    const items = WARDROBE_CATALOG.filter(
      (item) => item.category === this.activeWardrobeTab
    );

    items.forEach((item) => {
      const equipped = this.isWardrobeItemEquipped(item);
      const unlocked = this.isWardrobeItemUnlocked(item);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wardrobe-item';
      if (equipped) btn.classList.add('active');
      if (!unlocked) btn.classList.add('locked');

      btn.dataset.wardrobeId = item.id;
      btn.dataset.wardrobeCategory = item.category;
      btn.dataset.equipped = String(equipped);
      btn.dataset.unlocked = String(unlocked);
      if (item.dioramaFinish) {
        btn.dataset.finish = item.dioramaFinish;
      }
      btn.setAttribute('aria-pressed', String(equipped));

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.setAttribute('aria-hidden', 'true');
      swatch.style.setProperty('--swatch-primary', item.swatchPrimary);
      swatch.style.setProperty('--swatch-accent', item.swatchAccent);

      const copy = document.createElement('span');
      copy.className = 'wardrobe-item-copy';

      const topRow = document.createElement('span');
      topRow.className = 'wardrobe-item-top';

      const title = document.createElement('strong');
      title.textContent = item.name;
      topRow.appendChild(title);

      if (equipped) {
        const badge = document.createElement('span');
        badge.className = 'wardrobe-badge equipped';
        badge.textContent = 'EQUIPPED';
        topRow.appendChild(badge);
      } else if (!unlocked) {
        const badge = document.createElement('span');
        badge.className = 'wardrobe-badge locked';
        badge.textContent = 'LOCKED';
        topRow.appendChild(badge);
      }

      const tagline = document.createElement('small');
      tagline.textContent = item.tagline;

      copy.append(topRow, tagline);
      btn.append(swatch, copy);

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.equipWardrobeItem(item);
      });

      this.wardrobeListEl!.appendChild(btn);
    });
  }

  private renderWardrobeSummary(): void {
    if (!this.wardrobeLoadoutSummaryEl) return;
    this.wardrobeLoadoutSummaryEl.replaceChildren();

    const kicker = document.createElement('div');
    kicker.className = 'wardrobe-summary-kicker';
    kicker.textContent = 'ACTIVE WING KIT';

    const grid = document.createElement('div');
    grid.className = 'wardrobe-summary-grid';

    const slots: Array<{ label: string; category: WardrobeCategory; id: WardrobeItemId }> = [
      { label: 'POPGUN', category: 'popgun', id: this.wardrobeLoadout.popgun },
      { label: 'SHIV', category: 'shiv', id: this.wardrobeLoadout.shiv },
      { label: 'BLING', category: 'wingBling', id: this.wardrobeLoadout.wingBling },
    ];

    slots.forEach((slot) => {
      const meta = WARDROBE_CATALOG.find(
        (item) => item.category === slot.category && item.id === slot.id
      );
      const chip = document.createElement('div');
      chip.className = 'wardrobe-summary-chip';
      chip.style.setProperty('--chip-accent', meta?.swatchPrimary ?? '#d95d39');

      const labelEl = document.createElement('span');
      labelEl.textContent = slot.label;

      const nameEl = document.createElement('strong');
      nameEl.textContent = meta?.name ?? String(slot.id);
      nameEl.title = meta?.name ?? String(slot.id);

      chip.append(labelEl, nameEl);
      grid.appendChild(chip);
    });

    this.wardrobeLoadoutSummaryEl.append(kicker, grid);
  }

  public updateFeathers(
    feathers: number,
    maxFeathers: number = GameConfig.player.maxFeathers
  ): void {
    const safeMax = Math.max(0, Math.round(maxFeathers));
    const clamped = Math.max(0, Math.min(safeMax, Math.round(feathers)));
    const prevFeathers = this.lastFeathers;
    const broke = prevFeathers !== -1 && clamped < prevFeathers;
    const healed = prevFeathers !== -1 && clamped > prevFeathers;
    this.lastFeathers = clamped;

    const countStr = String(clamped);
    this.feathersContainer.dataset.feathers = countStr;
    this.hudOverlay.dataset.feathers = countStr;

    let html = '';
    for (let i = 0; i < safeMax; i++) {
      if (i < clamped) {
        const justHealed = healed && i >= prevFeathers;
        html += `<span class="feather-slot intact${justHealed ? ' just-healed' : ''}">${FEATHER_SVG}</span>`;
      } else {
        // Broken slot intentionally contains zero <svg> elements
        html += '<span class="feather-slot broken" aria-hidden="true"></span>';
      }
    }
    this.feathersContainer.innerHTML = html;

    if (this.featherCountEl) {
      this.featherCountEl.textContent = `${clamped}/${safeMax}`;
    }
    if (this.bottomLeftHudEl) {
      this.bottomLeftHudEl.dataset.critical = String(clamped > 0 && clamped <= 1);
    }
    if (broke) {
      this.triggerMugshotMood('hurt', 340);
    } else {
      this.refreshPigeonMugshot();
    }

    if (broke) {
      if (this.featherBreakTimeoutId !== null) {
        window.clearTimeout(this.featherBreakTimeoutId);
      }
      this.feathersContainer.classList.remove('feather-break');
      void this.feathersContainer.offsetWidth;
      this.feathersContainer.classList.add('feather-break');
      this.featherBreakTimeoutId = window.setTimeout(() => {
        this.feathersContainer.classList.remove('feather-break');
        this.featherBreakTimeoutId = null;
      }, 280);

      if (this.bottomLeftHudEl) {
        if (this.featherHitTimeoutId !== null) {
          window.clearTimeout(this.featherHitTimeoutId);
        }
        if (this.featherHealTimeoutId !== null) {
          window.clearTimeout(this.featherHealTimeoutId);
          this.featherHealTimeoutId = null;
        }
        this.bottomLeftHudEl.classList.remove('hit-flash', 'heal-pulse');
        void this.bottomLeftHudEl.offsetWidth;
        this.bottomLeftHudEl.dataset.healthState = 'hit';
        this.bottomLeftHudEl.classList.add('hit-flash');
        this.featherHitTimeoutId = window.setTimeout(() => {
          if (this.bottomLeftHudEl) {
            this.bottomLeftHudEl.classList.remove('hit-flash');
            this.bottomLeftHudEl.dataset.healthState = 'normal';
          }
          this.featherHitTimeoutId = null;
        }, 340);
      }
    } else if (healed && this.bottomLeftHudEl) {
      if (this.featherHealTimeoutId !== null) {
        window.clearTimeout(this.featherHealTimeoutId);
      }
      if (this.featherHitTimeoutId !== null) {
        window.clearTimeout(this.featherHitTimeoutId);
        this.featherHitTimeoutId = null;
      }
      this.bottomLeftHudEl.classList.remove('hit-flash', 'heal-pulse');
      void this.bottomLeftHudEl.offsetWidth;
      this.bottomLeftHudEl.dataset.healthState = 'heal';
      this.bottomLeftHudEl.classList.add('heal-pulse');
      this.featherHealTimeoutId = window.setTimeout(() => {
        if (this.bottomLeftHudEl) {
          this.bottomLeftHudEl.classList.remove('heal-pulse');
          this.bottomLeftHudEl.dataset.healthState = 'normal';
        }
        this.featherHealTimeoutId = null;
      }, 440);
    }
  }

  public updateScore(score: number): void {
    const text = String(score);
    this.scoreEl.textContent = text;
    this.scoreEl.dataset.score = text;
    this.hudOverlay.dataset.score = text;
  }

  public updateStyle(multiplier: number, rankLabel: string, heatRatio: number): void {
    if (this.styleBadgeEl) {
      this.styleBadgeEl.textContent = `x${multiplier}`;
      this.styleBadgeEl.className = `style-badge rank-${Math.min(5, Math.max(1, multiplier))}`;
    }
    if (this.styleRankEl) {
      this.styleRankEl.textContent = rankLabel;
    }
    if (this.styleHeatFill) {
      const pct = Math.max(0, Math.min(100, heatRatio * 100));
      this.styleHeatFill.style.width = `${pct.toFixed(1)}%`;
    }
  }

  public updateSpeedLines(intensity: number): void {
    if (!this.speedLinesEl) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    this.speedLinesEl.style.opacity = clamped.toFixed(2);
  }

  public updateInfraredVisor(active: boolean): void {
    const show = active && this.hudOverlay.dataset.active !== 'false';
    this.hudOverlay.dataset.infrared = String(show);
    if (this.infraredVignette) {
      this.infraredVignette.classList.toggle('active', show);
    }
  }

  public updateReticleArcs(
    fizzPressure: number,
    railgunCharge: number,
    isCharging: boolean,
    isRush: boolean,
    rushRemaining: number,
    rushDuration: number,
    wingGlideRatio: number,
    isGrounded: boolean,
    isGoldLock: boolean,
    focusSlowMoRatio: number = 1.0,
    isInfraredActive: boolean = false
  ): void {
    const state: CombatState = isRush
      ? 'RUSH'
      : fizzPressure > 0
        ? 'LOADED'
        : 'IN_FLIGHT';
    this.hudOverlay.dataset.weaponState = state;
    this.crosshairDot.dataset.weaponState = state;
    this.crosshairDot.dataset.state = state;
    this.hudOverlay.dataset.rushRemaining = isRush
      ? Math.max(0, rushRemaining).toFixed(2)
      : '0.00';

    if (this.mugshotIsRush !== isRush) {
      this.mugshotIsRush = isRush;
      this.refreshPigeonMugshot();
    }

    if (isRush) {
      this.crosshairDot.className = 'crosshair-dot rush-active';
      if (this.hudOverlay.dataset.active !== 'false') {
        this.rushVignette.classList.add('active');
      }
    } else if (fizzPressure <= 0) {
      this.crosshairDot.className = 'crosshair-dot in-flight';
      this.rushVignette.classList.remove('active');
    } else {
      this.crosshairDot.className = isGoldLock
        ? 'crosshair-dot loaded gold-locked'
        : 'crosshair-dot loaded';
      this.rushVignette.classList.remove('active');
    }

    if (this.goldLockRing) {
      this.goldLockRing.classList.toggle('locked', isGoldLock && !isRush);
    }

    // Left Bracket: Fizz Pressure / Railgun Charge / Overdrive timer
    if (this.fizzArcFill) {
      let frac = Math.max(0, Math.min(1, fizzPressure / 100));
      let color = '#34d399';
      let showSegs = true;

      if (isRush) {
        frac = Math.max(0, Math.min(1, rushRemaining / Math.max(0.01, rushDuration)));
        color = '#f97316';
        showSegs = false;
      } else if (isCharging) {
        frac = Math.max(0.05, Math.min(1, railgunCharge));
        color =
          railgunCharge >= 0.99
            ? '#fff066'
            : railgunCharge >= GameConfig.combat.railgunMinCharge
              ? '#ffd32a'
              : '#fbbf24';
        showSegs = false;
      } else if (frac <= 0.26) {
        color = '#f97316';
      }

      const offset = (ARC_LEN * (1 - frac)).toFixed(2);
      this.fizzArcFill.style.strokeDashoffset = offset;
      this.fizzArcFill.setAttribute('stroke', color);
      if (this.fizzArcSegs) {
        this.fizzArcSegs.style.opacity = showSegs ? '1' : '0';
      }
    }

    // Right Bracket: Wing-Glide Stamina (invisible on ground when full)
    if (this.glideArcGroup && this.glideArcFill) {
      const clampedGlide = Math.max(0, Math.min(1, wingGlideRatio));
      const showGlide = !isGrounded || clampedGlide < 0.98;
      this.glideArcGroup.style.opacity = showGlide ? '1' : '0';
      this.glideArcFill.style.strokeDashoffset = (ARC_LEN * (1 - clampedGlide)).toFixed(2);
    }

    // Bottom Inner Arc: Focus Slow-Mo Gauge
    if (this.focusArcGroup && this.focusArcFill) {
      const clampedFocus = Math.max(0, Math.min(1, focusSlowMoRatio));
      const showFocus = isInfraredActive || clampedFocus < 0.98;
      this.focusArcGroup.style.opacity = showFocus ? '1' : '0';
      this.focusArcFill.style.strokeDashoffset = (FOCUS_ARC_LEN * (1 - clampedFocus)).toFixed(2);
      const focusColor = isInfraredActive && clampedFocus > 0.25 ? '#ffd32a' : '#38bdf8';
      this.focusArcFill.setAttribute('stroke', focusColor);
    }

    // Under-crosshair horizontal stamina / railgun-charge slider
    if (this.staminaBarEl && this.staminaFillEl) {
      if (isCharging) {
        const pct = Math.max(6, Math.min(100, railgunCharge * 100));
        this.staminaFillEl.style.width = `${pct.toFixed(1)}%`;
        this.staminaFillEl.style.backgroundColor =
          railgunCharge >= 0.99 ? '#fff066' : '#ffd32a';
        this.staminaBarEl.style.opacity = '1';
      } else {
        const clampedGlide = Math.max(0, Math.min(1, wingGlideRatio));
        this.staminaFillEl.style.width = `${(clampedGlide * 100).toFixed(1)}%`;
        this.staminaFillEl.style.backgroundColor =
          clampedGlide < 0.25 ? '#f97316' : !isGrounded ? '#fdf6e9' : '#34d399';
        this.staminaBarEl.style.opacity =
          !isGrounded || clampedGlide < 0.98 ? '0.94' : '0.45';
      }
    }

    // Bottom-left strip of 4 cork bullets right above the health/feathers bar
    if (this.corkPipEls.length > 0) {
      const loadedCorks = isRush
        ? 4
        : Math.max(0, Math.min(4, Math.ceil(fizzPressure / 25)));
      for (let i = 0; i < this.corkPipEls.length; i++) {
        const pip = this.corkPipEls[i];
        const isLoaded = i < loadedCorks;
        pip.classList.toggle('spent', !isLoaded);
        pip.classList.toggle('rush', isRush);
      }
      if (this.corkTagEl) {
        this.corkTagEl.textContent = isRush ? 'RUSH' : `${loadedCorks}/4`;
        this.corkTagEl.style.color = isRush
          ? '#ffd32a'
          : loadedCorks <= 1
            ? '#f97316'
            : '#fdf6e9';
      }
    }
  }

  public updateWeaponState(
    hasCork: boolean,
    isRush: boolean,
    rushTimer: number,
    rushDuration: number = GameConfig.combat.rushDuration
  ): void {
    this.updateReticleArcs(
      hasCork ? 100 : 0,
      0,
      false,
      isRush,
      rushTimer,
      rushDuration,
      1,
      true,
      false
    );
  }

  public updateThreatChevrons(
    anglesRad: readonly number[],
    intensities: readonly number[]
  ): void {
    const count = Math.min(anglesRad.length, this.threatChevrons.length);
    for (let i = 0; i < this.threatChevrons.length; i++) {
      const el = this.threatChevrons[i];
      if (i < count) {
        const deg = (anglesRad[i] * 180) / Math.PI;
        el.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        el.style.opacity = String(Math.max(0.25, Math.min(1, intensities[i] ?? 0.8)));
      } else {
        el.style.opacity = '0';
      }
    }
  }

  public showKillNotification(text: string, kind?: KillSource): void {
    this.triggerMugshotMood('smirk', 850);
    if (this.killTimeoutId !== null) {
      window.clearTimeout(this.killTimeoutId);
    }

    const resolvedKind: KillSource =
      kind ??
      (/bank/i.test(text)
        ? 'ricochet'
        : /toothpick|shiv/i.test(text)
          ? 'toothpick'
          : 'direct');

    this.killCount += 1;
    if (resolvedKind === 'ricochet' || resolvedKind === 'railgun') {
      this.bankCount += 1;
      if (this.bankCounterEl) {
        this.bankCounterEl.textContent = `${this.bankCount} BANK`;
        this.bankCounterEl.hidden = false;
      }
    }
    const killsStr = String(this.killCount);
    this.hudOverlay.dataset.kills = killsStr;
    this.killFeed.dataset.kills = killsStr;
    this.killFeed.dataset.killKind = resolvedKind;
    this.killFeed.textContent = text;

    this.killFeed.className = 'kill-feed';
    void this.killFeed.offsetWidth;
    this.killFeed.className = `kill-feed show kill-${resolvedKind}`;

    this.killTimeoutId = window.setTimeout(() => {
      this.killFeed.classList.remove('show');
      this.killTimeoutId = null;
    }, 1250);
  }

  public showHitmarker(kind: HitFeedbackKind = 'normal'): void {
    const isBig =
      kind === 'kill' ||
      kind === 'bank_kill' ||
      kind === 'parry' ||
      kind === 'headshot' ||
      kind === 'weakpoint';
    this.pulseCrosshairBloom(isBig ? 9 : 6, isBig ? 'kill' : 'hit');
    if (this.hitmarkerTimeoutId !== null) {
      window.clearTimeout(this.hitmarkerTimeoutId);
    }

    this.hitmarker.dataset.kind = kind;
    this.hitmarker.className = 'hitmarker';
    void this.hitmarker.offsetWidth;
    this.hitmarker.className = `hitmarker show kind-${kind}`;

    this.hitmarkerTimeoutId = window.setTimeout(() => {
      this.hitmarker.classList.remove('show');
      this.hitmarkerTimeoutId = null;
    }, 160);
  }

  public spawnDamagePopup(
    screenX: number,
    screenY: number,
    damage: number,
    opts?: DamagePopupOptions
  ): void {
    if (!this.damagePopupLayerEl || typeof document === 'undefined') return;

    const isHeadshot = Boolean(opts?.isHeadshot);
    const isWeakpoint = Boolean(opts?.isWeakpoint);
    const isRebound = Boolean(opts?.isRebound);
    const bounceCount = opts?.bounceCount ?? 0;
    const isKill = Boolean(opts?.isKill);
    const isFreeze = Boolean(opts?.isFreeze);
    const roundedDamage = Math.max(0, Math.round(damage));

    let label: string;
    if (isFreeze && roundedDamage <= 0) {
      label = 'FROZEN!';
    } else if (isHeadshot) {
      label = roundedDamage > 0 ? `${roundedDamage} HEADSHOT!` : 'HEADSHOT!';
    } else if (isWeakpoint) {
      label = roundedDamage > 0 ? `${roundedDamage} WEAKPOINT!` : '2.0x WEAKPOINT!';
    } else if (isRebound) {
      label =
        bounceCount > 1
          ? `${roundedDamage} BANK x${bounceCount}!`
          : `${roundedDamage} BANK!`;
    } else if (isFreeze) {
      label = `${roundedDamage} FROZEN!`;
    } else {
      label = `${roundedDamage}`;
    }

    let popup = this.damagePopupPool.find((el) => el.hidden);
    if (!popup) {
      if (this.damagePopupPool.length >= MAX_DAMAGE_POPUPS) {
        popup = this.damagePopupPool.shift()!;
        const oldTimer = this.damagePopupTimers.get(popup);
        if (oldTimer !== undefined) {
          window.clearTimeout(oldTimer);
          this.damagePopupTimers.delete(popup);
        }
        this.damagePopupPool.push(popup);
      } else {
        popup = document.createElement('div');
        this.damagePopupLayerEl.appendChild(popup);
        this.damagePopupPool.push(popup);
      }
    }

    const jitterX = (Math.random() - 0.5) * 26;
    const jitterY = (Math.random() - 0.5) * 12;
    const useNormalized =
      screenX >= 0 && screenX <= 1 && screenY >= 0 && screenY <= 1;

    if (useNormalized) {
      const clampedX = Math.max(0.06, Math.min(0.94, screenX));
      const clampedY = Math.max(0.08, Math.min(0.88, screenY));
      popup.style.left = `calc(${(clampedX * 100).toFixed(2)}% + ${jitterX.toFixed(1)}px)`;
      popup.style.top = `calc(${(clampedY * 100).toFixed(2)}% + ${jitterY.toFixed(1)}px)`;
    } else {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
      const px = Math.max(36, Math.min(vw - 36, screenX + jitterX));
      const py = Math.max(36, Math.min(vh - 36, screenY + jitterY));
      popup.style.left = `${px.toFixed(1)}px`;
      popup.style.top = `${py.toFixed(1)}px`;
    }

    popup.textContent = label;
    popup.hidden = false;
    popup.className = 'damage-popup';
    if (isHeadshot) popup.classList.add('is-headshot');
    if (isWeakpoint) popup.classList.add('is-weakpoint');
    if (isRebound) popup.classList.add('is-rebound');
    if (isFreeze) popup.classList.add('is-freeze');
    if (isKill) popup.classList.add('is-kill');

    // Force animation restart for pooled element reuse
    void popup.offsetWidth;

    const prevTimer = this.damagePopupTimers.get(popup);
    if (prevTimer !== undefined) {
      window.clearTimeout(prevTimer);
    }
    const targetPopup = popup;
    const timerId = window.setTimeout(() => {
      targetPopup.hidden = true;
      targetPopup.className = 'damage-popup';
      this.damagePopupTimers.delete(targetPopup);
    }, 650);
    this.damagePopupTimers.set(targetPopup, timerId);
  }

  public flashDamage(isRushDamage: boolean = false): void {
    this.triggerMugshotMood('hurt', 340);
    if (this.damageTimeoutId !== null) {
      window.clearTimeout(this.damageTimeoutId);
    }

    this.damageVignette.className = isRushDamage
      ? 'vignette damage-vignette show rush-damage'
      : 'vignette damage-vignette show';

    this.damageTimeoutId = window.setTimeout(() => {
      this.damageVignette.classList.remove('show', 'rush-damage');
      this.damageTimeoutId = null;
    }, 240);
  }

  public setMuted(muted: boolean): void {
    if (!this.muteBtn) return;
    this.muteBtn.dataset.muted = String(muted);
    this.muteBtn.setAttribute('aria-pressed', String(muted));
    this.muteBtn.textContent = muted ? 'SOUND: MUTED [M]' : 'SOUND: ON [M]';
  }

  public updateWave(wave: number): void {
    this.updateWaveProgress(wave, 1, 1, wave > 0 && wave % 5 === 0);
  }

  public updateStragglerIndicators(
    items: readonly StragglerIndicator[],
    count: number
  ): void {
    const activeCount =
      this.currentScreen === 'playing'
        ? Math.max(0, Math.min(MAX_STRAGGLER_PIPS, count, items.length))
        : 0;
    this.hudOverlay.dataset.stragglerCount = String(activeCount);
    for (let i = 0; i < this.stragglerPips.length; i++) {
      const pip = this.stragglerPips[i];
      if (i < activeCount) {
        const item = items[i];
        pip.root.hidden = false;
        pip.root.style.left = `${(item.screenX * 100).toFixed(2)}%`;
        pip.root.style.top = `${(item.screenY * 100).toFixed(2)}%`;
        pip.root.classList.toggle('is-offscreen', item.isOffscreen);
        pip.root.classList.toggle('is-onscreen', !item.isOffscreen);
        const deg = (item.angleRad * 180) / Math.PI;
        pip.arrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        pip.dist.textContent = `${Math.max(1, Math.round(item.distanceMeters))}M`;
      } else {
        pip.root.hidden = true;
      }
    }
  }

  public updateWaveProgress(
    wave: number,
    remaining: number,
    total: number,
    isFrenzy: boolean
  ): void {
    const w = Math.max(0, Math.round(wave));
    const safeRemaining = Math.max(0, Math.round(remaining));
    const str = String(w);
    this.hudOverlay.dataset.wave = str;
    this.hudOverlay.dataset.birdsLeft = String(safeRemaining);
    if (w === 0) {
      if (this.wavePrefixEl) this.wavePrefixEl.hidden = true;
      if (this.waveValueEl) {
        this.waveValueEl.textContent = 'WARMUP';
        this.waveValueEl.dataset.wave = '0';
      }
      if (this.waveFrenzyPill) {
        this.waveFrenzyPill.hidden = true;
      }
      if (this.skipWarmupBtn) {
        this.skipWarmupBtn.hidden = false;
      }
      if (this.birdsLeftCounterEl) {
        this.birdsLeftCounterEl.hidden = true;
        this.birdsLeftCounterEl.dataset.birdsLeft = String(safeRemaining);
        this.birdsLeftCounterEl.dataset.straggler = 'false';
        this.birdsLeftCounterEl.dataset.clear = 'false';
      }
    } else {
      if (this.wavePrefixEl) this.wavePrefixEl.hidden = false;
      if (this.waveValueEl) {
        this.waveValueEl.textContent = w < 10 ? `0${w}` : str;
        this.waveValueEl.dataset.wave = str;
      }
      if (this.waveFrenzyPill) {
        this.waveFrenzyPill.hidden = !isFrenzy;
      }
      if (this.skipWarmupBtn) {
        this.skipWarmupBtn.hidden = true;
      }
      if (this.birdsLeftCounterEl) {
        this.birdsLeftCounterEl.hidden = false;
        this.birdsLeftCounterEl.textContent = `${safeRemaining} LEFT`;
        this.birdsLeftCounterEl.dataset.birdsLeft = String(safeRemaining);
        this.birdsLeftCounterEl.dataset.straggler = String(
          safeRemaining > 0 && safeRemaining <= 3
        );
        this.birdsLeftCounterEl.dataset.clear = String(safeRemaining === 0);
      }
    }
    if (this.waveProgressFill) {
      const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0;
      this.waveProgressFill.style.width = `${pct.toFixed(1)}%`;
    }
  }

  public updateWaveMutator(mutator: WaveMutatorHudInfo | null): void {
    this.hudOverlay.dataset.waveMutator = mutator ? mutator.id : '';
    if (!this.waveMutatorPillEl) return;
    if (!mutator) {
      this.waveMutatorPillEl.hidden = true;
      return;
    }
    const accent = mutator.accentColor ?? '#ffd32a';
    this.waveMutatorPillEl.style.setProperty('--mutator-accent', accent);
    if (this.waveMutatorPillNameEl) {
      this.waveMutatorPillNameEl.textContent = mutator.name;
    }
    if (this.waveMutatorPillEffectEl) {
      this.waveMutatorPillEffectEl.textContent = mutator.effect;
    }
    this.waveMutatorPillEl.hidden = false;
  }

  public showWaveBanner(
    wave: number,
    isFrenzy: boolean = wave > 0 && wave % 5 === 0,
    mutator: WaveMutatorHudInfo | null = null
  ): void {
    if (!this.waveBannerEl) return;
    if (this.waveBannerTimeoutId !== null) {
      window.clearTimeout(this.waveBannerTimeoutId);
    }
    const w = Math.max(0, Math.round(wave));
    if (w === 0) {
      this.waveBannerEl.classList.remove('has-mutator');
      this.waveBannerEl.style.removeProperty('--mutator-accent');
      this.waveBannerEl.textContent = 'WARMUP';
    } else {
      const label = w < 10 ? `0${w}` : String(w);
      const titleText = isFrenzy ? `WAVE ${label} // FLOCK FRENZY` : `WAVE ${label}`;
      if (mutator) {
        const accent = mutator.accentColor ?? '#ffd32a';
        this.waveBannerEl.classList.add('has-mutator');
        this.waveBannerEl.style.setProperty('--mutator-accent', accent);
        const titleEl = document.createElement('span');
        titleEl.className = 'wave-banner-title';
        titleEl.textContent = titleText;

        const mutatorNameEl = document.createElement('span');
        mutatorNameEl.className = 'wave-banner-mutator';
        mutatorNameEl.textContent = `TWIST // ${mutator.name}`;

        const mutatorEffectEl = document.createElement('span');
        mutatorEffectEl.className = 'wave-banner-mutator-effect';
        mutatorEffectEl.textContent = mutator.effect;

        this.waveBannerEl.replaceChildren(titleEl, mutatorNameEl, mutatorEffectEl);
      } else {
        this.waveBannerEl.classList.remove('has-mutator');
        this.waveBannerEl.style.removeProperty('--mutator-accent');
        this.waveBannerEl.textContent = titleText;
      }
    }
    this.waveBannerEl.classList.remove('show');
    void this.waveBannerEl.offsetWidth;
    this.waveBannerEl.classList.add('show');
    const durationMs = w > 0 && mutator ? 2600 : 2000;
    this.waveBannerTimeoutId = window.setTimeout(() => {
      this.waveBannerEl?.classList.remove('show');
      this.waveBannerTimeoutId = null;
    }, durationMs);
  }

  public bindTouchControls(input: InputManager): void {
    this.touchInput = input;
    this.updateTouchControlsVisibility(this.currentScreen === 'playing');
    if (this.touchControlsBound) return;
    this.touchControlsBound = true;

    this.bindJoystickZone();
    this.bindAimZone();

    this.touchResetters.push(
      this.bindTouchActionButton(
        this.touchFireBtn,
        (inp) => inp.setVirtualFire(true),
        (inp) => inp.setVirtualFire(false)
      ),
      this.bindTouchActionButton(
        this.touchRailgunBtn,
        (inp) => inp.setVirtualRailgun(true),
        (inp) => inp.setVirtualRailgun(false)
      ),
      this.bindTouchActionButton(
        this.touchJumpBtn,
        (inp) => {
          inp.triggerVirtualJump();
          inp.keys.add('Space');
        },
        (inp) => {
          inp.keys.delete('Space');
        }
      ),
      this.bindTouchActionButton(
        this.touchSlideBtn,
        (inp) => {
          inp.triggerVirtualSlide();
          inp.keys.add('ShiftLeft');
        },
        (inp) => {
          inp.keys.delete('ShiftLeft');
        }
      ),
      this.bindTouchActionButton(
        this.touchShivBtn,
        (inp) => inp.triggerVirtualQuickShiv(),
        () => {}
      ),
      this.bindTouchActionButton(
        this.touchSwapBtn,
        (inp) => inp.triggerVirtualSwap(),
        () => {}
      )
    );

    window.addEventListener('blur', () => this.resetTouchState());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.resetTouchState();
      }
    });
  }

  private findTouchById(list: TouchList, id: number): Touch | null {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t && t.identifier === id) return t;
    }
    return null;
  }

  private ensureTouchInputActive(input: InputManager): void {
    if (this.currentScreen === 'playing' && !input.isActive()) {
      input.setTouchGameplayActive(true);
      if (!input.isActive()) {
        input.setFallbackActive(true);
      }
    }
  }

  private applyJoystickAxes(nx: number, ny: number): void {
    const input = this.touchInput;
    if (!input) return;

    const mag = Math.hypot(nx, ny);
    if (mag <= JOYSTICK_DEADZONE) {
      input.setVirtualMoveAxes(0, 0);
      return;
    }

    // Re-scale past the deadzone so analog ramp starts smoothly from 0 to 1
    const scaledMag = Math.min(1, (mag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE));
    const scale = scaledMag / mag;
    // Screen Y is downward (+), while forward move axis is upward (+)
    input.setVirtualMoveAxes(nx * scale, -ny * scale);
  }

  private updateJoystickVisual(clientX: number, clientY: number): void {
    const rawDx = clientX - this.joystickOriginX;
    const rawDy = clientY - this.joystickOriginY;
    const dist = Math.hypot(rawDx, rawDy);
    const scale = dist > JOYSTICK_MAX_RADIUS && dist > 0 ? JOYSTICK_MAX_RADIUS / dist : 1;
    const clampedX = rawDx * scale;
    const clampedY = rawDy * scale;

    if (this.touchJoystickKnobEl) {
      this.touchJoystickKnobEl.style.transform = `translate(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px)`;
    }
    this.applyJoystickAxes(clampedX / JOYSTICK_MAX_RADIUS, clampedY / JOYSTICK_MAX_RADIUS);
  }

  private resetJoystickState(): void {
    this.joystickTouchId = null;
    if (this.touchJoystickBaseEl) {
      this.touchJoystickBaseEl.classList.remove('is-active');
      this.touchJoystickBaseEl.style.left = '';
      this.touchJoystickBaseEl.style.top = '';
      this.touchJoystickBaseEl.style.bottom = '';
    }
    if (this.touchJoystickKnobEl) {
      this.touchJoystickKnobEl.style.transform = 'translate(0px, 0px)';
    }
    this.applyJoystickAxes(0, 0);
  }

  private resetTouchState(): void {
    this.resetJoystickState();
    this.aimTouchId = null;
    for (const resetFn of this.touchResetters) {
      resetFn();
    }
  }

  private bindJoystickZone(): void {
    const zone = this.touchJoystickZoneEl;
    if (!zone) return;

    zone.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (this.joystickTouchId !== null || e.changedTouches.length === 0) return;
        if (this.touchInput) this.ensureTouchInputActive(this.touchInput);

        const touch = e.changedTouches[0];
        this.joystickTouchId = touch.identifier;

        const zoneRect = zone.getBoundingClientRect();
        const baseRadius = (this.touchJoystickBaseEl?.offsetWidth || 124) * 0.5;
        if (zoneRect.width > baseRadius * 2 && zoneRect.height > baseRadius * 2) {
          const cx = Math.max(
            zoneRect.left + baseRadius,
            Math.min(zoneRect.right - baseRadius, touch.clientX)
          );
          const cy = Math.max(
            zoneRect.top + baseRadius,
            Math.min(zoneRect.bottom - baseRadius, touch.clientY)
          );
          this.joystickOriginX = cx;
          this.joystickOriginY = cy;
          if (this.touchJoystickBaseEl) {
            this.touchJoystickBaseEl.style.left = `${cx - zoneRect.left - baseRadius}px`;
            this.touchJoystickBaseEl.style.top = `${cy - zoneRect.top - baseRadius}px`;
            this.touchJoystickBaseEl.style.bottom = 'auto';
          }
        } else {
          this.joystickOriginX = touch.clientX;
          this.joystickOriginY = touch.clientY;
        }

        this.touchJoystickBaseEl?.classList.add('is-active');
        this.updateJoystickVisual(touch.clientX, touch.clientY);
      },
      { passive: false }
    );

    zone.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (this.joystickTouchId === null) return;
        const touch = this.findTouchById(e.changedTouches, this.joystickTouchId);
        if (!touch) return;
        this.updateJoystickVisual(touch.clientX, touch.clientY);
      },
      { passive: false }
    );

    const onEnd = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (this.joystickTouchId === null) return;
      if (!this.findTouchById(e.changedTouches, this.joystickTouchId)) return;
      this.resetJoystickState();
    };

    zone.addEventListener('touchend', onEnd, { passive: false });
    zone.addEventListener('touchcancel', onEnd, { passive: false });
  }

  private bindAimZone(): void {
    const zone = this.touchAimZoneEl;
    if (!zone) return;

    zone.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        const target = e.target as Element | null;
        if (target && typeof target.closest === 'function' && target.closest('.touch-btn')) {
          return;
        }
        if (this.aimTouchId !== null || e.changedTouches.length === 0) return;
        if (this.touchInput) this.ensureTouchInputActive(this.touchInput);

        const touch = e.changedTouches[0];
        this.aimTouchId = touch.identifier;
        this.aimLastX = touch.clientX;
        this.aimLastY = touch.clientY;
      },
      { passive: false }
    );

    zone.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (this.aimTouchId === null || !this.touchInput) return;
        const touch = this.findTouchById(e.changedTouches, this.aimTouchId);
        if (!touch) return;

        const rawDx = (touch.clientX - this.aimLastX) * TOUCH_AIM_LOOK_SCALE;
        const rawDy = (touch.clientY - this.aimLastY) * TOUCH_AIM_LOOK_SCALE;
        this.aimLastX = touch.clientX;
        this.aimLastY = touch.clientY;
        if (!Number.isFinite(rawDx) || !Number.isFinite(rawDy)) return;

        this.touchInput.addTouchLookDelta(rawDx, rawDy);
      },
      { passive: false }
    );

    const onEnd = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (this.aimTouchId === null) return;
      if (!this.findTouchById(e.changedTouches, this.aimTouchId)) return;
      this.aimTouchId = null;
    };

    zone.addEventListener('touchend', onEnd, { passive: false });
    zone.addEventListener('touchcancel', onEnd, { passive: false });
  }

  private bindTouchActionButton(
    btn: HTMLButtonElement | null,
    onPress: (input: InputManager) => void,
    onRelease: (input: InputManager) => void
  ): () => void {
    if (!btn) return () => {};
    let activeTouchId: number | null = null;

    const release = () => {
      if (activeTouchId === null) return;
      activeTouchId = null;
      btn.classList.remove('is-pressed');
      if (this.touchInput) {
        onRelease(this.touchInput);
      }
    };

    btn.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (activeTouchId !== null || e.changedTouches.length === 0) return;
        activeTouchId = e.changedTouches[0].identifier;
        btn.classList.add('is-pressed');
        if (this.touchInput) {
          this.ensureTouchInputActive(this.touchInput);
          onPress(this.touchInput);
        }
      },
      { passive: false }
    );

    btn.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      },
      { passive: false }
    );

    const onEnd = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (activeTouchId === null) return;
      if (!this.findTouchById(e.changedTouches, activeTouchId)) return;
      release();
    };

    btn.addEventListener('touchend', onEnd, { passive: false });
    btn.addEventListener('touchcancel', onEnd, { passive: false });

    return release;
  }

  public bindPerkClick(handler: (index: number) => void): void {
    this.perkClickHandler = handler;
  }

  public updateWeaponStance(
    slot: WeaponSlot,
    quickShivReady: boolean = true,
    unlockedBottles?: ReadonlySet<WeaponSlot>
  ): void {
    this.hudOverlay.dataset.weaponSlot = slot;
    if (this.weaponStanceHudEl) {
      this.weaponStanceHudEl.dataset.weaponSlot = slot;
      this.weaponStanceHudEl.dataset.quickShivReady = String(quickShivReady);
    }
    const glacierUnlocked = Boolean(unlockedBottles?.has('glacier')) || slot === 'glacier';
    const prismUnlocked = Boolean(unlockedBottles?.has('prism')) || slot === 'prism';

    this.stancePopgunEl?.classList.toggle('active', slot === 'popgun');
    if (this.stanceGlacierEl) {
      this.stanceGlacierEl.hidden = !glacierUnlocked;
      this.stanceGlacierEl.classList.toggle('active', slot === 'glacier');
    }
    if (this.stancePrismEl) {
      this.stancePrismEl.hidden = !prismUnlocked;
      this.stancePrismEl.classList.toggle('active', slot === 'prism');
    }
    this.stanceShivEl?.classList.toggle('active', slot === 'shiv');
    this.quickShivPillEl?.classList.toggle('ready', quickShivReady);

    if (this.stanceActiveBadgeEl) {
      const meta = WEAPON_WHEEL_SLOTS.find((w) => w.slot === slot);
      const showExtendedBadge =
        slot === 'scatter' || slot === 'seltzer' || slot === 'archangel';
      if (showExtendedBadge && meta) {
        this.stanceActiveBadgeEl.hidden = false;
        this.stanceActiveBadgeEl.textContent = `${meta.keyLabel} ${meta.name}`;
        this.stanceActiveBadgeEl.style.borderColor = meta.accent;
        this.stanceActiveBadgeEl.style.color = meta.accent;
      } else {
        this.stanceActiveBadgeEl.hidden = true;
      }
    }
  }

  public isWeaponWheelOpen(): boolean {
    return this.weaponWheelOpen;
  }

  public openWeaponWheel(
    unlockedSlots: Set<WeaponSlot>,
    activeSlot: WeaponSlot,
    isSlowMo: boolean
  ): void {
    this.mountWeaponWheelElements();
    this.weaponWheelOpen = true;
    this.weaponWheelIsSlowMo = Boolean(isSlowMo);
    this.weaponWheelUnlocked = new Set(unlockedSlots);
    this.weaponWheelActiveSlot = activeSlot;
    this.weaponWheelHoveredSlot = null;
    this.weaponWheelHoveredIndex = -1;
    this.weaponWheelCursorX = 0;
    this.weaponWheelCursorY = 0;

    if (this.weaponWheelOverlayEl) {
      this.weaponWheelOverlayEl.hidden = false;
      this.weaponWheelOverlayEl.setAttribute('aria-hidden', 'false');
    }
    if (this.weaponWheelVignetteEl) {
      this.weaponWheelVignetteEl.hidden = false;
      this.weaponWheelVignetteEl.classList.add('is-open');
      this.weaponWheelVignetteEl.classList.toggle('is-slowmo', this.weaponWheelIsSlowMo);
    }
    if (this.weaponWheelSlowMoTagEl) {
      this.weaponWheelSlowMoTagEl.hidden = !this.weaponWheelIsSlowMo;
    }

    this.refreshWeaponWheelVisuals();
  }

  public updateWeaponWheelCursor(dx: number, dy: number): WeaponSlot | null {
    if (!this.weaponWheelOpen) return null;
    if (Number.isFinite(dx)) {
      this.weaponWheelCursorX += dx;
    }
    if (Number.isFinite(dy)) {
      this.weaponWheelCursorY += dy;
    }

    const dist = Math.hypot(this.weaponWheelCursorX, this.weaponWheelCursorY);
    if (dist > WHEEL_CURSOR_CLAMP_PX) {
      const scale = WHEEL_CURSOR_CLAMP_PX / dist;
      this.weaponWheelCursorX *= scale;
      this.weaponWheelCursorY *= scale;
    }

    if (dist < WHEEL_CENTER_DEADZONE_PX) {
      this.weaponWheelHoveredIndex = -1;
      this.weaponWheelHoveredSlot = null;
    } else {
      const angle = Math.atan2(this.weaponWheelCursorY, this.weaponWheelCursorX);
      const count = WEAPON_WHEEL_SLOTS.length;
      const sector = (Math.PI * 2) / count;
      const rel =
        (((angle - (-Math.PI / 2) + sector * 0.5) % (Math.PI * 2)) + Math.PI * 2) %
        (Math.PI * 2);
      const idx = Math.floor(rel / sector) % count;
      this.weaponWheelHoveredIndex = idx;
      const candidate = WEAPON_WHEEL_SLOTS[idx].slot;
      this.weaponWheelHoveredSlot = this.weaponWheelUnlocked.has(candidate)
        ? candidate
        : null;
    }

    this.refreshWeaponWheelVisuals();
    return this.weaponWheelHoveredSlot;
  }

  public closeWeaponWheel(): WeaponSlot | null {
    if (!this.weaponWheelOpen) return null;
    const selected = this.weaponWheelHoveredSlot;
    this.weaponWheelOpen = false;
    this.weaponWheelIsSlowMo = false;
    this.weaponWheelHoveredSlot = null;
    this.weaponWheelHoveredIndex = -1;
    this.weaponWheelCursorX = 0;
    this.weaponWheelCursorY = 0;

    if (this.weaponWheelOverlayEl) {
      this.weaponWheelOverlayEl.hidden = true;
      this.weaponWheelOverlayEl.setAttribute('aria-hidden', 'true');
    }
    if (this.weaponWheelVignetteEl) {
      this.weaponWheelVignetteEl.hidden = true;
      this.weaponWheelVignetteEl.classList.remove('is-open', 'is-slowmo');
    }
    return selected;
  }

  private refreshWeaponWheelVisuals(): void {
    for (let i = 0; i < this.weaponWheelWedgeEls.length; i++) {
      const wedge = this.weaponWheelWedgeEls[i];
      const meta = WEAPON_WHEEL_SLOTS[i];
      const unlocked = this.weaponWheelUnlocked.has(meta.slot);
      const isHovered = i === this.weaponWheelHoveredIndex;
      const isActive = meta.slot === this.weaponWheelActiveSlot;

      wedge.classList.toggle('is-locked', !unlocked);
      wedge.classList.toggle('is-hovered', isHovered);
      wedge.classList.toggle('is-active', isActive);

      const lockEl = wedge.querySelector('.ww-wedge-lock');
      if (lockEl) {
        lockEl.setAttribute('visibility', unlocked ? 'hidden' : 'visible');
      }
    }

    const displayIdx =
      this.weaponWheelHoveredIndex >= 0
        ? this.weaponWheelHoveredIndex
        : WEAPON_WHEEL_SLOTS.findIndex((w) => w.slot === this.weaponWheelActiveSlot);
    const meta = WEAPON_WHEEL_SLOTS[displayIdx >= 0 ? displayIdx : 0];
    const displayUnlocked = this.weaponWheelUnlocked.has(meta.slot);

    if (this.weaponWheelHubEl) {
      this.weaponWheelHubEl.style.setProperty(
        '--ww-hub-accent',
        displayUnlocked ? meta.accent : '#64748b'
      );
    }
    if (this.weaponWheelHubKeyEl) {
      this.weaponWheelHubKeyEl.textContent = displayUnlocked
        ? `${meta.keyLabel} ${meta.slot === this.weaponWheelActiveSlot && this.weaponWheelHoveredIndex < 0 ? 'EQUIPPED' : 'UNLOCKED'}`
        : `${meta.keyLabel} LOCKED`;
    }
    if (this.weaponWheelHubNameEl) {
      this.weaponWheelHubNameEl.textContent = meta.name;
    }
    if (this.weaponWheelHubTaglineEl) {
      this.weaponWheelHubTaglineEl.textContent = displayUnlocked
        ? meta.tagline
        : meta.lockHint;
    }
    if (this.weaponWheelCursorDotEl) {
      this.weaponWheelCursorDotEl.style.transform = `translate(calc(-50% + ${this.weaponWheelCursorX.toFixed(1)}px), calc(-50% + ${this.weaponWheelCursorY.toFixed(1)}px))`;
    }
  }

  public updateMetaShortcuts(
    unlockedWorlds: readonly WorldId[],
    selectedWorld: WorldId,
    breadcrumbs: number,
    crowns: number
  ): void {
    if (this.metaBreadcrumbsPillEl) {
      const safeCrowns = Math.max(0, Math.round(crowns));
      const safeBreadcrumbs = Math.max(0, Math.round(breadcrumbs));
      this.metaBreadcrumbsPillEl.textContent = `CROWNS: ${safeCrowns} • BREADCRUMBS: ${safeBreadcrumbs}`;
    }

    this.worldShortcutBtns.forEach((btn) => {
      const rawWorld = btn.dataset.worldShortcut;
      const worldId: WorldId | undefined =
        rawWorld === 'cathedral' ? 'newyork' : (rawWorld as WorldId | undefined);
      if (!worldId) return;
      const unlocked = unlockedWorlds.includes(worldId);
      const isActive = worldId === selectedWorld;
      btn.disabled = !unlocked;
      btn.classList.toggle('locked', !unlocked);
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
  }

  public showGoldProcFlash(perkBadge: string): void {
    if (!this.goldProcFlashEl) return;
    if (this.goldProcTimeoutId !== null) {
      window.clearTimeout(this.goldProcTimeoutId);
    }

    const cleanBadge = perkBadge.trim().toUpperCase();
    this.goldProcFlashEl.textContent = cleanBadge.startsWith('★')
      ? cleanBadge
      : `★ ${cleanBadge}`;
    this.goldProcFlashEl.classList.remove('show');
    void this.goldProcFlashEl.offsetWidth;
    this.goldProcFlashEl.classList.add('show');

    this.goldProcTimeoutId = window.setTimeout(() => {
      this.goldProcFlashEl?.classList.remove('show');
      this.goldProcTimeoutId = null;
    }, 850);
  }

  public updateBossHud(
    visible: boolean,
    name?: string,
    subtitle?: string,
    hpRatio?: number,
    phaseLabel?: string,
    indicator?: BossHudIndicator | null
  ): void {
    if (!this.bossHudEl) return;
    this.bossHudEl.hidden = !visible;
    if (!visible) {
      this.bossHudEl.classList.remove('is-phase-2');
      delete this.bossHudEl.dataset.phase;
      if (this.bossOffscreenIndicatorEl) {
        this.bossOffscreenIndicatorEl.hidden = true;
      }
      return;
    }

    if (name !== undefined && this.bossNameEl) {
      this.bossNameEl.textContent = name;
    }
    if (subtitle !== undefined && this.bossSubtitleEl) {
      this.bossSubtitleEl.textContent = subtitle;
    }
    if (hpRatio !== undefined && this.bossHpFillEl) {
      const pct = Math.max(0, Math.min(100, hpRatio * 100));
      this.bossHpFillEl.style.width = `${pct.toFixed(1)}%`;
    }
    if (phaseLabel !== undefined && this.bossPhaseTagEl) {
      this.bossPhaseTagEl.textContent = phaseLabel;
    }

    const isPhase2 =
      Boolean(phaseLabel && /phase\s*(2|ii)|blizzard/i.test(phaseLabel)) ||
      (hpRatio !== undefined &&
        hpRatio <= 0.5 &&
        !Boolean(phaseLabel && /phase\s*(1|i)\b/i.test(phaseLabel)));
    this.bossHudEl.classList.toggle('is-phase-2', isPhase2);
    this.bossHudEl.dataset.phase = isPhase2 ? '2' : '1';

    if (this.bossOffscreenIndicatorEl) {
      if (indicator && indicator.isOffscreen && this.currentScreen === 'playing') {
        const xPct = Math.max(6, Math.min(94, indicator.screenX * 100));
        const yPct = Math.max(10, Math.min(88, indicator.screenY * 100));
        const deg = (indicator.angleRad * 180) / Math.PI;
        const meters = Math.max(1, Math.round(indicator.distanceMeters));
        this.bossOffscreenIndicatorEl.hidden = false;
        this.bossOffscreenIndicatorEl.style.left = `${xPct.toFixed(2)}%`;
        this.bossOffscreenIndicatorEl.style.top = `${yPct.toFixed(2)}%`;
        if (this.bossOffscreenArrowEl) {
          this.bossOffscreenArrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        }
        if (this.bossOffscreenTagEl) {
          this.bossOffscreenTagEl.textContent = `BOSS ${meters}M`;
        }
      } else {
        this.bossOffscreenIndicatorEl.hidden = true;
      }
    }
  }

  public showBossIntroOverlay(
    visible: boolean,
    name?: string,
    subtitle?: string,
    kicker?: string
  ): void {
    if (!this.bossIntroOverlayEl) return;
    if (!visible) {
      this.bossIntroOverlayEl.hidden = true;
      this.bossIntroOverlayEl.classList.remove('is-slamming');
      return;
    }

    if (kicker !== undefined && this.bossIntroKickerEl) {
      this.bossIntroKickerEl.textContent = kicker;
    }
    if (name !== undefined && this.bossIntroNameEl) {
      this.bossIntroNameEl.textContent = name;
    }
    if (subtitle !== undefined && this.bossIntroSubtitleEl) {
      this.bossIntroSubtitleEl.textContent = subtitle;
    }

    this.bossIntroOverlayEl.hidden = false;
    this.bossIntroOverlayEl.classList.remove('is-slamming');
    void this.bossIntroOverlayEl.offsetWidth;
    this.bossIntroOverlayEl.classList.add('is-slamming');
  }

  public showBossRewardOverlay(
    visible: boolean,
    data?: {
      bossTitle: string;
      breadcrumbs: number;
      crowns: number;
      unlocks: string[];
      nextLabel: string;
    }
  ): void {
    if (!this.bossRewardOverlayEl) return;
    if (!visible || !data) {
      this.bossRewardOverlayEl.hidden = true;
      this.bossRewardOverlayEl.classList.remove('is-entering');
      return;
    }

    if (this.bossRewardTitleEl) {
      this.bossRewardTitleEl.textContent = data.bossTitle;
    }

    if (this.bossRewardCurrenciesEl) {
      this.bossRewardCurrenciesEl.replaceChildren();
      if (data.breadcrumbs > 0) {
        const bcPill = document.createElement('span');
        bcPill.className = 'boss-reward-currency-pill';
        bcPill.textContent = `+${Math.round(data.breadcrumbs)} BREADCRUMBS`;
        this.bossRewardCurrenciesEl.appendChild(bcPill);
      }
      if (data.crowns > 0) {
        const crownPill = document.createElement('span');
        crownPill.className = 'boss-reward-currency-pill is-crown';
        crownPill.textContent = `+${Math.round(data.crowns)} ${data.crowns === 1 ? 'CROWN' : 'CROWNS'}`;
        this.bossRewardCurrenciesEl.appendChild(crownPill);
      }
    }

    if (this.bossRewardUnlocksEl) {
      this.bossRewardUnlocksEl.replaceChildren();
      const items = data.unlocks.length > 0 ? data.unlocks : ['BOUNTY CLAIMED'];
      for (const item of items) {
        const card = document.createElement('div');
        card.className = 'boss-reward-unlock-card';

        const tag = document.createElement('span');
        tag.className = 'boss-reward-unlock-tag';
        tag.textContent = 'REWARD UNLOCKED';

        const name = document.createElement('span');
        name.className = 'boss-reward-unlock-name';
        name.textContent = item;

        card.append(tag, name);
        this.bossRewardUnlocksEl.appendChild(card);
      }
    }

    if (this.bossRewardNextEl) {
      this.bossRewardNextEl.textContent = data.nextLabel;
    }

    this.updateBossRewardProgress(1);
    this.bossRewardOverlayEl.hidden = false;
    this.bossRewardOverlayEl.classList.remove('is-entering');
    void this.bossRewardOverlayEl.offsetWidth;
    this.bossRewardOverlayEl.classList.add('is-entering');
  }

  public updateBossRewardProgress(ratio: number): void {
    if (!this.bossRewardProgressFillEl) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    this.bossRewardProgressFillEl.style.transform = `scaleX(${clamped.toFixed(3)})`;
  }

  public isBossRewardVisible(): boolean {
    return Boolean(this.bossRewardOverlayEl && !this.bossRewardOverlayEl.hidden);
  }

  public updatePerkSlots(equipped: readonly EquippedPerk[]): void {
    for (let i = 0; i < this.perkSlotEls.length; i++) {
      const slotEl = this.perkSlotEls[i];
      if (!slotEl) continue;
      const badgeEl = slotEl.querySelector<HTMLElement>('.perk-slot-badge');
      const rankEl = slotEl.querySelector<HTMLElement>('.perk-slot-rank');
      const perk = equipped[i];

      if (!perk) {
        slotEl.classList.add('empty');
        slotEl.classList.remove('is-rank-2');
        delete slotEl.dataset.perkId;
        delete slotEl.dataset.category;
        if (badgeEl) badgeEl.textContent = 'EMPTY';
        if (rankEl) rankEl.hidden = true;
        continue;
      }

      const meta = FIZZ_PERK_CATALOG.find((p) => p.id === perk.id);
      slotEl.classList.remove('empty');
      slotEl.classList.toggle('is-rank-2', perk.rank === 2);
      slotEl.dataset.perkId = perk.id;
      if (meta) {
        slotEl.dataset.category = meta.category;
      } else {
        delete slotEl.dataset.category;
      }
      if (badgeEl) {
        badgeEl.textContent = meta?.badge ?? perk.id.replace(/_/g, ' ').toUpperCase();
      }
      if (rankEl) {
        rankEl.hidden = perk.rank !== 2;
        rankEl.textContent = '★ II';
      }
    }
  }

  public setAdReviveLoading(loading: boolean): void {
    if (!this.watchAdReviveBtn) return;
    this.watchAdReviveBtn.disabled = loading;
    this.watchAdReviveBtn.classList.toggle('is-loading', loading);
    this.watchAdReviveBtn.textContent = loading
      ? 'UNCORKING AD...'
      : 'WATCH AD — SECOND UNCORK [REVIVE]';
  }

  public showDeathScreen(
    wave: number,
    score: number,
    kills: number,
    banks: number,
    maxStyle: number = 1,
    optionsOrCheckpointWave?:
      | number
      | {
          reviveAvailable?: boolean;
          breadcrumbsEarned?: number;
          worldTitle?: string;
        }
  ): void {
    this.setScreen('dead', true);
    if (this.deathWaveEl) this.deathWaveEl.textContent = String(wave);
    if (this.deathScoreEl) this.deathScoreEl.textContent = String(score);
    if (this.deathKillsEl) this.deathKillsEl.textContent = String(kills);
    if (this.deathBanksEl) this.deathBanksEl.textContent = String(banks);
    if (this.deathStyleEl) this.deathStyleEl.textContent = `x${maxStyle}`;

    const isLegacyNumber = typeof optionsOrCheckpointWave === 'number';
    const cpWave =
      isLegacyNumber && Number.isFinite(optionsOrCheckpointWave)
        ? Math.max(0, Math.round(optionsOrCheckpointWave))
        : 0;
    const hasCheckpoint = cpWave > 0;
    const opts = isLegacyNumber || !optionsOrCheckpointWave ? {} : optionsOrCheckpointWave;
    const reviveAvailable = Boolean(opts.reviveAvailable);
    const breadcrumbsEarned = Math.max(0, Math.round(opts.breadcrumbsEarned ?? 0));

    if (this.deathKickerEl) {
      const formattedWorld =
        opts.worldTitle?.toLowerCase() === 'newyork'
          ? 'NEW YORK ROOFTOPS'
          : opts.worldTitle?.toUpperCase();
      this.deathKickerEl.textContent = formattedWorld
        ? `UNCORKED IN ${formattedWorld}`
        : 'UNCORKED IN ACTION';
    }
    if (this.deathBreadcrumbsEarnedEl) {
      this.deathBreadcrumbsEarnedEl.textContent = `+${breadcrumbsEarned} BREADCRUMBS`;
    }
    if (this.watchAdReviveBtn) {
      this.watchAdReviveBtn.hidden = !reviveAvailable;
      if (reviveAvailable) {
        this.setAdReviveLoading(false);
      }
    }

    if (this.retryCheckpointBtn) {
      this.retryCheckpointBtn.hidden = !hasCheckpoint;
      if (hasCheckpoint) {
        this.retryCheckpointBtn.textContent = `RETRY CHECKPOINT — WAVE ${cpWave} [R]`;
      }
    }
    if (this.freshRunBtn) {
      this.freshRunBtn.classList.toggle('primary', !hasCheckpoint && !reviveAvailable);
    }
    if (this.deathRetryPromptEl) {
      if (reviveAvailable) {
        this.deathRetryPromptEl.textContent =
          'WATCH AD FOR SECOND UNCORK OR PRESS [R] FOR FRESH RUN';
      } else if (hasCheckpoint) {
        this.deathRetryPromptEl.textContent = `PRESS [R] TO RETRY CHECKPOINT (WAVE ${cpWave})`;
      } else {
        this.deathRetryPromptEl.textContent = 'PRESS [R] OR [LMB] TO INSTANT RETRY';
      }
    }
  }

  public hideDeathScreen(): void {
    if (this.deathScreenEl) {
      this.deathScreenEl.hidden = true;
    }
  }

  private normalizeEquippedPerks(
    ownedOrEquipped?: readonly (FizzPerkId | EquippedPerk)[] | number,
    legacyOwned?: readonly FizzPerkId[]
  ): EquippedPerk[] {
    const raw: readonly (FizzPerkId | EquippedPerk)[] =
      typeof ownedOrEquipped === 'number' || ownedOrEquipped === undefined
        ? (legacyOwned ?? [])
        : ownedOrEquipped;
    return raw.map((item): EquippedPerk => {
      if (typeof item === 'string') {
        return { id: item, rank: 1 };
      }
      return item;
    });
  }

  private createPerkCardElement(
    card: FizzPerkCard | DraftCardView,
    indexLabel: string,
    onClick?: () => void
  ): HTMLButtonElement {
    const isAwaken = Boolean('isAwaken' in card && card.isAwaken);
    const cardEl = document.createElement('button');
    cardEl.type = 'button';
    cardEl.className = isAwaken ? 'perk-card is-awaken' : 'perk-card';
    cardEl.dataset.perkId = card.id;
    cardEl.dataset.category = card.category;
    if (onClick) {
      cardEl.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
    }

    const topEl = document.createElement('div');
    topEl.className = 'perk-card-top';

    const leftEl = document.createElement('div');
    leftEl.className = 'perk-card-left';

    const keyBadge = document.createElement('span');
    keyBadge.className = 'perk-key-badge';
    keyBadge.textContent = indexLabel;

    const categoryBadge = document.createElement('span');
    categoryBadge.className = 'perk-category-badge';
    categoryBadge.dataset.category = card.category;
    categoryBadge.textContent = card.category;

    leftEl.append(keyBadge, categoryBadge);

    const badge = document.createElement('span');
    badge.className = isAwaken ? 'perk-badge awaken' : 'perk-badge';
    badge.textContent = isAwaken ? 'GOLD ★ II' : card.badge;

    topEl.append(leftEl, badge);

    const titleEl = document.createElement('div');
    titleEl.className = 'perk-title';
    titleEl.textContent = isAwaken ? `${card.title} ★ II` : card.title;

    if (isAwaken) {
      cardEl.dataset.rank = '2';

      const deltaRow = document.createElement('div');
      deltaRow.className = 'perk-gold-delta-row';
      const deltaPill = document.createElement('span');
      deltaPill.className = 'perk-gold-delta';
      deltaPill.textContent = card.goldDelta || 'RANK II UPGRADE';
      deltaRow.appendChild(deltaPill);

      const goldDescEl = document.createElement('div');
      goldDescEl.className = 'perk-desc perk-gold-desc';
      goldDescEl.textContent = card.goldDesc || card.desc;

      const baseDescEl = document.createElement('div');
      baseDescEl.className = 'perk-base-desc';
      baseDescEl.textContent = `Base: ${card.desc}`;

      cardEl.append(topEl, titleEl, deltaRow, goldDescEl, baseDescEl);
    } else {
      const descEl = document.createElement('div');
      descEl.className = 'perk-desc';
      descEl.textContent = card.desc;

      cardEl.append(topEl, titleEl, descEl);
    }

    return cardEl;
  }

  public showPerkDraft(
    cards: readonly (FizzPerkCard | DraftCardView)[],
    ownedOrEquipped?: readonly (FizzPerkId | EquippedPerk)[] | number,
    legacyOwned?: readonly FizzPerkId[]
  ): void {
    if (!this.perkDraftBannerEl || !this.perkDraftCardsEl) return;

    const resolvedEquipped = this.normalizeEquippedPerks(ownedOrEquipped, legacyOwned);

    if (this.perkSwapPromptEl) {
      this.perkSwapPromptEl.hidden = true;
      this.perkSwapPromptEl.replaceChildren();
    }

    this.perkDraftCardsEl.replaceChildren();
    const displayCards = cards.slice(0, 3);
    displayCards.forEach((card, idx) => {
      const cardEl = this.createPerkCardElement(card, `[${idx + 1}]`, () => {
        (this.perkClickHandler ?? this.callbacks?.onSelectPerk)?.(idx);
      });
      cardEl.dataset.index = String(idx);
      this.perkDraftCardsEl!.appendChild(cardEl);
    });

    this.renderOwnedPerksStrip(resolvedEquipped);
    this.updatePerkSlots(resolvedEquipped);
    this.perkDraftBannerEl.hidden = false;
  }

  public showPerkSwapSelector(
    pendingCard: FizzPerkCard,
    equipped: readonly EquippedPerk[],
    onConfirmSlot: (slotIdx: number) => void,
    onCancel: () => void
  ): void {
    if (!this.perkDraftBannerEl || !this.perkDraftCardsEl) return;

    this.perkDraftCardsEl.replaceChildren();
    const pendingEl = this.createPerkCardElement(pendingCard, 'NEW');
    pendingEl.classList.add('is-pending-swap');
    this.perkDraftCardsEl.appendChild(pendingEl);

    if (this.perkSwapPromptEl) {
      this.perkSwapPromptEl.replaceChildren();
      const promptText = document.createElement('span');
      promptText.textContent =
        'SLOTS FULL (4/4) // PRESS [1]-[4] OR CLICK AN EQUIPPED SLOT BELOW TO SWAP, [ESC] BACK';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'perk-swap-cancel-btn';
      cancelBtn.textContent = '[ESC] BACK';
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onCancel();
      });

      this.perkSwapPromptEl.append(promptText, cancelBtn);
      this.perkSwapPromptEl.hidden = false;
    }

    this.renderOwnedPerksStrip(equipped, onConfirmSlot);
    this.updatePerkSlots(equipped);
    this.perkDraftBannerEl.hidden = false;
  }

  private renderOwnedPerksStrip(
    equippedPerks: readonly EquippedPerk[],
    onSlotClick?: (slotIdx: number) => void
  ): void {
    if (!this.perkOwnedStripEl) return;
    this.perkOwnedStripEl.replaceChildren();
    if (equippedPerks.length === 0) {
      this.perkOwnedStripEl.hidden = true;
      return;
    }

    const label = document.createElement('span');
    label.className = 'perk-owned-label';
    label.textContent = onSlotClick
      ? `SWAP SLOT (${equippedPerks.length}/4):`
      : `OWNED (${equippedPerks.length}/4):`;
    this.perkOwnedStripEl.appendChild(label);

    equippedPerks.forEach((perk, idx) => {
      const meta = FIZZ_PERK_CATALOG.find((p) => p.id === perk.id);
      const pill = document.createElement(onSlotClick ? 'button' : 'span');
      if (pill instanceof HTMLButtonElement) {
        pill.type = 'button';
      }
      pill.className = 'perk-owned-pill';
      if (onSlotClick) {
        pill.classList.add('is-swappable');
        pill.addEventListener('click', (e) => {
          e.stopPropagation();
          onSlotClick(idx);
        });
      }
      if (perk.rank === 2) {
        pill.classList.add('is-rank-2');
      }
      pill.dataset.perkId = perk.id;
      pill.dataset.slotIndex = String(idx);
      const titleText = meta ? meta.title : perk.id.replace(/_/g, ' ').toUpperCase();
      const rankSuffix = perk.rank === 2 ? ' ★ II' : '';
      if (meta) {
        pill.dataset.category = meta.category;
        pill.title = meta.desc;
      }
      pill.textContent = onSlotClick
        ? `[${idx + 1}] ${titleText}${rankSuffix}`
        : `${titleText}${rankSuffix}`;
      this.perkOwnedStripEl!.appendChild(pill);
    });

    this.perkOwnedStripEl.hidden = false;
  }

  public updatePerkDraftTimer(_remainingSec: number): void {
    // Untimed checkpoint perk draft — kept as a no-op until Phase 2 removes caller.
  }

  public hidePerkDraft(): void {
    if (this.perkDraftBannerEl) {
      this.perkDraftBannerEl.hidden = true;
    }
    if (this.perkSwapPromptEl) {
      this.perkSwapPromptEl.hidden = true;
    }
    if (this.perkDraftCardsEl) {
      this.perkDraftCardsEl.replaceChildren();
    }
    if (this.perkOwnedStripEl) {
      this.perkOwnedStripEl.replaceChildren();
      this.perkOwnedStripEl.hidden = true;
    }
  }

  public isPerkDraftVisible(): boolean {
    return Boolean(this.perkDraftBannerEl && !this.perkDraftBannerEl.hidden);
  }

  public resetStats(): void {
    this.killCount = 0;
    this.bankCount = 0;
    this.lastFeathers = -1;
    if (this.featherHitTimeoutId !== null) {
      window.clearTimeout(this.featherHitTimeoutId);
      this.featherHitTimeoutId = null;
    }
    if (this.featherHealTimeoutId !== null) {
      window.clearTimeout(this.featherHealTimeoutId);
      this.featherHealTimeoutId = null;
    }
    if (this.goldProcTimeoutId !== null) {
      window.clearTimeout(this.goldProcTimeoutId);
      this.goldProcTimeoutId = null;
    }
    if (this.goldProcFlashEl) {
      this.goldProcFlashEl.classList.remove('show');
    }
    if (this.bottomLeftHudEl) {
      this.bottomLeftHudEl.classList.remove('hit-flash', 'heal-pulse');
      this.bottomLeftHudEl.dataset.healthState = 'normal';
      this.bottomLeftHudEl.dataset.critical = 'false';
    }
    this.hidePerkDraft();
    this.updateBossHud(false);
    this.showBossIntroOverlay(false);
    this.showBossRewardOverlay(false);
    this.updatePerkSlots([]);
    this.hudOverlay.dataset.kills = '0';
    this.updateInfraredVisor(false);
    if (this.bankCounterEl) {
      this.bankCounterEl.textContent = '0 BANK';
      this.bankCounterEl.hidden = true;
    }
    this.updateScore(0);
    this.updateStyle(1, 'STRADA', 0);
    this.updateWaveProgress(1, 1, 1, false);
    this.updateWaveMutator(null);
    this.updateStragglerIndicators([], 0);
    const defaultMaxFeathers = this.isTouchDevice
      ? GameConfig.mobile.maxFeathers
      : GameConfig.player.maxFeathers;
    this.updateFeathers(defaultMaxFeathers, defaultMaxFeathers);
    this.updateWeaponStance('popgun', true);
    this.mugshotIsRush = false;
    this.mugshotOverrideMood = null;
    this.refreshPigeonMugshot();
  }

  private mountPigeonMugshot(): void {
    if (!this.bottomLeftHudEl) return;
    const row = this.bottomLeftHudEl.querySelector('.feather-hud-row');
    if (!row) return;
    let el = document.getElementById('pigeon-mugshot');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pigeon-mugshot';
      el.className = 'pigeon-mugshot';
      el.setAttribute('aria-hidden', 'true');
      row.prepend(el);
    }
    this.mugshotEl = el;
    this.refreshPigeonMugshot();

    if (this.mugshotIdleIntervalId === null) {
      const lookCycle: MugshotLook[] = [0, -1, 0, 1, 0, -1, 1, 0];
      let step = 0;
      this.mugshotIdleIntervalId = window.setInterval(() => {
        step = (step + 1) % lookCycle.length;
        this.mugshotLook = lookCycle[step];
        const shouldBlink = step === 2 || step === 6;
        if (shouldBlink && this.mugshotMood === 'idle') {
          this.mugshotBlink = true;
          this.refreshPigeonMugshot();
          window.setTimeout(() => {
            this.mugshotBlink = false;
            this.refreshPigeonMugshot();
          }, 120);
        } else {
          this.refreshPigeonMugshot();
        }
      }, 1350);
    }
  }

  private triggerMugshotMood(mood: MugshotMood, durationMs: number): void {
    if (this.mugshotOverrideTimeoutId !== null) {
      window.clearTimeout(this.mugshotOverrideTimeoutId);
    }
    this.mugshotOverrideMood = mood;
    this.refreshPigeonMugshot();
    this.mugshotOverrideTimeoutId = window.setTimeout(() => {
      this.mugshotOverrideMood = null;
      this.mugshotOverrideTimeoutId = null;
      this.refreshPigeonMugshot();
    }, durationMs);
  }

  private refreshPigeonMugshot(): void {
    if (!this.mugshotEl) return;
    const resolved: MugshotMood =
      this.mugshotOverrideMood ??
      (this.mugshotIsRush
        ? 'overdrive'
        : this.lastFeathers > 0 && this.lastFeathers <= 1
          ? 'critical'
          : 'idle');
    this.mugshotMood = resolved;
    this.mugshotEl.dataset.mood = resolved;
    this.mugshotEl.innerHTML = renderPigeonMugshotSvg(
      resolved,
      this.mugshotLook,
      this.mugshotBlink
    );
  }

  private mountDynamicCrosshairTicks(): void {
    if (!this.crosshairDot) return;
    if (!this.crosshairDot.querySelector('.xhair-tick')) {
      const dirs = ['t-top', 't-bottom', 't-left', 't-right'] as const;
      for (const dir of dirs) {
        const tick = document.createElement('span');
        tick.className = `xhair-tick ${dir}`;
        tick.setAttribute('aria-hidden', 'true');
        this.crosshairDot.appendChild(tick);
      }
      this.crosshairDot.style.setProperty('--xhair-gap', '4px');
    }

    // Mount sleek stamina slider directly under the crosshair
    const container = this.crosshairDot.parentElement;
    if (container && !document.getElementById('crosshair-stamina-bar')) {
      const bar = document.createElement('div');
      bar.id = 'crosshair-stamina-bar';
      bar.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('div');
      fill.id = 'crosshair-stamina-fill';
      bar.appendChild(fill);
      container.appendChild(bar);
      this.staminaBarEl = bar;
      this.staminaFillEl = fill;
    }

    // Mount remaining cork ammo strip directly above the bottom-left health/feathers bar
    if (this.bottomLeftHudEl && !document.getElementById('cork-ammo-strip')) {
      const strip = document.createElement('div');
      strip.id = 'cork-ammo-strip';
      strip.setAttribute('aria-label', 'Cork Ammo');
      const corkSvg = `<svg viewBox="0 0 12 18" width="11" height="17" aria-hidden="true">
        <path d="M2 5 C2 2 10 2 10 5 L9.4 7.5 L2.6 7.5 Z" fill="#e8c896" stroke="#1c1510" stroke-width="1.1"/>
        <rect x="2.6" y="7.5" width="6.8" height="2" fill="#ffd32a" stroke="#1c1510" stroke-width="0.9"/>
        <path d="M3 9.5 L9 9.5 L8.2 16.5 L3.8 16.5 Z" fill="#c8965a" stroke="#1c1510" stroke-width="1.1"/>
      </svg>`;
      this.corkPipEls = [];
      for (let i = 0; i < 4; i++) {
        const pip = document.createElement('span');
        pip.className = 'cork-pip';
        pip.innerHTML = corkSvg;
        strip.appendChild(pip);
        this.corkPipEls.push(pip);
      }
      const tag = document.createElement('span');
      tag.className = 'cork-ammo-tag';
      tag.textContent = '4/4';
      strip.appendChild(tag);
      this.corkTagEl = tag;
      this.bottomLeftHudEl.appendChild(strip);
    }
  }

  public pulseCrosshairBloom(
    amountPx: number = 7,
    flash?: 'hit' | 'kill'
  ): void {
    this.crosshairBloomPx = Math.min(18, Math.max(this.crosshairBloomPx, amountPx));
    if (flash && this.crosshairDot) {
      const cls = flash === 'kill' ? 'xhair-kill' : 'xhair-hit';
      this.crosshairDot.classList.remove('xhair-hit', 'xhair-kill');
      this.crosshairDot.classList.add(cls);
      if (this.crosshairFlashTimeoutId !== null) {
        window.clearTimeout(this.crosshairFlashTimeoutId);
      }
      this.crosshairFlashTimeoutId = window.setTimeout(() => {
        this.crosshairDot.classList.remove('xhair-hit', 'xhair-kill');
        this.crosshairFlashTimeoutId = null;
      }, 140);
    }
  }

  private mountSpeedMotionBlur(): void {
    if (!this.hudOverlay) return;
    let el = document.getElementById('speed-motion-blur');
    if (!el) {
      el = document.createElement('div');
      el.id = 'speed-motion-blur';
      el.setAttribute('aria-hidden', 'true');
      this.hudOverlay.prepend(el);
    }
    this.speedBlurEl = el;
  }

  public updateCrosshairDynamic(
    dt: number,
    moveRatio: number,
    isAirborne: boolean,
    isAiming: boolean,
    isSliding: boolean
  ): void {
    if (!this.crosshairDot) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0.016;
    this.crosshairBloomPx = Math.max(0, this.crosshairBloomPx - safeDt * 42);
    const baseGap = isAiming
      ? 2.5
      : 4.0 +
        Math.min(1.4, Math.max(0, moveRatio)) * 3.4 +
        (isAirborne ? 3.5 : 0) +
        (isSliding ? 2.2 : 0);
    const targetGap = Math.min(16, baseGap + this.crosshairBloomPx);
    this.crosshairCurrentGap +=
      (targetGap - this.crosshairCurrentGap) * Math.min(1, safeDt * 22);
    this.crosshairDot.style.setProperty(
      '--xhair-gap',
      `${this.crosshairCurrentGap.toFixed(1)}px`
    );

    if (this.speedBlurEl) {
      const fastFactor = Math.max(0, Math.min(1, (moveRatio - 1.12) / 0.65));
      const blurOpacity = isAiming ? 0 : Math.min(0.85, fastFactor * 0.78 + (isSliding ? 0.25 : 0));
      this.speedBlurEl.style.opacity = blurOpacity > 0.02 ? blurOpacity.toFixed(2) : '0';
    }
  }
}
