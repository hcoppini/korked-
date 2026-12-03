# DOVE — Project Brief & Architecture Blueprint

## 1. Executive Summary

**DOVE** is a momentum-driven, zero-tutorial, low-poly 3D arena FPS built for web portals (**CrazyGames** for PC core validation, **Poki** for casual scale). You play as a **street pigeon in sneakers** fighting through tight urban alleyways armed with a **one-in-the-chamber cork pop-gun** and a **toothpick shiv**.

* **Stack:** Vite + TypeScript + Three.js + Procedural Web Audio API
* **Performance Targets:** Locked 60 FPS on school Chromebooks/trackpads, strict 8–20 MB portal bundle limit (**current prototype: ~141 kB gzipped**).
* **Business Constraint:** 100% client-side launch ($0 server hosting costs) to build durable, owned IP toward a **2,000 PLN/month** revenue goal without risking ad-payout cashflow gaps.

---

## 2. Conversation & Design Evolution (How We Got Here)

Every core decision in **DOVE** was stress-tested against web-portal player psychology, input limitations, and solo-developer financial constraints:

1. **Pivot from Roblox Agency to Web Portals:**
   Moved away from launching an autonomous Roblox game agency (building on prior LUA / `luaws.pl` experience) due to heavy market oversaturation, high AI token burn, steep platform cuts, opaque moderation, and the risk of churning out low-effort "slop." Pivoted to owned web-standard IP where instant playability and distinct hooks win.
2. **Filtering the 3 Core Hooks (The 5-Second / Zero-Tutorial Rule):**
   Evaluated three candidate mechanics—*Ricochet Bank-Shots*, *Enemy Body-Swapping*, and *Magnetic Grapple/Repel*—against casual browser audiences who quit within 5–15 seconds if forced to read a tutorial or juggle complex bindings:
   * *Cut Magnetic Grapple/Repel:* High trackpad skill floor and brittle JS tether physics.
   * *Cut Enemy Body-Swapping:* Severe first-person spatial disorientation and heavy asset/controller scope creep.
   * *Selected Ricochet Bank-Shots:* Relies on a universal real-world mental model (billiards/pinball). Players discover bouncing accidentally on their very first missed shot—no tutorial required.
3. **Solving the "One in the Chamber" Penalty Void:**
   A raw 5-second unarmed timeout kills pacing. Tuned the miss penalty down to a **2.5-second Toothpick Adrenaline Rush** (+35% sprint speed, faster head-bob, FOV kick to 84°, automatic switch to a melee toothpick lunge). Keeping controls strictly **single-button modal** (`Left Click` shoots when loaded, stabs when empty) eliminates cognitive friction and generates viral, comedic *"Duel of the Whiffs"* clips.
4. **Iconic Identity Over Generic Cyberpunk:**
   Rejected generic sci-fi/cyberpunk visuals using the *Shell Shockers* ("eggs with guns") benchmark. Locked in **Pigeons in Sneakers** battling inside **tight European landmark corridors** (Rome, Paris) and **dense US alleys** (Manhattan, Brooklyn). This delivers instant thumbnail recognizability, comedic contrast, clean 90° walls for predictable bank shots, and natural occlusion culling for Chromebook performance.
5. **Tactile Projectile & *Garden Warfare 2* Audio Dopamine:**
   Selected **Corks** as the projectile (physically intuitive bounce + pressurized champagne uncork pop), ascending pentatonic tones per bounce, and a *Plants vs. Zombies: Garden Warfare 2*-inspired bell-chord + juicy pop kill chime paired with family/school-safe feather & breadcrumb explosions.
6. **Health & Counterplay (Option B — Feather Armor):**
   Selected **2-tier Feather Armor** over pure 1-hit kill to prevent cheap deaths from unseen stray ricochets while preserving high-skill lethality: intentional ricochet bank shots deal **150 damage** (armor-piercing instant kill), whereas direct hits and toothpick lunges deal **100 damage**.
7. **Avoiding the Multiplayer Cashflow Landmine:**
   Ad portals pay on Net-30/60 terms while authoritative FPS servers bill immediately on traffic spikes. Locked in a zero-burn 3-phase rollout:
   * **Phase 1:** Client-side Singleplayer Wave Survival ($0 server cost).
   * **Phase 2:** Simulated PvP Bot Arena (smart bots with realistic usernames/behaviors, zero queue times).
   * **Phase 3:** WebRTC / P2P room codes for friends' co-op and private PvP.

---

## 3. Locked-In Gameplay Mechanics & Tuning

### Controls (Zero-Tutorial)
* **`WASD`**: Move & waddle (with procedural pigeon head-bob)
* **`Space`**: Flap / Jump
* **`Mouse`**: Pointer-locked FPS aim
* **`Left Click`**: Contextual primary action — fires Cork when loaded, lunges with Toothpick during Adrenaline Rush

### Combat State Machine
```text
[SHOOT CORK]
   ├── Direct/Bank Hit (Kill) ──> GW2 Kill Chime + Feather Burst + INSTANT RELOAD
   └── Miss (After 3 Bounces) ──> 2.5s TOOTHPICK ADRENALINE RUSH (+35% Speed, FOV 84°)
                                     ├── Toothpick Shiv Kill ──> INSTANT RELOAD
                                     └── Timer Expires       ──> Auto-Reload Popgun
```

### Core Numbers (`src/game/config/GameConfig.ts`)
| Parameter | Value | Purpose |
| :--- | :--- | :--- |
| **Cork Speed** | `42.0` u/s | Fast yet visually readable in tight alleys |
| **Max Bounces** | `3` (`0.94` velocity retention) | Clean bank shots with ascending pentatonic pitch |
| **Direct Cork / Toothpick Damage** | `100` | Breaks armor or eliminates unarmored targets |
| **Ricochet Bank-Shot Damage** | `150` | Pierces feather armor for instant trick-shot kills |
| **Toothpick Melee Range** | `2.4m` (`60°` cone) | Forgiving, punchy close-quarters shiv |
| **Adrenaline Rush Duration** | `2.5s` (`1.35x` speed, `1.5x` bob) | High-tension panic sprint instead of dead downtime |
| **Player Feather Armor** | `2` layers (`0.5s` invuln on break) | Prevents cheap stray-bounce deaths |

---

## 4. Technical Architecture (`C:\Users\heito\Desktop\dove`)

Built with a strict `src/engine/` (reusable web 3D core) vs. `src/game/` (pigeon shooter specifics) split, zero third-party physics libraries, and 0 KB audio assets.

```text
dove/
├── index.html                           # Canvas, HUD overlay, Pointer-Lock blocker
├── src/
│   ├── main.ts                          # Bootstrap entry point
│   ├── style.css                        # Crosshair, cooldown ring, feather HUD, banners
│   ├── engine/
│   │   ├── audio/AudioSynth.ts          # 0 KB procedural Web Audio (cork pop, bounces, GW2 chime)
│   │   ├── input/InputManager.ts        # Pointer Lock, keyboard state, mouse deltas & LMB hook
│   │   └── renderer/Renderer.ts         # Three.js WebGLRenderer, basic shadows, warm Rome lighting
│   └── game/
│       ├── GameApp.ts                   # Main RAF loop, projectiles, bots, scoring, respawns
│       ├── config/GameConfig.ts         # Tunable movement, combat, and color constants
│       ├── entities/
│       │   ├── Player.ts                # FPS pigeon controller, head-bob, popgun/toothpick viewmodels
│       │   ├── CorkProjectile.ts        # Custom raycast reflection v' = v - 2(v·n)n & ribbon trail
│       │   └── Bot.ts                   # Low-poly sneaker-wearing pigeon AI & armor logic
│       ├── world/AlleyLevel.ts          # Tight 90° Rome corridor geometry, pillars & spawn points
│       └── ui/HUD.ts                    # Feather display, score, weapon state, kill notifications
```

---

## 5. Development Roadmap & Monetization

### Milestones
1. **Milestone 1 — Core Greybox Corridor Prototype *(Scaffolded & Playable)*:**
   Playable Rome alleyway, WASD + waddle movement, bouncing cork raycast physics, 0 KB Web Audio synth, 2.5s Toothpick Adrenaline Rush, basic bot pigeons, and HUD.
2. **Milestone 2 — Game Feel & "Juice" Pass:**
   Low-poly feather & breadcrumb burst particles on hit/death, 60ms kill hit-stop + camera kick, and subtle **15° bounce aim-magnetism** on bounce 2+ to make bank shots feel heroic.
3. **Milestone 3 — Map Polish & Smart Bot Arena:**
   Stylized European/US alley props (Rome arches & cafe tables, Paris awnings, Brooklyn fire escapes & dumpsters) and upgraded Bot AI (strafing, cork shooting, and toothpick rushing when they miss).
4. **Milestone 4 — Wave Survival, Cosmetics & Portal Launch:**
   Scaling endless wave survival mode, CrazyGames / Poki SDK integration (rewarded video revives, interstitials), cosmetic unlock shop, and Phase 3 WebRTC P2P room codes for playing with friends.

### Cosmetic Economy (Retention & Monetization)
Pigeons scavenge shiny urban trash, enabling a lightweight, zero-rigging cosmetic system:
* **Bird Breeds:** Classic City Pigeon, White Dove, Crow, Beach Seagull, French Pouter.
* **Trash Hats:** Paris Beret, Roman Centurion Helmet, Crushed Red Solo Cup, Pizza Slice, Mobster Fedora.
* **Toothpick Skins:** Classic Wooden Pick, Cocktail Umbrella, Flaming Matchstick, Plastic Olive Sword.
