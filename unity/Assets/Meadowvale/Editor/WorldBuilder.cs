using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Meadowvale.EditorTools
{
    // Builds the whole Meadowvale scene from code: render pipeline, terrain, vegetation,
    // water, sky and light, post-processing, placeholder village and the player.
    public static class WorldBuilder
    {
        public const string Gen = "Assets/Meadowvale/Generated";
        public const string ScenePath = Gen + "/Meadowvale.unity";
        const float TerrainSize = 760, TerrainHeight = 300, TerrainBase = -10;

        [MenuItem("Meadowvale/Rebuild World")]
        public static void BuildAll()
        {
            if (Directory.Exists(Gen)) AssetDatabase.DeleteAsset(Gen);
            Directory.CreateDirectory(Gen);
            AssetDatabase.Refresh();

            var urp = SetupPipeline();
            PlayerSettings.colorSpace = ColorSpace.Linear;

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var sun = BuildSkyAndLight();
            BuildTerrain();
            BuildWater();
            BuildVillage();
            var (player, cam) = BuildPlayer();
            BuildPostProcessing();
            var director = new GameObject("ShotDirector").AddComponent<ShotDirector>();
            director.player = player.transform; director.cam = cam;

            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            Debug.Log("[Meadowvale] World built with pipeline " + urp.name);
        }

        // ------------------------------------------------------------------ pipeline
        static void Set(SerializedObject so, string prop, object v)
        {
            var p = so.FindProperty(prop);
            if (p == null) { Debug.LogWarning("[Meadowvale] URP property not found: " + prop); return; }
            switch (v)
            {
                case int i: p.intValue = i; break;
                case float f: p.floatValue = f; break;
                case bool b: p.boolValue = b; break;
            }
        }

        static UniversalRenderPipelineAsset SetupPipeline()
        {
            var rd = ScriptableObject.CreateInstance<UniversalRendererData>();
            rd.postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>("Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
            AssetDatabase.CreateAsset(rd, Gen + "/URP_Renderer.asset");
            var urp = UniversalRenderPipelineAsset.Create(rd);
            AssetDatabase.CreateAsset(urp, Gen + "/URP_Pipeline.asset");
            var so = new SerializedObject(urp);
            Set(so, "m_SupportsHDR", true);
            Set(so, "m_MSAA", 2);
            Set(so, "m_MainLightShadowmapResolution", 2048);
            Set(so, "m_ShadowDistance", 110f);
            Set(so, "m_ShadowCascadeCount", 3);
            Set(so, "m_SoftShadowsSupported", true);
            Set(so, "m_SupportsTerrainHoles", false);
            Set(so, "m_RequireDepthTexture", true);
            so.ApplyModifiedPropertiesWithoutUndo();
            GraphicsSettings.defaultRenderPipeline = urp;
            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.renderPipeline = urp;
            }
            QualitySettings.SetQualityLevel(QualitySettings.names.Length - 1, true);
            EditorUtility.SetDirty(urp);
            return urp;
        }

        static Material Mat(string name, Color c, float smooth = 0.25f, Texture2D tex = null, Texture2D normal = null, float tile = 1)
        {
            var m = new Material(Shader.Find("Universal Render Pipeline/Lit")) { name = name };
            m.SetColor("_BaseColor", c);
            m.SetFloat("_Smoothness", smooth);
            if (tex) { m.SetTexture("_BaseMap", tex); m.SetTextureScale("_BaseMap", Vector2.one * tile); }
            if (normal) { m.SetTexture("_BumpMap", normal); m.EnableKeyword("_NORMALMAP"); }
            m.enableInstancing = true;
            AssetDatabase.CreateAsset(m, $"{Gen}/{name}.mat");
            return m;
        }

        // ------------------------------------------------------------------ sky + sun
        static Light BuildSkyAndLight()
        {
            var sunGo = new GameObject("Sun");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1f, 0.89f, 0.76f);
            sun.intensity = 2.4f;
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.9f;
            sunGo.transform.rotation = Quaternion.Euler(24, -48, 0);

            Material sky;
            var hdri = TextureFactory.Find("sky", "hdr");
            if (hdri)
            {
                sky = new Material(Shader.Find("Skybox/Panoramic"));
                sky.SetTexture("_MainTex", hdri);
                sky.SetFloat("_Exposure", 1.0f);
                sky.SetFloat("_Rotation", 0);
            }
            else
            {
                sky = new Material(Shader.Find("Skybox/Procedural"));
                sky.SetFloat("_SunSize", 0.035f);
                sky.SetFloat("_SunSizeConvergence", 6);
                sky.SetFloat("_AtmosphereThickness", 0.9f);
                sky.SetColor("_SkyTint", new Color(0.55f, 0.66f, 0.82f));
                sky.SetColor("_GroundColor", new Color(0.45f, 0.47f, 0.48f));
                sky.SetFloat("_Exposure", 1.25f);
            }
            AssetDatabase.CreateAsset(sky, Gen + "/Sky.mat");
            RenderSettings.skybox = sky;
            RenderSettings.sun = sun;
            RenderSettings.ambientMode = AmbientMode.Skybox;
            RenderSettings.ambientIntensity = 1.0f;
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Skybox;
            RenderSettings.reflectionIntensity = 1f;
            // aerial perspective: distant mountains fade into soft blue-white haze
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Exponential;
            RenderSettings.fogColor = new Color(0.74f, 0.8f, 0.86f);
            RenderSettings.fogDensity = 0.0028f;
            new GameObject("Wind").AddComponent<WindZone>().windMain = 0.6f;
            return sun;
        }

        // ------------------------------------------------------------------ terrain
        static TerrainLayer Layer(string name, string phId, Color a, Color b, float tile, float procScale, float speck)
        {
            var layer = new TerrainLayer();
            var diff = TextureFactory.Find(phId, "diff");
            var nor = TextureFactory.Find(phId, "nor_gl", normal: true);
            layer.diffuseTexture = diff ? diff : TextureFactory.Ground($"{Gen}/{name}_proc.png", a, b, procScale, speck);
            if (nor) layer.normalMapTexture = nor;
            layer.tileSize = new Vector2(tile, tile);
            layer.smoothness = 0.05f;
            AssetDatabase.CreateAsset(layer, $"{Gen}/{name}.terrainlayer");
            return layer;
        }

        static void BuildTerrain()
        {
            const int res = 513;
            var td = new TerrainData { heightmapResolution = res };
            td.size = new Vector3(TerrainSize, TerrainHeight, TerrainSize);
            float half = TerrainSize / 2;
            var h = new float[res, res];
            for (int z = 0; z < res; z++)
                for (int x = 0; x < res; x++)
                {
                    float wx = -half + x / (float)(res - 1) * TerrainSize, wz = -half + z / (float)(res - 1) * TerrainSize;
                    h[z, x] = Mathf.Clamp01((Layout.HeightAt(wx, wz) - TerrainBase) / TerrainHeight);
                }
            td.SetHeights(0, 0, h);

            var layers = new[]
            {
                Layer("Grass", "grass", new Color(0.26f, 0.4f, 0.13f), new Color(0.38f, 0.5f, 0.18f), 4, 6, 0.25f),
                Layer("DryGrass", "dry", new Color(0.45f, 0.45f, 0.22f), new Color(0.55f, 0.5f, 0.3f), 5, 6, 0.3f),
                Layer("Dirt", "dirt", new Color(0.36f, 0.28f, 0.2f), new Color(0.48f, 0.38f, 0.27f), 3, 10, 0.35f),
                Layer("Rock", "rock", new Color(0.42f, 0.41f, 0.4f), new Color(0.62f, 0.6f, 0.57f), 14, 5, 0.3f),
                Layer("Snow", "snow", new Color(0.86f, 0.88f, 0.92f), new Color(0.97f, 0.98f, 1f), 10, 4, 0.05f),
                Layer("Gravel", "gravel", new Color(0.55f, 0.5f, 0.42f), new Color(0.7f, 0.65f, 0.55f), 3, 12, 0.4f),
            };
            td.terrainLayers = layers;
            int ar = 512;
            td.alphamapResolution = ar;
            var am = new float[ar, ar, layers.Length];
            for (int z = 0; z < ar; z++)
                for (int x = 0; x < ar; x++)
                {
                    float nx = x / (float)(ar - 1), nz = z / (float)(ar - 1);
                    float wx = -half + nx * TerrainSize, wz = -half + nz * TerrainSize;
                    float hh = Layout.HeightAt(wx, wz);
                    float steep = td.GetSteepness(nx, nz);
                    float n = Noise.Fbm(wx * 0.05f, wz * 0.05f, 3);
                    float n2 = Noise.Fbm(wx * 0.012f + 9, wz * 0.012f, 3);
                    float grass = 1, dry = Mathf.Clamp01(n2 * 1.6f + 0.1f) * 0.8f;
                    float pd = Layout.PathDist(wx, wz) + Noise.Simplex(wx * 0.6f, wz * 0.6f) * 0.35f;
                    float dirt = 1 - Mathf.SmoothStep(0, 1, Mathf.InverseLerp(0.9f, 2.0f, pd));
                    float plaza = 1 - Mathf.SmoothStep(0, 1, Mathf.InverseLerp(6.5f, 8.5f, Mathf.Sqrt(wx * wx + wz * wz) + n * 1.5f));
                    var f = Layout.Field;
                    if (wx > f.xMin - 0.8f && wx < f.xMax + 0.8f && wz > f.yMin - 0.8f && wz < f.yMax + 0.8f) dirt = 1;
                    float rock = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(28, 42, steep)) + Mathf.SmoothStep(0, 1, Mathf.InverseLerp(40, 90, hh)) * 0.7f;
                    float snow = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(120, 150, hh + n * 18)) * (1 - Mathf.SmoothStep(0, 1, Mathf.InverseLerp(40, 55, steep)));
                    float gravel = Mathf.Max(plaza, (1 - Mathf.SmoothStep(0, 1, Mathf.InverseLerp(-1f, 1.6f, Layout.PondDist(wx, wz)))) * 0.9f);
                    float[] w = { grass * (1 - dry), grass * dry, dirt * 1.5f, rock * 2, snow * 3, gravel * 2 };
                    // higher layers override lower ones
                    float keep = 1;
                    float[] outW = new float[w.Length];
                    for (int i = w.Length - 1; i >= 2; i--) { float v = Mathf.Clamp01(w[i]) * keep; outW[i] = v; keep -= v; if (keep <= 0) { keep = 0; break; } }
                    float gsum = w[0] + w[1] + 1e-4f;
                    outW[0] = keep * w[0] / gsum; outW[1] = keep * w[1] / gsum;
                    for (int i = 0; i < w.Length; i++) am[z, x, i] = outW[i];
                }
            td.SetAlphamaps(0, 0, am);

            // grass + wildflowers as detail billboards
            var grassTex = TextureFactory.GrassBlades(Gen + "/grass_a.png", 1, new Color(0.2f, 0.32f, 0.1f), new Color(0.55f, 0.66f, 0.3f), 70);
            var grassTex2 = TextureFactory.GrassBlades(Gen + "/grass_b.png", 2, new Color(0.26f, 0.33f, 0.12f), new Color(0.7f, 0.66f, 0.36f), 45);
            var yellow = TextureFactory.Flowers(Gen + "/flowers_yellow.png", 3, new Color(0.98f, 0.8f, 0.15f), new Color(0.85f, 0.55f, 0.1f));
            var purple = TextureFactory.Flowers(Gen + "/flowers_purple.png", 4, new Color(0.72f, 0.6f, 0.95f), new Color(0.98f, 0.85f, 0.3f));
            var red = TextureFactory.Flowers(Gen + "/flowers_red.png", 5, new Color(0.85f, 0.2f, 0.15f), new Color(0.3f, 0.15f, 0.05f));
            DetailPrototype Dp(Texture2D t, float minH, float maxH, Color healthy, Color dryC) => new DetailPrototype
            {
                prototypeTexture = t, renderMode = DetailRenderMode.GrassBillboard, usePrototypeMesh = false,
                minWidth = minH * 0.9f, maxWidth = maxH * 1.1f, minHeight = minH, maxHeight = maxH,
                healthyColor = healthy, dryColor = dryC, noiseSpread = 0.3f,
            };
            td.detailPrototypes = new[]
            {
                Dp(grassTex, 0.5f, 1.0f, new Color(0.85f, 0.95f, 0.75f), new Color(0.9f, 0.85f, 0.6f)),
                Dp(grassTex2, 0.6f, 1.2f, new Color(0.9f, 0.95f, 0.8f), new Color(0.95f, 0.85f, 0.55f)),
                Dp(yellow, 0.5f, 0.9f, Color.white, Color.white),
                Dp(purple, 0.4f, 0.7f, Color.white, Color.white),
                Dp(red, 0.45f, 0.8f, Color.white, Color.white),
            };
            const int dres = 1024;
            td.SetDetailResolution(dres, 32);
            td.wavingGrassStrength = 0.35f; td.wavingGrassSpeed = 0.4f; td.wavingGrassAmount = 0.35f;
            td.wavingGrassTint = new Color(0.85f, 0.85f, 0.75f);
            var layersD = new int[5][,];
            for (int i = 0; i < 5; i++) layersD[i] = new int[dres, dres];
            for (int z = 0; z < dres; z++)
                for (int x = 0; x < dres; x++)
                {
                    float wx = -half + (x + 0.5f) / dres * TerrainSize, wz = -half + (z + 0.5f) / dres * TerrainSize;
                    float d = Mathf.Sqrt(wx * wx + wz * wz);
                    if (d > 200 || Layout.Blocked(wx, wz, -0.8f)) continue;
                    float hh = Layout.HeightAt(wx, wz);
                    if (hh < Layout.WaterLevel + 0.1f || hh > 60) continue;
                    float meadow = Noise.Fbm(wx * 0.04f + 4, wz * 0.04f, 2);
                    float near = 1 - Mathf.InverseLerp(40, 200, d) * 0.7f;
                    layersD[0][z, x] = Mathf.RoundToInt((4 + meadow * 2.5f) * near);
                    layersD[1][z, x] = Mathf.RoundToInt((1.5f + meadow * 2) * near);
                    float fl = Noise.Fbm(wx * 0.035f + 2, wz * 0.035f - 5, 2);
                    if (fl > 0.12f) layersD[2][z, x] = Mathf.RoundToInt((fl - 0.1f) * 8 * near);
                    float fl2 = Noise.Fbm(wx * 0.03f - 8, wz * 0.03f + 3, 2);
                    if (fl2 > 0.15f) layersD[3][z, x] = Mathf.RoundToInt((fl2 - 0.12f) * 7 * near);
                    float fl3 = Noise.Fbm(wx * 0.05f + 20, wz * 0.05f, 2);
                    if (fl3 > 0.3f) layersD[4][z, x] = Mathf.RoundToInt((fl3 - 0.28f) * 6 * near);
                }
            for (int i = 0; i < 5; i++) td.SetDetailLayer(0, 0, i, layersD[i]);

            // trees
            td.treePrototypes = new[] { new TreePrototype { prefab = TreePrefab("Pine", true) }, new TreePrototype { prefab = TreePrefab("Broadleaf", false) } };
            var trees = new List<TreeInstance>();
            var rnd = new System.Random(77);
            for (int i = 0; i < 9000 && trees.Count < 2600; i++)
            {
                float a = (float)rnd.NextDouble() * Mathf.PI * 2, r = 40 + Mathf.Pow((float)rnd.NextDouble(), 0.8f) * 290;
                float wx = Mathf.Cos(a) * r, wz = Mathf.Sin(a) * r;
                if (Mathf.Abs(wx) > half - 5 || Mathf.Abs(wz) > half - 5 || Layout.Blocked(wx, wz, 2)) continue;
                float hh = Layout.HeightAt(wx, wz);
                if (hh < Layout.WaterLevel + 0.5f || hh > 115) continue;
                float dens = Mathf.InverseLerp(40, 90, r) * Mathf.Clamp01(Noise.Fbm(wx * 0.015f, wz * 0.015f, 3) * 1.8f + 0.55f);
                if (rnd.NextDouble() > dens) continue;
                bool pine = hh > 15 || rnd.NextDouble() < 0.7;
                float s = 0.8f + (float)rnd.NextDouble() * 0.8f;
                trees.Add(new TreeInstance
                {
                    prototypeIndex = pine ? 0 : 1,
                    position = new Vector3((wx + half) / TerrainSize, (hh - TerrainBase) / TerrainHeight, (wz + half) / TerrainSize),
                    widthScale = s, heightScale = s * (0.9f + (float)rnd.NextDouble() * 0.3f),
                    rotation = (float)rnd.NextDouble() * Mathf.PI * 2,
                    color = Color.Lerp(Color.white, new Color(0.8f, 0.85f, 0.7f), (float)rnd.NextDouble()), lightmapColor = Color.white,
                });
            }
            td.SetTreeInstances(trees.ToArray(), true);

            AssetDatabase.CreateAsset(td, Gen + "/Terrain.asset");
            var go = Terrain.CreateTerrainGameObject(td);
            go.name = "Terrain";
            go.transform.position = new Vector3(-half, TerrainBase, -half);
            var t = go.GetComponent<Terrain>();
            var tm = new Material(Shader.Find("Universal Render Pipeline/Terrain/Lit"));
            AssetDatabase.CreateAsset(tm, Gen + "/TerrainLit.mat");
            t.materialTemplate = tm;
            t.detailObjectDistance = 75;
            t.detailObjectDensity = 1;
            t.treeDistance = 2000;
            t.treeBillboardDistance = 2000;
            t.basemapDistance = 220;
            t.heightmapPixelError = 4;
            t.drawInstanced = true;
            t.shadowCastingMode = ShadowCastingMode.On;
        }

        static GameObject TreePrefab(string name, bool pine)
        {
            var trunkSrc = PrimMesh(PrimitiveType.Cylinder);
            var parts = new List<CombineInstance>();
            var trunk = new CombineInstance { mesh = trunkSrc, transform = Matrix4x4.TRS(new Vector3(0, pine ? 4 : 2.2f, 0), Quaternion.identity, new Vector3(0.35f, pine ? 4 : 2.2f, 0.35f)) };
            var leaves = new List<CombineInstance>();
            var rnd = new System.Random(pine ? 5 : 9);
            if (pine)
            {
                var cone = ConeMesh(14);
                for (int i = 0; i < 6; i++)
                {
                    float y = 2.5f + i * 1.6f, s = 3.4f - i * 0.48f;
                    leaves.Add(new CombineInstance { mesh = cone, transform = Matrix4x4.TRS(new Vector3(0, y, 0), Quaternion.Euler(0, i * 37, 0), new Vector3(s, 2.6f, s)) });
                }
            }
            else
            {
                var sphere = LowSphere(9, 6);
                for (int i = 0; i < 6; i++)
                {
                    var p = new Vector3((float)rnd.NextDouble() * 2.4f - 1.2f, 4.6f + (float)rnd.NextDouble() * 2.4f, (float)rnd.NextDouble() * 2.4f - 1.2f);
                    float s = 2.2f + (float)rnd.NextDouble() * 1.4f;
                    leaves.Add(new CombineInstance { mesh = sphere, transform = Matrix4x4.TRS(p, Quaternion.identity, Vector3.one * s) });
                }
            }
            var leafMesh = new Mesh { indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            leafMesh.CombineMeshes(leaves.ToArray(), true, true);
            var trunkMesh = new Mesh();
            trunkMesh.CombineMeshes(new[] { trunk }, true, true);
            var mesh = new Mesh { name = name, indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mesh.CombineMeshes(new[] { new CombineInstance { mesh = trunkMesh, transform = Matrix4x4.identity }, new CombineInstance { mesh = leafMesh, transform = Matrix4x4.identity } }, false, false);
            mesh.RecalculateBounds();
            AssetDatabase.CreateAsset(mesh, $"{Gen}/{name}_mesh.asset");
            var bark = Mat(name + "_Bark", new Color(0.3f, 0.23f, 0.17f), 0.1f, TextureFactory.Find("bark", "diff"), TextureFactory.Find("bark", "nor_gl", true), 2);
            var leaf = Mat(name + "_Leaves", pine ? new Color(0.16f, 0.27f, 0.15f) : new Color(0.27f, 0.4f, 0.16f), 0.15f);
            var go = new GameObject(name);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterials = new[] { bark, leaf };
            var prefab = PrefabUtility.SaveAsPrefabAsset(go, $"{Gen}/{name}.prefab");
            Object.DestroyImmediate(go);
            return prefab;
        }

        static Mesh PrimMesh(PrimitiveType t)
        {
            var g = GameObject.CreatePrimitive(t);
            var m = g.GetComponent<MeshFilter>().sharedMesh;
            Object.DestroyImmediate(g);
            return m;
        }

        static Mesh LowSphere(int seg, int rings)
        {
            var v = new List<Vector3>(); var tri = new List<int>();
            for (int r = 0; r <= rings; r++)
                for (int i = 0; i <= seg; i++)
                {
                    float th = r / (float)rings * Mathf.PI, ph = i / (float)seg * Mathf.PI * 2;
                    v.Add(new Vector3(Mathf.Sin(th) * Mathf.Cos(ph), Mathf.Cos(th), Mathf.Sin(th) * Mathf.Sin(ph)) * 0.5f);
                }
            for (int r = 0; r < rings; r++)
                for (int i = 0; i < seg; i++)
                {
                    int a = r * (seg + 1) + i, b = a + seg + 1;
                    tri.AddRange(new[] { a, a + 1, b, a + 1, b + 1, b });
                }
            var m = new Mesh(); m.SetVertices(v); m.SetTriangles(tri, 0); m.RecalculateNormals(); return m;
        }

        static Mesh ConeMesh(int seg)
        {
            var v = new List<Vector3> { new Vector3(0, 0.5f, 0) };
            var tri = new List<int>();
            for (int i = 0; i <= seg; i++) { float a = i / (float)seg * Mathf.PI * 2; v.Add(new Vector3(Mathf.Cos(a) * 0.5f, -0.5f, Mathf.Sin(a) * 0.5f)); }
            for (int i = 1; i <= seg; i++) { tri.Add(0); tri.Add(i + 1); tri.Add(i); }
            var m = new Mesh(); m.SetVertices(v); m.SetTriangles(tri, 0); m.RecalculateNormals(); return m;
        }

        // ------------------------------------------------------------------ water
        static void BuildWater()
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Plane);
            go.name = "Pond";
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.transform.position = new Vector3(Layout.Pond.x, Layout.WaterLevel, Layout.Pond.y);
            go.transform.localScale = new Vector3(3.6f, 1, 3.6f);
            var m = Mat("Water", new Color(0.05f, 0.12f, 0.13f), 0.96f, null, TextureFactory.Find("water", "nor_gl", true), 6);
            m.SetFloat("_Metallic", 0.1f);
            go.GetComponent<MeshRenderer>().sharedMaterial = m;
            go.GetComponent<MeshRenderer>().shadowCastingMode = ShadowCastingMode.Off;
            var probe = new GameObject("Reflections").AddComponent<ReflectionProbe>();
            probe.transform.position = new Vector3(Layout.Pond.x, 4, Layout.Pond.y);
            probe.size = new Vector3(600, 200, 600);
            probe.mode = ReflectionProbeMode.Realtime;
            probe.refreshMode = ReflectionProbeRefreshMode.OnAwake;
            probe.resolution = 256;
        }

        // ------------------------------------------------------------------ village (placeholders until the Meshy models arrive)
        static void BuildVillage()
        {
            var plaster = Mat("Plaster", new Color(0.9f, 0.86f, 0.78f), 0.1f, TextureFactory.Find("plaster", "diff"), TextureFactory.Find("plaster", "nor_gl", true), 0.4f);
            var roof = Mat("RoofTiles", new Color(0.62f, 0.3f, 0.2f), 0.2f, TextureFactory.Find("roof", "diff"), TextureFactory.Find("roof", "nor_gl", true), 0.35f);
            var wood = Mat("Timber", new Color(0.32f, 0.22f, 0.15f), 0.15f, TextureFactory.Find("wood", "diff"), TextureFactory.Find("wood", "nor_gl", true), 0.5f);
            var stone = Mat("Stone", new Color(0.62f, 0.6f, 0.56f), 0.1f, TextureFactory.Find("stone", "diff"), TextureFactory.Find("stone", "nor_gl", true), 0.5f);
            var root = new GameObject("Village");
            foreach (var s in Layout.Sites)
            {
                var g = new GameObject(s.id);
                g.transform.SetParent(root.transform);
                float y = Layout.HeightAt(s.x, s.z);
                g.transform.position = new Vector3(s.x, y, s.z);
                g.transform.rotation = Quaternion.Euler(0, Mathf.Atan2(-s.x, -s.z) * Mathf.Rad2Deg, 0);
                if (s.id == "mill")
                {
                    Prim(PrimitiveType.Cylinder, g, new Vector3(0, 4.5f, 0), new Vector3(5, 4.5f, 5), stone);
                    Prim(PrimitiveType.Cylinder, g, new Vector3(0, 9.6f, 0), new Vector3(4.6f, 0.8f, 4.6f), roof);
                    continue;
                }
                float wallH = s.id == "farmhouse" ? 5.2f : s.id == "coop" ? 2.2f : 3.6f;
                Prim(PrimitiveType.Cube, g, new Vector3(0, -0.2f, 0), new Vector3(s.w + 0.4f, 1.2f, s.d + 0.4f), stone);
                Prim(PrimitiveType.Cube, g, new Vector3(0, wallH / 2, 0), new Vector3(s.w, wallH, s.d), s.id == "coop" ? wood : plaster);
                float rh = s.d * 0.42f, run = s.d / 2 + 0.5f, ang = Mathf.Atan2(rh, s.d / 2) * Mathf.Rad2Deg, len = run / Mathf.Cos(Mathf.Atan2(rh, s.d / 2));
                for (int k = -1; k <= 1; k += 2)
                {
                    var p = Prim(PrimitiveType.Cube, g, new Vector3(0, wallH + rh / 2 + 0.1f, k * run / 2), new Vector3(s.w + 1.0f, 0.22f, len), roof);
                    p.transform.localRotation = Quaternion.Euler(k * ang, 0, 0);
                }
                Prim(PrimitiveType.Cube, g, new Vector3(0, 1.1f, s.d / 2 + 0.05f), new Vector3(1.2f, 2.2f, 0.12f), wood);
                foreach (float sx in new[] { -1f, 1f })
                    Prim(PrimitiveType.Cube, g, new Vector3(sx * s.w / 2, wallH / 2, s.d / 2 + 0.02f), new Vector3(0.22f, wallH, 0.22f), wood);
            }
        }

        static GameObject Prim(PrimitiveType t, GameObject parent, Vector3 pos, Vector3 scale, Material m)
        {
            var g = GameObject.CreatePrimitive(t);
            g.transform.SetParent(parent.transform, false);
            g.transform.localPosition = pos;
            g.transform.localScale = scale;
            g.GetComponent<MeshRenderer>().sharedMaterial = m;
            return g;
        }

        // ------------------------------------------------------------------ player + camera
        static (GameObject, Camera) BuildPlayer()
        {
            var p = new GameObject("Player");
            p.transform.position = new Vector3(0, Layout.HeightAt(0, 20) + 1.2f, 20);
            p.transform.rotation = Quaternion.Euler(0, 180, 0);
            var cc = p.AddComponent<CharacterController>();
            cc.height = 1.8f; cc.radius = 0.35f; cc.center = new Vector3(0, 0.9f, 0); cc.slopeLimit = 50; cc.stepOffset = 0.4f;
            var pivot = new GameObject("CameraPivot");
            pivot.transform.SetParent(p.transform, false);
            pivot.transform.localPosition = new Vector3(0, 1.65f, 0);
            var cam = pivot.AddComponent<Camera>();
            cam.tag = "MainCamera";
            cam.nearClipPlane = 0.08f; cam.farClipPlane = 3000; cam.fieldOfView = 62;
            pivot.AddComponent<AudioListener>();
            var data = cam.GetUniversalAdditionalCameraData();
            data.renderPostProcessing = true;
            data.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;
            data.antialiasingQuality = AntialiasingQuality.High;
            var fp = p.AddComponent<FirstPersonController>();
            fp.cameraPivot = pivot.transform;
            return (p, cam);
        }

        // ------------------------------------------------------------------ post-processing (the "film look")
        static void BuildPostProcessing()
        {
            var profile = ScriptableObject.CreateInstance<VolumeProfile>();
            AssetDatabase.CreateAsset(profile, Gen + "/PostFX.asset");
            T Add<T>() where T : VolumeComponent { var c = profile.Add<T>(true); c.name = typeof(T).Name; AssetDatabase.AddObjectToAsset(c, profile); return c; }
            Add<Tonemapping>().mode.Override(TonemappingMode.ACES);
            var bloom = Add<Bloom>(); bloom.intensity.Override(0.55f); bloom.threshold.Override(1.05f); bloom.scatter.Override(0.72f);
            var ca = Add<ColorAdjustments>(); ca.postExposure.Override(0.35f); ca.contrast.Override(14f); ca.saturation.Override(6f);
            var wb = Add<WhiteBalance>(); wb.temperature.Override(6f);
            var smh = Add<ShadowsMidtonesHighlights>();
            smh.shadows.Override(new Vector4(0.95f, 0.98f, 1.06f, 0f)); smh.highlights.Override(new Vector4(1.04f, 1.0f, 0.94f, 0f));
            var vig = Add<Vignette>(); vig.intensity.Override(0.2f); vig.smoothness.Override(0.5f);
            var dof = Add<DepthOfField>(); dof.mode.Override(DepthOfFieldMode.Gaussian); dof.gaussianStart.Override(90f); dof.gaussianEnd.Override(400f); dof.gaussianMaxRadius.Override(1.2f);
            EditorUtility.SetDirty(profile);
            var v = new GameObject("PostProcessing").AddComponent<Volume>();
            v.isGlobal = true;
            v.sharedProfile = profile;
        }
    }
}
