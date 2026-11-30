# Assets

Every asset in `public/` must be listed here with its source and licence. CC0 is preferred.

## Files in `public/`

| File | Source | Author | Licence | Notes |
|---|---|---|---|---|
| `public/hdri/wooden_lounge_1k.hdr` (1.56 MB) | Poly Haven, "Wooden Lounge" — https://polyhaven.com/a/wooden_lounge | Greg Zaal | CC0 | Reflections on Low/Medium/High. |
| `public/hdri/wooden_lounge_2k.hdr` (6.12 MB) | Same asset, 2k | Greg Zaal | CC0 | Reflections on Ultra. |

| `public/audio/kenney/*.ogg` (38 files, 437 KB) | Kenney "Casino Audio" 1.1 — https://kenney.nl/assets/casino-audio (`kenney_casino-audio.zip`, 856 KB) | Kenney Vleugels | CC0 | card-slide 1–8, card-place 1–4, card-shove 1–4, card-fan 1–2, card-shuffle, chip-lay 1–3, chips-collide 1–4, chips-stack 1–6, chips-handle 1–6. Licence text kept in `public/audio/kenney/License.txt`. Dice sounds not included. |

### Which sounds use files and which are procedural

| Event | Source |
|---|---|
| `card.slide`, `card.tap`, `card.fold`, `card.peek` | Kenney samples (card-slide / card-place / card-shove / card-fan) |
| `chip.clack`, `chip.stack`, `chip.rake` | Kenney samples (chip-lay + chips-collide / chips-stack / chips-handle) |
| `shuffler.run` | Kenney card-shuffle, layered over a procedural motor |
| `card.flip`, `shuffler.dispense`, `table.knock`, UI clicks, tension, all stingers | Procedural (`src/audio/synth.ts`) |
| Music (3 lounge loops with erhu / guzheng colour) and room ambience | Procedural (`src/audio/music.ts`, `src/audio/ambience.ts`) |

Every event also has a procedural voice, used whenever a file is missing or not yet loaded. Freesound CC0 files weren't added: downloads there need a signed-in account.

## Fonts (npm, self-hosted by the build)

| Package | Weights used | Source | Licence |
|---|---|---|---|
| `@fontsource/cormorant-garamond` 5.3.0 | 600, 700 | Fontsource / Google Fonts (Christian Thalmann) | SIL OFL 1.1 |
| `@fontsource/inter` 5.3.0 | 400, 600 | Fontsource / Google Fonts (Rasmus Andersson) | SIL OFL 1.1 |
| `@fontsource/noto-serif-tc` 5.3.1 | 600 (also the card indices) | Fontsource / Google Fonts (Google) | SIL OFL 1.1 |
| `@fontsource/noto-sans-tc` 5.3.1 | 400, 600 | Fontsource / Google Fonts (Google) | SIL OFL 1.1 |

OFL is not CC0, but it allows bundling and redistribution with the game. The CJK fonts are split into unicode-range subsets, so browsers only download the characters on screen.

## Procedural assets (generated at runtime, original to this project)

These are drawn with Canvas 2D or built from Three.js primitives in `src/scene/`. They ship no third-party content, so there is no external licence. They are placeholders where noted, and can be replaced by CC0 files later.

| Asset | Where | Notes |
|---|---|---|
| Felt colour, fibre fleck, wear marks, printed layout (TRIPS / ANTE / BLIND / PLAY circles, pay tables, branding, emblem) | `scene/table.ts` | Re-rendered on language or pay table change. Final asset. |
| Felt fabric normal map | `scene/textures.ts` (`feltNormalCanvas`) | Tileable value noise. Placeholder for an ambientCG CC0 fabric normal. |
| Leather grain normal map | `scene/textures.ts` (`leatherNormalCanvas`) | Placeholder for an ambientCG CC0 leather set. |
| Brushed brass normal map | `scene/textures.ts` (`brushedNormalCanvas`) | Placeholder for an ambientCG CC0 metal set. |
| Card faces (52) and the gold-foil back, including the metal/roughness map | `scene/cards.ts` | Original design; suits are vector paths, not font glyphs. Final asset. |
| Chip faces, edge inserts and emboss bump maps (1 / 5 / 25 / 100 / 500 / 1000) | `scene/chips.ts` | Final asset. |
| Salon: carpet, wood panels, window-lattice screens, other tables, pendants, red lanterns | `scene/salon.ts` | Low-poly, meant to be seen through depth of field. |
| Reflection environment (warm room with a teal window and a red lantern, PMREM-filtered) | `scene/environment.ts` | Fallback used only if the HDRI fails to load. |

## Planned CC0 files (not downloaded yet)

| Slot | Intended source | Licence | Status |
|---|---|---|---|
| `public/textures/felt_*`, `leather_*` | ambientCG (ambientcg.com) fabric and leather sets | CC0 | Not downloaded. The procedural maps above stand in for them. |

## Development tools (not shipped in production builds)

| Tool | Source | Licence |
|---|---|---|
| stats.js (`three/addons/libs/stats.module.js`) | Bundled with three.js | MIT |
