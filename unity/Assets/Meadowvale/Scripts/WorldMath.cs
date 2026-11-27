using UnityEngine;

namespace Meadowvale
{
    // Deterministic 2D simplex noise and the village layout/height function (ported from the web prototype).
    public static class Noise
    {
        static readonly int[] Perm = BuildPerm(1337);
        static readonly int[,] Grad = { { 1, 1 }, { -1, 1 }, { 1, -1 }, { -1, -1 }, { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } };
        const float F2 = 0.36602540378f, G2 = 0.2113248654f;

        static int[] BuildPerm(int seed)
        {
            var p = new int[256];
            for (int i = 0; i < 256; i++) p[i] = i;
            uint s = (uint)seed;
            for (int i = 255; i > 0; i--)
            {
                s = s * 1664525u + 1013904223u;
                int j = (int)(s % (uint)(i + 1));
                (p[i], p[j]) = (p[j], p[i]);
            }
            var perm = new int[512];
            for (int i = 0; i < 512; i++) perm[i] = p[i & 255];
            return perm;
        }

        public static float Simplex(float xin, float yin)
        {
            float s = (xin + yin) * F2;
            int i = Mathf.FloorToInt(xin + s), j = Mathf.FloorToInt(yin + s);
            float t = (i + j) * G2;
            float x0 = xin - (i - t), y0 = yin - (j - t);
            int i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
            float x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
            int ii = i & 255, jj = j & 255;
            float n = 0;
            float t0 = 0.5f - x0 * x0 - y0 * y0;
            if (t0 > 0) { int g = Perm[ii + Perm[jj]] & 7; t0 *= t0; n += t0 * t0 * (Grad[g, 0] * x0 + Grad[g, 1] * y0); }
            float t1 = 0.5f - x1 * x1 - y1 * y1;
            if (t1 > 0) { int g = Perm[ii + i1 + Perm[jj + j1]] & 7; t1 *= t1; n += t1 * t1 * (Grad[g, 0] * x1 + Grad[g, 1] * y1); }
            float t2 = 0.5f - x2 * x2 - y2 * y2;
            if (t2 > 0) { int g = Perm[ii + 1 + Perm[jj + 1]] & 7; t2 *= t2; n += t2 * t2 * (Grad[g, 0] * x2 + Grad[g, 1] * y2); }
            return 70f * n;
        }

        public static float Fbm(float x, float y, int oct = 4)
        {
            float a = 0.5f, f = 1, sum = 0, norm = 0;
            for (int i = 0; i < oct; i++) { sum += a * Simplex(x * f, y * f); norm += a; a *= 0.5f; f *= 2.03f; }
            return sum / norm;
        }

        // Ridged noise for sharp alpine ridges.
        public static float Ridged(float x, float y, int oct = 5)
        {
            float a = 0.5f, f = 1, sum = 0, norm = 0, prev = 1;
            for (int i = 0; i < oct; i++)
            {
                float n = 1 - Mathf.Abs(Simplex(x * f, y * f));
                n *= n;
                sum += n * a * prev; prev = n; norm += a; a *= 0.5f; f *= 2.1f;
            }
            return sum / norm;
        }
    }

    public struct Site
    {
        public string id, name; public float x, z, w, d;
        public Site(string id, string name, float x, float z, float w, float d) { this.id = id; this.name = name; this.x = x; this.z = z; this.w = w; this.d = d; }
    }

    public static class Layout
    {
        public const float WaterLevel = -0.55f;
        public static readonly Vector2 Pond = new Vector2(-13, 38);
        public const float PondR = 13f;
        public static readonly Vector2 Mill = new Vector2(27, -27);
        public static readonly Rect Field = new Rect(19 - 11, 17 - 7.5f, 22, 15);

        public static readonly Site[] Sites =
        {
            new Site("bakery", "Bakery", -15, -11, 8, 7),
            new Site("market", "Market", 13, -7, 7, 4.5f),
            new Site("farmhouse", "Farmhouse", -4, -30, 10, 8),
            new Site("mill", "Feed Mill", 27, -27, 6, 6),
            new Site("coop", "Chicken Coop", -29, 9, 4.5f, 3.6f),
        };

        public static readonly Vector4[] Paths =
        {
            new Vector4(0, 0, -15, -11), new Vector4(0, 0, 13, -7), new Vector4(0, 0, -4, -30), new Vector4(-4, -30, 27, -27),
            new Vector4(13, -7, 27, -27), new Vector4(0, 0, -29, 9), new Vector4(0, 0, 19, 17), new Vector4(0, 0, -9, 26), new Vector4(0, 0, 0, 70),
        };

        static float S(float a, float b, float v) { float t = Mathf.Clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); }

        public static float PathDist(float x, float z)
        {
            float d = 1e9f;
            foreach (var p in Paths)
            {
                float dx = p.z - p.x, dz = p.w - p.y;
                float t = Mathf.Clamp01(((x - p.x) * dx + (z - p.y) * dz) / (dx * dx + dz * dz));
                float px = p.x + dx * t - x, pz = p.y + dz * t - z;
                d = Mathf.Min(d, Mathf.Sqrt(px * px + pz * pz));
            }
            return d;
        }

        public static float PondDist(float x, float z)
        {
            float a = Mathf.Atan2(z - Pond.y, x - Pond.x);
            float r = PondR * (1 + 0.12f * Mathf.Sin(a * 3 + 1) + 0.07f * Mathf.Sin(a * 5 + 2));
            return Vector2.Distance(new Vector2(x, z), Pond) - r;
        }

        // A mountain valley: the village sits on a gentle meadow, hills rise around it,
        // and big ridged alpine peaks fill the horizon.
        public static float HeightAt(float x, float z)
        {
            float d = Mathf.Sqrt(x * x + z * z);
            float h = Noise.Fbm(x * 0.03f, z * 0.03f, 3) * 0.5f;
            h += S(55, 130, d) * (Noise.Fbm(x * 0.008f + 3, z * 0.008f - 2, 4) * 16 + 10);
            float m = S(150, 320, d);
            h += m * (Noise.Ridged(x * 0.0045f - 7, z * 0.0045f + 5, 6) * 210 + 20);
            h += Vector2.Distance(new Vector2(x, z), Mill) < 16 ? 1.6f * (1 - S(0, 16, Vector2.Distance(new Vector2(x, z), Mill))) : 0;
            float pd = PondDist(x, z);
            if (pd < 6) { float t = S(-4, 3, pd); h = h * t + (WaterLevel - 1.6f) * (1 - t); }
            h -= 0.06f * (1 - S(0.6f, 2.2f, PathDist(x, z)));
            return h;
        }

        public static bool Blocked(float x, float z, float pad = 0)
        {
            if (PathDist(x, z) < 1.9f + pad) return true;
            if (Mathf.Sqrt(x * x + z * z) < 8 + pad) return true;
            if (PondDist(x, z) < 1 + pad) return true;
            foreach (var s in Sites)
                if (Mathf.Abs(x - s.x) < s.w / 2 + 3 + pad && Mathf.Abs(z - s.z) < s.d / 2 + 3 + pad) return true;
            var f = Field;
            if (x > f.xMin - 1.5f - pad && x < f.xMax + 1.5f + pad && z > f.yMin - 1.5f - pad && z < f.yMax + 1.5f + pad) return true;
            return false;
        }
    }
}
