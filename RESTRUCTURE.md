# DOVE v2 — Gameplay, Arena, & UI/UX Restructure Blueprint

> **Purpose:** Pure game-design, level-design, and UX restructure document for pivoting **DOVE** from its v1 flat corridor MVP into a high-flow, vertical **Ghostrunner × DOOM Eternal** street-pigeon arena FPS.

---

## 1. Executive Vision Shift

### Why the v1 MVP Felt Unplayable
Even for skilled FPS players, the v1 prototype suffered from structural contradictions between its weapon, map, enemy AI, and UI:

| System | v1 Bottleneck | Gameplay Consequence |
| :--- | :--- | :--- |
| **Weapon vs. Enemies** | 1-in-the-chamber gun against 2-HP armored bots | Landing a clean direct shot **disarmed the player** into Rush while the bot recovered in 0.22s and fired back. |
| **In-Flight Purgatory** | Left-click disabled while cork bounces (up to 3.2s) | Fast-APM clicking felt jammed and unresponsive. |
| **Enemy Projectiles** | Bots fired at player speed (42 m/s) with armor-piercing instant-kill ricochets | Stray unseen bounces one-shot the player from full health; aim did not lock during telegraphing, neutralizing slides and dodges. |
| **Arena Layout** | Flat single-height maze of blind 90° baffles | Enemies swarmed from 360° dead angles before the player could ever line up a bank shot. |
| **Camera & Flow** | Locked 75° FOV + pointer-unlocking death screen | Claustrophobic peripheral vision, sluggish perceived speed, and slow click-to-restart friction that killed "one more try" momentum. |
| **HUD & Menus** | Centered brown SaaS-style card, `Trebuchet MS`, keycap wall, corner boxes, center-blocking kill banner | Looked generic and forced eyes away from the crosshair during fast combat. |

### The v2 North Star: `Ghostrunner` Flow × `DOOM Eternal` Dodgeable Chaos
* **Lethal, Instant-Flow Combat:** Standard enemies pop in 1 crisp hit. Accuracy and aggression always reward the player with momentum, pressure refills, and sustain.
* **Signature Trick-Shot Superpower:** A charged **5-Rebound Collateral Railgun** that pierces through entire packs of pigeons down narrow chutes.
* **True Bird Verticality:** Open sunlit piazza sightlines paired with bounce-pad cafe awnings, high Roman arch perches, overhead clotheslines, and mid-air **Wing-Glide** aiming.
* **Fair, Physical Chaos:** Slow, glowing, dodgeable enemy projectiles and readable color-coded flock roles turn survival into a kinetic movement dance.
* **Zero-Friction Arcade UX:** Live 3D diorama title screen, center-locked reticle HUD, 92° default FOV, and 0.2-second pointer-locked instant retries.

---

## 2. Weapon Restructure: Dual-Function Champagne Popgun

### Option A — Shared "Fizz-Pressure" Tank
Rather than forcing a strict 1-bullet PvP duel mechanic onto multi-enemy Wave Survival, the emerald champagne bottle operates on a **100% Carbonation Pressure Tank** shared between two firing modes:

| Mode | Input | Tank Cost | Behavior & Role |
| :--- | :--- | :--- | :--- |
| **Primary: Snap-Pop** | Tap `LMB` | ~20–25% (4–5 shots per full tank) | Fast, crisp, zero-bounce hipfire cork. Instant 1-tap kills on standard Street Runners while sliding, bhopping, or gliding. Zero dead-click lockouts. |
| **Secondary: 5-Rebound Collateral Railgun** | Hold `RMB` to Aim & Charge, release (or click `LMB`) to Fire | 100% (or full remaining pressure when charged) | Hyper-velocity golden cork that **pierces through unlimited enemies** (causing multi-bird collaterals) and **only despawns after completing 5 wall rebounds** (or max lifetime). |
| **Toothpick Overdrive** | Automatic on 0% Pressure (or instant melee key) | 0% | High-speed melee dash-shiv state. Zero waiting for projectiles in flight. |

### Core Combat Loop

```text
[FIZZ PRESSURE TANK: 100%]
   ├── Tap LMB (Snap-Pop) ──────────> Fast 1-tap crowd control (costs 20–25% pressure)
   ├── Hold RMB (Collateral Railgun) > Aimed 5-rebound piercing golden cork
   │      ├── 2+ Bird Collateral ───> INSTANT 100% RE-PRESSURIZE + Golden Feather Drop
   │      └── 0–1 Kills / Tank Empty > Instant TOOTHPICK OVERDRIVE (no dead-click gap)
   └── Tank Hits 0% ────────────────> TOOTHPICK OVERDRIVE (+Speed, Dash-Lunge)
                                         ├── 1 Shiv Kill ──> INSTANT 100% RE-PRESSURIZE + Heal
                                         └── Timer Expires > Rapid Auto-Re-Pressurize
```

### Key Weapon Feel Upgrades
* **Eliminate "Cork in Flight" Dead Clicks:** Firing never locks out input. If your shot empties the tank, **Toothpick Overdrive** snaps in immediately while your cork continues bouncing and scoring kills in the background.
* **First-Bounce Smart Magnetism + Gold Lock-On Preview:** Add subtle **6°–8° aim-magnetism on Bounce 1** (scaling up on Bounces 2–5) so high-speed bank shots feel heroic rather than pixel-fussy. Turn the dashed ricochet preview line **bright gold** the instant its predicted path intersects an enemy or collateral chain.
* **Skill-Ceiling Bonus — Toothpick Cork Parry:** Well-timed toothpick swings clash enemy melee lunges with hit-stop priority AND can **deflect slow incoming enemy cork orbs** straight back into the flock.
* **Preserving Classic One-in-the-Chamber:** Do not delete the original OITC ruleset—preserve it cleanly as a separate arcade/future PvP ruleset (**Classic 1-Chamber Duel**, where `Fizz Tank = 1 shot`).

---

## 3. Map & Movement Restructure: The Piazza Bowl + 3-Tier Bird Verticality

### Open Sightlines + Dedicated "Pinball Chutes"
* **Clear the Blind Center Maze:** Remove the cramped interior vision-blocking baffles that cause off-screen corner ambushes. Open the arena core into a **Sunlit Sunken Piazza / Fountain Bowl** giving clean **25–35m sightlines** so players can spot incoming packs and plan collateral angles early.
* **Frame the Perimeter with Pinball Chutes:** Keep tight, clean 90° masonry alleys around the outer ring and archway approaches. These corridors act as deliberate **collateral funnels** where a single 5-rebound Railgun shot ricochets back and forth through an entire line of pursuing birds.

### 3 Tiers of Pigeon Verticality
You play a bird—combat should celebrate height without sluggish climbing or mantling:
1. **Tier 1 — Street Bowl & Pinball Chutes:** Fast cobblestone ground slides, timed bhops, and high-speed strafe-dodging around the central fountain.
2. **Tier 2 — Trampoline Cafe Awnings & Market Umbrellas:** Striped fabric awnings and café umbrellas act as **springy bounce-pads**. Touching one instantly rockets the pigeon skyward with an elastic fabric *thwump*, maintaining full horizontal momentum.
3. **Tier 3 — Sniper Perches & Overhead Wires:** Landable Roman arch crowns, 2nd-story shuttered window balconies, and **overhead clotheslines / power lines** strung across the piazza that players can perch or slide along for commanding downward Railgun angles.

### Mid-Air "Wing-Glide" Aiming & Anti-Camp Balance
* **Wing-Glide Aim (Aerial Focus):** Holding `RMB` (Railgun charge) while airborne **flares your wings**, slowing gravity into a smooth **1.5-second hover-glide** with subtle focus zoom.
  * *Signature Sequence:* Bounce off a cafe awning → flare wings high above the piazza → read a pack of 5 runners funneling through a chute below → lock gold preview → unleash a 5-rebound triple collateral → dive-slide back to street level.
* **Dynamic Anti-Camp Pressure:** Perches are launching pads, not bunkers. Standing stationary on an elevated perch for **>3 seconds** draws arcing mortar-corks from Lobbers (or swooping aerial harassers), nudging the player to leap to the next awning or dive into melee.

### Interactive Arena Toys (Replacing Static Ankle-Blockers)
Turn decorative street props into high-skill combat toys:
* **Explosive Fizz Coolers / Champagne Crates:** Shooting a chilled crate bursts it in a fizzy shockwave that pops nearby runners and launches survivors skyward for mid-air follow-ups.
* **Hanging Metal Tavern Signs:** Wrought-iron street signs suspended above alley mouths. Banking a charged Railgun cork off a hanging sign rings a loud church-bell *DONG* and auto-magnets the rebound straight downward onto the nearest Enforcer or crowd below.

---

## 4. DOOM-Style Flock Ecology, Dodgeable Projectiles & Sustain

### True Dodgeball Enemy Projectiles
* **~60% Slower, High-Visibility Orbs:** Drop enemy projectile speed from 42 m/s down to **~14–16 m/s**. Style them as larger, glowing fizzy orbs that players can genuinely sidestep, jump-flap over, or crouch-slide underneath on pure reaction.
* **No Cheap Enemy Ricochets:** Enemy orbs shatter on first wall contact—5-bounce geometry lethality belongs exclusively to the player. Cap all incoming enemy hits at **1 Feather max** (never instant-kill from full health).
* **Locked Telegraph + Global Attack Tokens:**
  * Bots emit a clear **0.45s audible fizzy bottle-shake** and lock their aim direction at telegraph start—rewarding slides and air-dodges.
  * Enforce a global **Attack Token cap** (max **1–2 bots** allowed to fire simultaneously regardless of flock size) so waves stay chaotic without synchronized off-screen firing squads.
  * Replace instant 0ms bot melee zaps with a readable visual/audible lunge windup.

### 3 Color-Coded Flock Roles (0.1-Second Silhouette Readability)
Replace uniform slate-grey shooter bots with distinct visual silhouettes and high rim contrast against warm Rome stone:

| Role | Wave Share | Silhouette & Visual Read | Combat Behavior & Counterplay |
| :--- | :--- | :--- | :--- |
| **Street Runners** | ~70% | Dark-slate pigeons in **bright red sneakers**, aggressive forward sprint lean | 1-HP melee swarmers that chase in tight packs through chutes. Prime targets for **Snap-Pop chains** and **5-rebound Railgun collaterals**. |
| **Bottle Lobbers** | ~20% | **Bright white doves** with yellow café scarves holding glowing emerald bottles | Hop onto mid-crates/ledges and fire slow, dodgeable glowing orbs. High-priority targets that force constant movement. |
| **Armored Enforcers** | ~10% | Chunky **crows / pouters** wearing shiny **tin-can / centurion helmets** | Front armor *CLANGS* harmlessly against direct hipfire Snap-Pops. Instantly shattered by **wall-rebound bank shots** bypassing their guard or **Toothpick Overdrive** lunges. |

### Push-Forward Sustain & Choreographed Waves
* **3 Base Feathers + ~0.9s Post-Hit Grace:** Prevents frame-trap double-hits while keeping tension sharp.
* **Vampiric "Golden Feather" Sustain:** Landing a **Toothpick Overdrive kill** or a **2+ Bird Collateral Railgun kill** bursts out a magnetized **Golden Feather** that zips to the player—restoring **+1 Feather** (or boosting the Style Score Multiplier if already at full health). When injured, skilled players dive *into* the action rather than hiding.
* **Choreographed Wave Pacing:** Replace flat random border trickles with authored wave beats:
  * *Waves 1–2:* Runner packs + light Lobber pressure (naturally teaches Snap-Pop rhythm and Pinball Chute collaterals).
  * *Waves 3–4:* Introduce Tin-Helmet Enforcers + Awning-perched Lobbers.
  * *Every 5th Wave ("Flock Frenzy"):* High-tempo swarm climax or mini-boss pigeon, rewarding survival with a brief fountain bread-feast full heal before the next escalation tier.

---

## 5. Complete UI, HUD, & Menu Overhaul

### Audit: Why the v1 UI, HUD, and Main Menu Felt Horrid
1. **Generic "Centered Brown Card" Main Menu:** A 610px dark-brown rounded modal card over a muddy vignette, styled with `Trebuchet MS`, a crude clip-art SVG crest, pill-inside-pill strips, and an unstyled range slider slapped dead-center.
2. **Broken Zero-Tutorial Rule:** Dumped 6 `<kbd>` keycap badges onto the player before they moved an inch.
3. **No Pause Menu:** Pressing `ESC` threw the player back onto the exact same `"CLICK TO ENTER ALLEYWAY"` title card instead of a real Pause overlay.
4. **Corner-Heavy, Vision-Blocking HUD:** Three stacked brown rounded boxes in the top-left, a redundant text pill at bottom-center (`CORK LOADED`), and a giant kill-feed pill popping up at upper-center (`top: 23%`)—directly blocking vertical/aerial sightlines.
5. **Pointer-Unlocking Death Screen:** Dying exited pointer lock and forced slow cursor movement to click an HTML `"PLAY AGAIN"` button, shattering *Ghostrunner* retry addiction.

### Redesigned Title Screen & Pause UX
* **Visual Direction:** *Italian Futurist Street Poster × Neon White / ULTRAKILL Arcade.* Sharp, high-contrast, bold condensed display typography (no `Trebuchet MS`), crisp tabular monospace numerals, slight kinetic slant (3°–4°), zero rounded SaaS cards, zero drop-shadow mud.
* **Live 3D Diorama Title Screen:**
  * Ditch the centered modal box completely. Open directly onto a **live sunlit orbiting 3D camera** framing your sneaker-wearing pigeon perched on a Roman arch overlooking the piazza while distant pigeons waddle below.
  * **Asymmetric Left-Anchored Stack:** Clean slanted title lockup (`DOVE`) + crisp action list:
    * **PLAY — WAVE SURVIVAL** *(instant launch)*
    * **CLASSIC 1-CHAMBER** *(preserved OITC ruleset / PvP teaser)*
    * **TRASH WARDROBE** *(cosmetic economy hook)*
    * **SETTINGS** *(opens a clean slide-out side drawer—never raw sliders floating on the hero screen)*
* **Settings Drawer (Including Desktop FOV Slider):**
  * Aim Sensitivity, Master/SFX Audio Mix, Mute Toggle, and a **Field of View Slider (`75°–110°`, default bumped from `75°` to `92°`)**. Raising default desktop FOV immediately fixes tunnel vision, expands peripheral threat awareness, and makes slides/bhops feel dramatically faster.
* **Dedicated Pause Menu (`ESC`):** Crisp blurred freeze-frame with **Resume**, **Restart Run**, **Settings**, and **Quit to Title**.

### Redesigned "Center-Locked" Combat HUD (Eyes Never Leave the Crosshair)
In a high-speed movement shooter, glancing at screen corners gets you killed. Put **90% of combat telemetry right around the reticle and on the weapon itself**:

| Element | Placement | Behavior |
| :--- | :--- | :--- |
| **Fizz Pressure Arc** | Razor-thin **Left Bracket** hugging the crosshair | Displays 4–5 crisp segments for Snap-Pops; holding `RMB` fuses them into a rising, glowing golden Railgun charge arc. |
| **Wing-Glide Stamina Arc** | Razor-thin **Right Bracket** hugging the crosshair | Auto-fades in only while airborne/gliding; completely invisible when full on the ground. |
| **Diegetic Bottle Gauge** | Directly on the 3D glass champagne bottle in hand | Glowing rising fizz bubbles, cork tension creep, and tactile bottle vibration at 100% Railgun charge. **Deletes the bottom `"CORK LOADED"` pill entirely.** |
| **Directional Threat Chevrons** | Minimal translucent arcs ~90px around center reticle | Points cleanly toward incoming off-screen glowing orbs or close behind-the-back Runners. |
| **Feather Health & Speed Lines** | Frameless **Bottom-Left** + peripheral screen edges | 3 bold, high-contrast feather silhouettes with crisp shadows (no brown container box) + subtle dynamic peripheral speed-lines during slides/bhops/Overdrive. |
| **Wave Progress & Style Multiplier** | Frameless **Top-Right** | Clean `WAVE 03` readout with a slim remaining-flock progress bar, dynamic **Style Multiplier (`x1` → `x5 UNCORKED!`)**, and compact right-aligned kill ticks (never blocking top-center aerial space). |

### 0.2-Second "Ghostrunner" Instant Restart Flow
* **Never Break Pointer Lock on Death:** When the player loses their final feather, trigger a punchy stylized freeze-frame overlay (**`PLUCKED — PRESS [R] OR [LMB] TO INSTANT RETRY`**, with `ESC` available to unlock cursor and inspect stats/menu).
* Pressing `R` or `LMB` resets the wave/run and drops the player straight back into full pointer-locked control in **under 0.2 seconds**.

---

## 6. Recommended Phased Implementation Roadmap

Build and playtest in four clean vertical slices so game feel is validated at every step before stacking complexity:

1. **Phase 1 — Core Gun Feel & Flow Foundation:**
   Bump default FOV to `92°` (+ slider), implement Option A Dual-Function Popgun (**Snap-Pop** + piercing **5-Rebound Collateral Railgun** + instant **Toothpick Overdrive** with zero `IN_FLIGHT` dead clicks), 1st-bounce magnetism + gold trajectory lock, and pointer-locked `R`/`LMB` instant restart.
2. **Phase 2 — DOOM Flock Ecology & Sustain:**
   Split bots into **Runners (70%) / Lobbers (20%) / Enforcers (10%)** with color-coded silhouettes, cut enemy orb speed to ~15 m/s with locked aim telegraphs & Attack Tokens, remove lethal enemy ricochets, raise player to 3 Feathers, and add Golden Feather heal-on-shiv/collateral + Toothpick Cork Parry.
3. **Phase 3 — Vertical Piazza Bowl & Toys:**
   Clear central blind baffles into the open sunken piazza + outer Pinball Chutes, convert cafe awnings into springy trampoline bounce-pads, open Tier 3 arch/balcony/clothesline perches, add **Mid-Air Wing-Glide** aiming + anti-camp pressure, and place explosive Fizz Coolers & ricochet Tavern Signs.
4. **Phase 4 — UI, HUD & Title Overhaul:**
   Replace the centered brown card with the **Live 3D Diorama Title Screen**, street-poster typography, slide-out Settings drawer, dedicated `ESC` Pause Menu, and the **Center-Locked Reticle + Diegetic Bottle HUD**.


---

# v2.1 — Difficulty, AI, Railgun Feel & District Map Expansion

> **Playtest verdict on v2:** HUD and core loop land well. But the game is now **too easy**, birds **clump into a single blob**, the **Railgun is hard to aim**, the **50×50 arena is too small**, and **holding RMB lets the player fly out of the map**.

## 7. Diagnosis (Why v2 Feels This Way)

| Issue | Root Cause |
| :--- | :--- |
| **Too easy** | Player walks at 7.8 m/s (12–15 sliding) while Runners top out ~6.5 m/s, so they can never catch you. All bots are locked to ground level, so any crate, awning, or arch makes ~80% of the wave harmless. Early waves only throw one slow orb every ~4 s. |
| **Birds clump** | Melee roles are always in "rush" mode, which **turns off lane-flanking**. Their separation radius is tiny (~1.5 m), and every bird aims at the player's exact position, so they form a conga line. |
| **Railgun hard to aim** | (1) Firing on **RMB release** fights flick muscle memory, and you can't cancel without dumping the tank. (2) Enemy hit detection uses a **zero-width ray**. (3) Downward shots hit the floor and **bounce up into the sky**. (4) The aim zoom narrows FOV **without scaling mouse sensitivity**. (5) The preview line shows the **un-magnetized** path. |
| **Map too small** | At 92° FOV and 13–15 m/s, crossing 50 m takes ~3 s. One awning launch hits the boundary. It's all one flat floor with thin ledges pasted on top. |
| **RMB map escape** | Wing-Glide cuts gravity by ~90% **while still rising**. A flat jump + RMB reaches ~10 m, and awning + RMB reaches ~21 m, clearing the 7.4 m perimeter walls. The floor collision also extends past the walls into the void. |

---

## 8. Movement Fix: Apex-Only Wing-Glide
* **Wing-Glide only engages once vertical velocity is ≤ 0** (falling). Rising arcs always use full gravity.
* Target peaks: flat jump ≈ **1.5 m**, flap ≈ **+1.2 m**, awning launch ≈ **6.5 m**. Wing-Glide only stretches **horizontal hang time** after the peak, never altitude.
* Wing-Glide drains while active. It refills only on landing, not on mid-air awning chains past 2 in a row (prevents infinite sky-hopping).

---

## 9. Railgun Feel Overhaul (ULTRAKILL-Style Controls)
1. **Hold RMB = aim/charge (no time limit). Click LMB = fire on the exact frame you choose. Release RMB without firing = cancel at zero pressure cost.**
2. **Fat bore:** The charged Railgun hits enemies inside a **0.5–0.6 m radius** around its path (walls still use the thin cork radius). Flicks clip wings and shoulders, so collaterals actually connect.
3. **Floor-skim rule:** When a charged shot hits the floor at a downward angle, it **flattens into a chest-height (≈0.8 m) horizontal skim** without using a bounce. Shooting down from high ground becomes a pinball laser along the street.
4. **Zoom-matched sensitivity:** While aiming, mouse turn rate scales with the narrowed FOV, so flicks feel the same as hipfire.
5. **Honest preview:** The gold trajectory line shows the **actual magnetized path**, including the auto-bend toward targets.
6. **Orb-Nuke skill shot:** Hitting a glowing enemy orb mid-air with a charged Railgun **detonates it into a fizzy shrapnel burst** (ULTRAKILL coin/core feel).

---

## 10. DOOM / ULTRAKILL Difficulty Pass

### Enemy Speed & Verticality
* **Runners: 9.5–10.5 m/s.** Faster than your walk, slower than your slide/bhop. Standing still or jogging gets you caught; movement tech keeps you alive.
* **Wing-Pounce:** After a short crouch telegraph (~0.3 s), Runners flap-leap up to **mid terraces and rooftops (≤ 6 m)**. High ground is a vantage point, never a safe zone.

### Pincer & Intercept Flock AI (Anti-Clump)
Each Runner gets one of three targeting roles when it spawns:

| Role | Share | Target |
| :--- | :--- | :--- |
| **Direct Chaser** | ~35% | Your current position |
| **Slide Interceptor** | ~35% | 4–6 m **ahead of your velocity**, cutting off where you're heading |
| **Lane Pincer** | ~30% | Arcs 35°–50° out to your left or right until within 5 m, then closes in |

* Flanking stays on even while rushing. Runner separation goes up to **≈2.8 m**, only tightening when squeezing through doorways.

### Projectile Patterns (Still Dodgeable, Now Demanding)
* Enemy orbs at **16–18 m/s**, telegraphed, with locked aim.
* **3-orb horizontal fan (Lobbers):** forces a jump or flap over the sweep, not a tiny sidestep.
* **Ground fizz-wave (Enforcer slam):** an expanding ring along the floor you must jump or glide over.
* **Sniper Gull (Wave 3+):** sits on boundary rooftops with a thin tracking laser that **locks 0.25 s before firing** a fast bolt. Dodge on the lock, or shoot it first.

### Wave Pressure
* Spawn in **packs of 5–6**. The next pack triggers when **50% of the current pack is dead**, so overlapping packs keep **10–16 birds alive** in mid and late waves.
* Attack token cap scales with wave: **2 → 3 → 4**.
* Birds enter from **doorways, gated side alleys, and 2nd-floor balconies**, not from thin air on open ground.

---

## 11. Map Expansion: Open Italian Street-and-Rooftop District

### Footprint
* Grow from **50×50 m to ~85×85 m** (~3× playable area). Room to chain 2–3 slides, an awning launch, and a wire slide without hitting the edge.

### Inner Ring — Playable 1–2 Story Shops (4–6 m Roofs)
* Chunky corner cafés, bakeries, a gelateria, and archways with **flat walkable terraces and rooftops**.
* Both you and Wing-Pouncing Runners fight on top of them. Slide off eaves into the street and shoot down into alleys.
* Gaps between shops form **natural 25–40 m street lanes**, ideal for 5-rebound Railgun collaterals.
* At least one **roofed colonnade or tunnel**. A Railgun fired inside it keeps all 5 bounces trapped in the hallway.

### Elevation Layers (Walkable by Player AND Birds)
1. **Sunken Fountain Piazza (0 m):** central combat bowl with clean sightlines.
2. **Raised Café Esplanade (~3.2 m):** wraps two sides of the piazza and connects via **wide Roman staircases**. Birds charge up the steps; you skip them with awning bounce-pads.
3. **Shop Rooftops & Bridges (~4–6 m):** inner-ring roofs linked by clotheslines and short stone bridges.

### Outer Boundary — Staggered 2.5–3 Story Townhouses (10–13 m)
* Replace the thin 7.4 m fence with **solid 3D townhouses of varied heights (10 m / 11.5 m / 13 m)** and colors (ochre, terracotta, cream plaster), with sloped tile roofs, shutters, and flower boxes.
* Since max reachable height is ~6.5 m after the Apex-Only glide fix, **nobody can hop them in normal play**. A clean safety ceiling sits flush with the roof ridges as a backstop.
* Varied heights keep the **sky wide open and sunlit**. A neighborhood, not a prison yard.
* **No floor collision outside the boundary.** The void is unreachable by design.

### Open Vistas (Breaking the Box Feel)
* **2–3 wrought-iron gated side streets** between boundary houses, showing cobbles and warm haze continuing into the distance. You can see through and bank corks around them, but you can't walk through.
* **One Tiber canal / riverbank edge:** a low stone parapet overlooking water. Jumping out over the water triggers a **breezy updraft gust** that pushes you back onto the embankment. No invisible walls needed.

---

## 12. v2.1 Implementation Order
1. **Apex-Only Wing-Glide + boundary containment.** Fixes the map escape immediately.
2. **Railgun controls** (Hold RMB / Click LMB / cancel), fat bore, floor-skim, zoom-matched sensitivity, honest preview.
3. **Difficulty pass:** Runner speed + Wing-Pounce, Pincer/Intercept AI, fan/slam/sniper patterns, overlapping pack spawns.
4. **District map:** 85×85 footprint, inner shop rooftops, 3 elevation layers, staggered townhouse boundary, gated vistas, canal edge with updraft.


---

# v2.2 — Prada Infrared Slow-Mo, +1 Rebound Chains, Warmup & Map Polish

> **Goal:** Make bank shots **calculable and intentional** (not lucky), separate Wing-Glide from aiming, add a zero-text Warmup, fix senseless map corners, and add a clear Health Bar.

## 13. Controls & Input Separation
* **`RMB` (Hold):** Flips down **Prada Infrared Glasses**, charges the **Collateral Railgun**, and activates **Focus Slow-Mo** (~50–60% world speed). Release `RMB` without clicking `LMB` to cancel at zero pressure cost.
* **`LMB` (Click while holding `RMB`):** Fires the charged Railgun on the exact frame you choose.
* **`Space` (Hold while airborne):** Activates **Wing-Glide** (separated from `RMB` so you can glide and hipfire Snap-Pop without entering the infrared visor).

## 14. Prada Infrared + CS2 Impact Preview + `+1 Rebound Per Kill`
* **Prada Infrared Visor:** Subtle dark-tint visor vignette with crisp **thermal rim-highlights** on all pigeons, enemy orbs, and Fizz Coolers.
* **CS2-Style Final Placement:** Displays the full magnetized trajectory terminating in a **glowing 3D `X` / bullseye marker** at the final impact point. Any enemy intersected along the path glows bright thermal gold/red.
* **`+1 Rebound Per Kill`:** Every kill a Railgun cork scores mid-flight adds **+1 extra rebound** to its remaining bounces, rewarding multi-bird chain angles.
* **Aggression-Tied Slow-Mo:** Focus Slow-Mo drains while held (~1.5–2.0s max) and recharges faster on **kills and high-speed movement**, keeping it an aggressive reward rather than a passive crutch.

## 15. Warmup Wave 0 (Zero-Text Tutorial) & Mode Scope
* **Wave 0 ("Warmup"):** Player spawns into the live piazza with **0 hostile bots** and **2 passive target pigeons** near a marked bank wall. Popping them (or pressing `Skip`) immediately starts Wave 1.
* **Singleplayer Scope:** Focus 100% on **Wave Survival**. **Classic One-in-the-Chamber (OITC)** is shelved for future **Multiplayer (Phase 3)**.

## 16. Map Polish, Health Bar & Killstreak Foundation
* **Trim Senseless Corners & Pinch Corridors:** Widen tight choke points where bots snag and remove dead-end corner pockets that serve no sightline or bank purpose.
* **Elevated Rebound Surfaces:** Add **45° angled copper mirrors / tavern signs** at `2.5m–5m` height and clean piazza bank-boards at key intersections—giving rich intentional bank angles without blocking street sightlines or bot pathing.
* **Crisp Feather Health Bar:** Add an unmistakable **Feather Health Bar** (bottom-left) with hit-flash and heal-pulse feedback.
* **Killstreak Foundation:** Structure weapon stats so future killstreaks can upgrade either **Snap-Pop** (rapid-fizz / spread) or **Prada Railgun** (wider bore / faster Focus recharge).
