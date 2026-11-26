# Meadowvale (3DTown)

A cozy first-person farming village in the spirit of Township, built with Three.js. Walk the village, tend the fields, run the windmill, coop, bakery and market, then zoom out to see the whole village from above. It runs in a phone's browser with nothing to install.

## Play
- **Phone:** drag on the left side to walk, drag on the right side to look around, and tap a building (or the **Open** button) to manage it. In the map, drag to pan and pinch to zoom.
- **Computer:** WASD to walk (Shift to run), drag to look, **E** to open a building, **M** for the map.

## What's in this first slice
- A golden-hour world with a live day/night cycle, a physical sky, soft shadows, image-based lighting, bloom and a painterly color grade.
- Wind-swept grass and wheat, swaying trees, flowers, a pond with animated water, reeds and lily pads.
- Pollen in the air, chimney smoke, fireflies, and windows and lanterns that glow at night.
- Procedural ambient sound: wind, birdsong by day and crickets at night.
- A farm loop: wheat → feed (windmill) → eggs (hens) → bread, cookies and cake (bakery) → market orders, plus levels and upgrades.
- A top-down map view with live production status for every building.

## Develop
```bash
npm install
npm run build     # writes dist/index.html, one self-contained file
```
During development you can open `index.html` through any static server that supports ES modules, or just run `npm run build` and open `dist/index.html`.

The game deploys automatically to GitHub Pages on every push to `main` (see `.github/workflows/deploy.yml`). This needs to be switched on once: **Settings → Pages → Source → GitHub Actions**.

## Code map
| File | What it does |
|---|---|
| `src/main.js` | Renderer, post-processing, camera, controls, map mode, labels, main loop |
| `src/world.js` | Terrain, sky and lighting, grass, trees, rocks, flowers, water, particles, wind shader |
| `src/buildings.js` | Procedural buildings, props, chickens, wheat plots, smoke |
| `src/layout.js` | Village layout, paths and the terrain height function |
| `src/game.js` | Economy, production, orders, tutorial, saving, management panels |
| `src/audio.js` | Procedural ambience and UI sounds |
| `src/textures.js` | Canvas-generated textures (plaster, wood, roof tiles, stone, soil) |
