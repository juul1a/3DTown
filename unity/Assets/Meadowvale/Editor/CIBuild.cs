using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace Meadowvale.EditorTools
{
    // Entry points for the cloud builds (see .github/workflows/unity.yml).
    public static class CIBuild
    {
        static string Arg(string name, string fallback)
        {
            var a = Environment.GetCommandLineArgs();
            for (int i = 0; i < a.Length - 1; i++) if (a[i] == name) return a[i + 1];
            return fallback;
        }

        static void Common()
        {
            PlayerSettings.companyName = "juul1a";
            PlayerSettings.productName = "Meadowvale";
            PlayerSettings.bundleVersion = "0.1." + Arg("-buildNumber", "0");
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.SplashScreen.showUnityLogo = false;
            WorldBuilder.BuildAll();
        }

        static void Run(BuildTarget target, string path, BuildOptions opts = BuildOptions.None)
        {
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { WorldBuilder.ScenePath },
                locationPathName = path,
                target = target,
                options = opts,
            });
            var s = report.summary;
            Directory.CreateDirectory("../ci");
            File.WriteAllText($"../ci/build-{target}.txt",
                $"result: {s.result}\nerrors: {s.totalErrors}\nwarnings: {s.totalWarnings}\nsize: {s.totalSize / (1024 * 1024)} MB\ntime: {s.totalTime}\n\n" +
                string.Join("\n", report.steps.SelectMany(st => st.messages).Where(m => m.type == LogType.Error || m.type == LogType.Exception).Select(m => m.content).Take(60)));
            if (s.result != BuildResult.Succeeded) EditorApplication.Exit(1);
        }

        public static void BuildAndroid()
        {
            Common();
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "com.juul1a.meadowvale");
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = (AndroidSdkVersions)26;
            PlayerSettings.Android.bundleVersionCode = int.Parse(Arg("-buildNumber", "1"));
            EditorUserBuildSettings.buildAppBundle = false;
            Run(BuildTarget.Android, Arg("-out", "../build/android/Meadowvale.apk"));
        }

        public static void BuildIOS()
        {
            Common();
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.iOS, "com.juul1a.meadowvale");
            PlayerSettings.iOS.targetOSVersionString = "15.0";
            PlayerSettings.iOS.buildNumber = Arg("-buildNumber", "1");
            Run(BuildTarget.iOS, Arg("-out", "../build/ios"));
        }

        // Desktop Linux build used only for automated screenshots.
        public static void BuildLinux()
        {
            Common();
            Run(BuildTarget.StandaloneLinux64, Arg("-out", "../build/linux/Meadowvale.x86_64"));
        }
    }
}
