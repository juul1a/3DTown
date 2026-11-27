using System.IO;
using UnityEditor;
using UnityEngine;

namespace Meadowvale.EditorTools
{
    // Makes the textures the world needs. Real photo-scanned textures (downloaded from Poly Haven by CI
    // into Assets/Meadowvale/ThirdParty/PolyHaven) are used when present; otherwise procedural stand-ins.
    public static class TextureFactory
    {
        public const string PolyHaven = "Assets/Meadowvale/ThirdParty/PolyHaven";

        public static Texture2D Save(Texture2D tex, string path, bool alpha = false, bool normal = false, bool linear = false)
        {
            File.WriteAllBytes(path, tex.EncodeToPNG());
            AssetDatabase.ImportAsset(path);
            var imp = (TextureImporter)AssetImporter.GetAtPath(path);
            imp.textureType = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
            imp.alphaIsTransparency = alpha;
            imp.sRGBTexture = !linear && !normal;
            imp.wrapMode = alpha ? TextureWrapMode.Clamp : TextureWrapMode.Repeat;
            imp.mipmapEnabled = true;
            imp.anisoLevel = 4;
            imp.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }

        // Finds a downloaded Poly Haven map: kind is "diff", "nor_gl", "rough", "arm" or "hdr".
        public static Texture2D Find(string id, string kind, bool normal = false)
        {
            string dir = $"{PolyHaven}/{id}";
            if (!Directory.Exists(dir)) return null;
            foreach (var f in Directory.GetFiles(dir))
            {
                string n = Path.GetFileName(f).ToLowerInvariant();
                if (n.EndsWith(".meta") || !n.Contains(kind)) continue;
                var imp = AssetImporter.GetAtPath(f.Replace('\\', '/')) as TextureImporter;
                if (imp != null)
                {
                    bool changed = false;
                    if (normal && imp.textureType != TextureImporterType.NormalMap) { imp.textureType = TextureImporterType.NormalMap; changed = true; }
                    if (kind == "rough" || kind == "arm") { if (imp.sRGBTexture) { imp.sRGBTexture = false; changed = true; } }
                    if (imp.maxTextureSize > 2048) { imp.maxTextureSize = 2048; changed = true; }
                    if (changed) imp.SaveAndReimport();
                }
                var t = AssetDatabase.LoadAssetAtPath<Texture2D>(f.Replace('\\', '/'));
                if (t) return t;
            }
            return null;
        }

        static float N(float x, float y) => Noise.Fbm(x, y, 4) * 0.5f + 0.5f;

        // Seamless-ish procedural ground texture used only when no photo texture was downloaded.
        public static Texture2D Ground(string path, Color a, Color b, float scale, float speck)
        {
            const int s = 512;
            var t = new Texture2D(s, s, TextureFormat.RGBA32, true);
            for (int y = 0; y < s; y++)
                for (int x = 0; x < s; x++)
                {
                    float u = x / (float)s, v = y / (float)s;
                    // tileable by blending four offsets
                    float n = Mathf.Lerp(Mathf.Lerp(N(u * scale, v * scale), N((u - 1) * scale, v * scale), u),
                                         Mathf.Lerp(N(u * scale, (v - 1) * scale), N((u - 1) * scale, (v - 1) * scale), u), v);
                    var c = Color.Lerp(a, b, n);
                    float sp = Noise.Simplex(x * 0.9f, y * 0.9f);
                    c *= 1 + sp * speck;
                    c.a = 1;
                    t.SetPixel(x, y, c);
                }
            t.Apply();
            return Save(t, path);
        }

        // Clumps of thin grass blades with alpha, for terrain detail billboards.
        public static Texture2D GrassBlades(string path, int seed, Color baseC, Color tipC, int blades)
        {
            const int w = 256, h = 256;
            var t = new Texture2D(w, h, TextureFormat.RGBA32, true);
            var clear = new Color[w * h];
            for (int i = 0; i < clear.Length; i++) clear[i] = new Color(tipC.r, tipC.g, tipC.b, 0);
            t.SetPixels(clear);
            var rnd = new System.Random(seed);
            for (int b = 0; b < blades; b++)
            {
                float x0 = (float)(rnd.NextDouble() * 0.8 + 0.1) * w;
                float height = (float)(0.55 + rnd.NextDouble() * 0.45) * h;
                float lean = (float)(rnd.NextDouble() - 0.5) * 70f;
                float width = (float)(1.4 + rnd.NextDouble() * 2.2);
                for (int y = 0; y < height; y++)
                {
                    float k = y / height;
                    float cx = x0 + lean * k * k;
                    float hw = width * (1 - k * 0.92f);
                    var col = Color.Lerp(baseC, tipC, Mathf.Pow(k, 0.8f)) * (0.85f + 0.3f * (float)rnd.NextDouble() * 0.2f);
                    for (int x = Mathf.FloorToInt(cx - hw - 1); x <= Mathf.CeilToInt(cx + hw + 1); x++)
                    {
                        if (x < 0 || x >= w) continue;
                        float cov = Mathf.Clamp01(hw + 0.5f - Mathf.Abs(x - cx));
                        if (cov <= 0) continue;
                        var prev = t.GetPixel(x, y);
                        col.a = Mathf.Max(prev.a, cov);
                        t.SetPixel(x, y, col);
                    }
                }
            }
            t.Apply();
            return Save(t, path, alpha: true);
        }

        // Wildflowers on stems (like the yellow and purple meadow flowers in the reference shots).
        public static Texture2D Flowers(string path, int seed, Color petal, Color centre)
        {
            const int w = 256, h = 256;
            var t = new Texture2D(w, h, TextureFormat.RGBA32, true);
            var clear = new Color[w * h];
            for (int i = 0; i < clear.Length; i++) clear[i] = new Color(petal.r, petal.g, petal.b, 0);
            t.SetPixels(clear);
            var rnd = new System.Random(seed);
            var stem = new Color(0.25f, 0.42f, 0.16f);
            for (int f = 0; f < 7; f++)
            {
                float x0 = (float)(0.15 + rnd.NextDouble() * 0.7) * w;
                float top = (float)(0.5 + rnd.NextDouble() * 0.42) * h;
                float lean = (float)(rnd.NextDouble() - 0.5) * 30;
                for (int y = 0; y < top; y++)
                {
                    float cx = x0 + lean * (y / top);
                    for (int x = Mathf.FloorToInt(cx - 1); x <= Mathf.CeilToInt(cx + 1); x++)
                        if (x >= 0 && x < w) { var c = stem * (0.7f + 0.5f * y / top); c.a = 1; t.SetPixel(x, y, c); }
                }
                float hx = x0 + lean, hy = top, r = (float)(7 + rnd.NextDouble() * 6);
                int petals = 7 + rnd.Next(5);
                for (int y = Mathf.FloorToInt(hy - r - 2); y <= hy + r + 2; y++)
                    for (int x = Mathf.FloorToInt(hx - r - 2); x <= hx + r + 2; x++)
                    {
                        if (x < 0 || x >= w || y < 0 || y >= h) continue;
                        float dx = x - hx, dy = y - hy, d = Mathf.Sqrt(dx * dx + dy * dy);
                        float ang = Mathf.Atan2(dy, dx);
                        float pr = r * (0.7f + 0.3f * Mathf.Abs(Mathf.Cos(ang * petals * 0.5f)));
                        if (d < r * 0.3f) { var c = centre; c.a = 1; t.SetPixel(x, y, c); }
                        else if (d < pr) { var c = Color.Lerp(petal, petal * 0.75f, d / pr); c.a = 1; t.SetPixel(x, y, c); }
                    }
            }
            t.Apply();
            return Save(t, path, alpha: true);
        }
    }
}
