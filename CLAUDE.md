# Notes for Claude

**Direction change (Nov 2026):** the game is becoming a realistic mobile *app* in **Unity 6 (URP)**, aiming at the look of Horizon, The Witcher 3 and Kingdom Come. The Unity project lives in `unity/`; the Three.js version at the repo root is now the gameplay prototype.

## Unity
- Claude can't run Unity locally. `.github/workflows/unity.yml` builds in GameCI Docker images (`unityci/editor`, version in `unity/ProjectSettings/ProjectVersion.txt` and the workflow env) using the `UNITY_LICENSE` secret, then pushes logs, a build summary and in-game screenshots to the **`ci-reports` branch** (`Android/`, `Linux/`). Read them with `git fetch origin ci-reports && git show origin/ci-reports:Linux/highlights.txt` etc.
- The scene is generated from code: `unity/Assets/Meadowvale/Editor/WorldBuilder.cs` (pipeline, terrain, vegetation, sky, post FX, placeholder village, player). Entry points are in `CIBuild.cs`. Runtime scripts are in `Assets/Meadowvale/Scripts`.
- Photo textures/HDRI come from Poly Haven (CC0) via `scripts/polyhaven.mjs`, fetched in CI (not committed). The roles map to folders read by `TextureFactory.Find`.
- The Android APK is published as a GitHub Release (`/releases/latest`). The Linux build exists only for screenshots (`-shots <dir>` handled by `ShotDirector`).

## Web prototype

Meadowvale is a first-person, Township-style farming game in Three.js (r187), aimed at phone browsers. The owner gives ideas by prompt; Claude builds, tests and pushes.

- Build with `npm run build`, which bundles everything with esbuild into one file, `dist/index.html`. Fonts load from Google Fonts; nothing else is fetched, so the file can also be published as a claude.ai artifact.
- Test by rendering headlessly with Playwright + Chrome (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`) and looking at screenshots. `window.__game` exposes `start()`, `player`, `setTime(t)`, `toggleMap()` and `openPanel(id)` for scripted shots.
- Visual direction: stylized, painterly and cozy (golden hour, Ghibli-like), not low-poly-flat and not photoreal. Atmosphere beats polygon count.
- Mobile performance matters: grass and trees are instanced, wind is computed in the vertex shader, and quality tiers (low/medium/high) live in `main.js`.
- Save data is in `localStorage` (`meadowvale-save-v1`); bump the key if the state shape changes incompatibly.
- AI models: list them in `assets/models.json` and push. `.github/workflows/meshy.yml` runs `scripts/meshy.mjs` on GitHub (the cloud workspace can't reach Meshy's API), which saves optimized GLBs plus thumbnails to `public/models/` and updates `manifest.json`. `src/models.js` swaps them in for the procedural buildings at runtime (`keep` lists child names to leave visible, such as the windmill `sails`). Fix a model's facing with `rotY` in the manifest.
- Planned next: more buildings (dairy, sugar mill, train station), villagers.
