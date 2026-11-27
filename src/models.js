// Swaps the hand-built buildings for detailed AI-generated models (from Meshy), when they exist.
// public/models/manifest.json is written by scripts/meshy.mjs. Missing models simply keep the procedural version.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function loadModels(village) {
  let man;
  try {
    const r = await fetch('models/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return [];
    man = await r.json();
  } catch (e) { return []; }
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const loaded = [];
  await Promise.all(Object.entries(man.models || {}).map(async ([id, m]) => {
    const it = village.interact.find((i) => i.id === id);
    if (!it) return;
    try {
      const gltf = await loader.loadAsync('models/' + m.file);
      const model = gltf.scene;
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mt of mats) if (mt) { mt.envMapIntensity = 1; if (mt.map) mt.map.anisotropy = 4; }
      });
      // fit to the building's footprint and sit it on the ground
      model.rotation.y = m.rotY || 0;
      model.updateMatrixWorld(true);
      let box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.scale.setScalar((m.footprint || 8) / Math.max(size.x, size.z, 1e-3));
      model.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(model);
      const c = box.getCenter(new THREE.Vector3());
      model.position.set(-c.x, -box.min.y - 0.05, -c.z);
      const keep = new Set(m.keep || []);
      for (const ch of it.obj.children) if (!keep.has(ch.name)) ch.visible = false;
      it.obj.add(model);
      it.y = Math.max(it.y, (box.max.y - box.min.y) + 1.2);
      loaded.push(id);
    } catch (e) {
      console.warn('Could not load model', id, e);
    }
  }));
  return loaded;
}
