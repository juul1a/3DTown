using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;

namespace Meadowvale
{
    // Refreshes sky lighting at startup, and in CI ("-shots <folder>") flies the camera to preset
    // spots, saves screenshots and quits, so the build can be checked without a phone.
    public class ShotDirector : MonoBehaviour
    {
        public static bool Active;
        public Transform player;
        public Camera cam;

        static readonly (Vector3 pos, Vector3 euler, string name)[] Shots =
        {
            (new Vector3(0, 0, 22), new Vector3(2, 180, 0), "village"),
            (new Vector3(10, 0, 30), new Vector3(-4, 200, 0), "valley"),
            (new Vector3(-6, 0, 52), new Vector3(4, 170, 0), "pond"),
            (new Vector3(30, 0, 4), new Vector3(6, 245, 0), "field"),
            (new Vector3(0, 60, 95), new Vector3(28, 180, 0), "aerial"),
        };

        IEnumerator Start()
        {
            DynamicGI.UpdateEnvironment();
            string dir = null;
            var args = System.Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++) if (args[i] == "-shots") dir = args[i + 1];
            if (dir == null) yield break;

            Active = true;
            Directory.CreateDirectory(dir);
            var cc = player ? player.GetComponent<CharacterController>() : null;
            if (cc) cc.enabled = false;
            yield return new WaitForSeconds(2f);
            foreach (var s in Shots)
            {
                float y = s.pos.y > 1 ? s.pos.y : Layout.HeightAt(s.pos.x, s.pos.z) + 1.7f;
                cam.transform.SetParent(null);
                cam.transform.position = new Vector3(s.pos.x, y, s.pos.z);
                cam.transform.rotation = Quaternion.Euler(s.euler);
                for (int f = 0; f < 30; f++) yield return null;   // let temporal effects settle
                ScreenCapture.CaptureScreenshot(Path.Combine(dir, s.name + ".png"));
                yield return new WaitForSeconds(0.6f);
            }
            File.WriteAllText(Path.Combine(dir, "info.txt"),
                $"Unity {Application.unityVersion}\nGPU {SystemInfo.graphicsDeviceName} ({SystemInfo.graphicsDeviceType})\nPipeline {GraphicsSettings.currentRenderPipeline?.name}\nResolution {Screen.width}x{Screen.height}\n");
            yield return new WaitForSeconds(0.5f);
            Application.Quit();
        }
    }
}
