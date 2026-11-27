// Downloads CC0 photo-scanned textures and a sky HDRI from Poly Haven (polyhaven.com) for the Unity build.
// Each "role" lists preferred asset ids; if none exist, the closest keyword match is used.
// Files land in unity/Assets/Meadowvale/ThirdParty/PolyHaven/<role>/ and a summary in ci/polyhaven.json.
import { mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs';

const OUT = 'unity/Assets/Meadowvale/ThirdParty/PolyHaven';
const UA = { 'User-Agent': 'Meadowvale-CI (github.com/juul1a/3DTown)' };
const ROLES = {
  grass:   { type: 'textures', res: '2k', ids: ['aerial_grass_rock', 'leafy_grass', 'forrest_ground_01'], words: ['grass'] },
  dry:     { type: 'textures', res: '2k', ids: ['dry_ground_rocks', 'forest_leaves_02', 'brown_mud_leaves_01'], words: ['dry', 'leaves'] },
  dirt:    { type: 'textures', res: '2k', ids: ['brown_mud_leaves_01', 'forrest_ground_01', 'dirt'], words: ['mud', 'dirt', 'ground'] },
  rock:    { type: 'textures', res: '2k', ids: ['aerial_rocks_02', 'rocky_terrain_02', 'rock_face'], words: ['rock', 'cliff'] },
  snow:    { type: 'textures', res: '2k', ids: ['snow_02', 'snow_field_aerial', 'snow_03'], words: ['snow'] },
  gravel:  { type: 'textures', res: '2k', ids: ['gravel_floor', 'coast_sand_rocks_02', 'aerial_beach_01'], words: ['gravel', 'pebble', 'sand'] },
  bark:    { type: 'textures', res: '1k', ids: ['pine_bark', 'bark_willow_02', 'bark_brown_02'], words: ['bark'] },
  plaster: { type: 'textures', res: '1k', ids: ['white_plaster_02', 'beige_wall_001', 'plastered_wall'], words: ['plaster'] },
  roof:    { type: 'textures', res: '1k', ids: ['roof_tiles_14', 'clay_roof_tiles', 'roof_09'], words: ['roof'] },
  wood:    { type: 'textures', res: '1k', ids: ['weathered_planks', 'wood_planks_dirt', 'old_planks_02'], words: ['plank'] },
  stone:   { type: 'textures', res: '1k', ids: ['castle_wall_slates', 'stone_wall', 'rock_wall_08'], words: ['stone_wall', 'wall'] },
  sky:     { type: 'hdris',    res: '2k', ids: ['kloofendal_48d_partly_cloudy_puresky', 'kloofendal_43d_clear_puresky', 'belfast_sunset_puresky'], words: ['puresky'] },
};
const MAPS = { Diffuse: 'diff', nor_gl: 'nor_gl', Rough: 'rough' };

const get = async (u) => { const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; };
const summary = {};
const lists = {};
for (const [role, cfg] of Object.entries(ROLES)) {
  try {
    const dir = `${OUT}/${role}`;
    if (existsSync(dir) && readdirSync(dir).some((f) => !f.endsWith('.meta'))) { summary[role] = 'cached'; continue; }
    lists[cfg.type] ||= await (await get(`https://api.polyhaven.com/assets?t=${cfg.type}`)).json();
    const all = lists[cfg.type];
    let id = cfg.ids.find((i) => all[i]);
    if (!id) id = Object.keys(all).find((k) => cfg.words.some((w) => k.includes(w)));
    if (!id) { summary[role] = 'not found'; continue; }
    const files = await (await get(`https://api.polyhaven.com/files/${id}`)).json();
    mkdirSync(dir, { recursive: true });
    const got = [];
    if (cfg.type === 'hdris') {
      const f = files.hdri?.[cfg.res]?.hdr;
      if (f) { writeFileSync(`${dir}/${id}_hdr.hdr`, Buffer.from(await (await get(f.url)).arrayBuffer())); got.push('hdr'); }
    } else {
      for (const [key, tag] of Object.entries(MAPS)) {
        const f = files[key]?.[cfg.res]?.jpg || files[key]?.[cfg.res]?.png;
        if (!f) continue;
        const ext = f.url.split('.').pop();
        writeFileSync(`${dir}/${id}_${tag}.${ext}`, Buffer.from(await (await get(f.url)).arrayBuffer()));
        got.push(tag);
      }
    }
    summary[role] = { id, maps: got };
    console.log(`✓ ${role}: ${id} (${got.join(', ')})`);
  } catch (e) {
    summary[role] = 'error: ' + e.message;
    console.log(`✗ ${role}: ${e.message}`);
  }
}
mkdirSync('ci', { recursive: true });
const cat = {};
for (const [t, l] of Object.entries(lists)) cat[t] = Object.keys(l);
writeFileSync('ci/polyhaven.json', JSON.stringify({ summary, catalog: cat }, null, 1));
