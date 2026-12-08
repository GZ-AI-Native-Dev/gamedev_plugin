using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class GaWebBuild
{
    private const string ScenePath = "Assets/Starter Sample.unity";

    public static void Build()
    {
        if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.WebGL, BuildTarget.WebGL))
            throw new BuildFailedException("Install the editor's WebGL Build Support module.");

        if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) == null)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            new GameObject("Template Sample").AddComponent<GaSample>();
            if (!EditorSceneManager.SaveScene(scene, ScenePath))
                throw new BuildFailedException($"Could not save {ScenePath}.");
        }

        // This profile can be tested with the harness's plain static HTTP server.
        PlayerSettings.WebGL.template = "PROJECT:GA";
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
        PlayerSettings.WebGL.decompressionFallback = true;
        PlayerSettings.WebGL.dataCaching = false;
        var configuredOutput = Environment.GetEnvironmentVariable("GA_UNITY_WEB_OUTPUT");
        var output = Path.GetFullPath(string.IsNullOrWhiteSpace(configuredOutput)
            ? Path.Combine(Application.dataPath, "../../game/web")
            : configuredOutput);
        Directory.CreateDirectory(output);
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
            scenes = new[] { ScenePath },
            locationPathName = output,
            target = BuildTarget.WebGL,
            options = BuildOptions.StrictMode,
        });
        if (report.summary.result != BuildResult.Succeeded)
            throw new BuildFailedException($"WebGL build ended with {report.summary.result}.");
        Debug.Log($"GA WebGL export: {report.summary.totalSize} bytes in {report.summary.totalTime.TotalSeconds:F1} s");
    }
}
