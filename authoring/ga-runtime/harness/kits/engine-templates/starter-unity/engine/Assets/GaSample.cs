using System;
using System.Collections;
using System.Runtime.InteropServices;
using UnityEngine;

public sealed class GaSample : MonoBehaviour
{
    #if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")] private static extern string GA_Frame(int revision);
    [DllImport("__Internal")] private static extern void GA_Paint(int revision, float px, float py, float wx, float wy, float ex, float ey);
    #endif

    [Serializable]
    private class Frame
    {
        public int revision = -1;
        public int capacity = 3, size = 4;
        public string lastAction = "", lastResult = "", status = "playing";
        public bool fast, reduced;
    }

    private const float DesignAspect = 1000f / 700;
    private static readonly Color Background = Ink(0x303641);
    private static readonly Color Cyan = Ink(0x91CBD6);
    private static readonly Color Black = Ink(0x242831);
    private static readonly Color Gray = Ink(0xA6AFB7);
    private static readonly Color Light = Ink(0xE2E4E7);
    private static readonly Color Red = Ink(0xD58083);
    private Frame frame = new();
    private float changedAt;
    private Sprite block;
    private Sprite oval;
    private SpriteRenderer pulse, impact, sorter, west, east, ending;
    private readonly SpriteRenderer[] traces = new SpriteRenderer[12];
    private readonly SpriteRenderer[] capacityMarks = new SpriteRenderer[5];
    private readonly SpriteRenderer[] sizeMarks = new SpriteRenderer[5];

    private IEnumerator Start()
    {
        var camera = new GameObject("Sample camera").AddComponent<Camera>();
        camera.transform.position = new Vector3(0, 0, -10);
        camera.orthographic = true;
        camera.orthographicSize = 3.5f;
        camera.aspect = DesignAspect;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = Background;

        block = Sprite.Create(Texture2D.whiteTexture, new Rect(0, 0, Texture2D.whiteTexture.width, Texture2D.whiteTexture.height),
            new Vector2(.5f, .5f), Texture2D.whiteTexture.width);
        var circle = new Texture2D(48, 48, TextureFormat.RGBA32, false);
        var pixels = new Color32[48 * 48];
        for (var y = 0; y < 48; y++)
            for (var x = 0; x < 48; x++)
                pixels[x + y * 48] = new Color32(255, 255, 255, (byte)((x - 23.5f) * (x - 23.5f) + (y - 23.5f) * (y - 23.5f) < 540 ? 255 : 0));
        circle.SetPixels32(pixels);
        circle.Apply();
        oval = Sprite.Create(circle, new Rect(0, 0, 48, 48), new Vector2(.5f, .5f), 48);

        Draw("readout background", 500, 234, 550, 54, Black, 1);
        Draw("left landing pad", 260, 327, 176, 84, Gray, 1);
        Draw("right landing pad", 740, 327, 176, 84, Gray, 1);
        Draw("left slot", 260, 327, 166, 74, Black, 2);
        Draw("right slot", 740, 327, 166, 74, Black, 2);
        Draw("skip slot", 500, 560, 176, 84, Black, 2);
        Draw("intake", 500, 455, 138, 107, Gray, 2, oval);
        for (var i = 0; i < traces.Length; i++)
            traces[i] = Draw("current", 0, 0, 116 + i % 3 * 26, 4, Ink(0x57616F), 1);
        for (var i = 0; i < 5; i++)
        {
            capacityMarks[i] = Draw("limit mark", 295 + i * 22, 239, 16, 20, Cyan, 3);
            sizeMarks[i] = Draw("size mark", 620 + i * 22, 239, 16, 20, Light, 3);
        }
        pulse = Draw("pulse", 500, 228, 136, 12, Cyan, 2, oval);
        impact = Draw("impact", 500, 462, 1, 1, Cyan, 2, oval);
        sorter = Draw("sorter silhouette", 500, 455, 78, 56, Light, 4, oval);
        west = Draw("left helper", 153, 265, 56, 56, Cyan, 4, oval);
        east = Draw("right helper", 847, 265, 56, 56, Red, 4, oval);
        foreach (var actor in new[] { sorter, west, east })
        {
            var face = Draw("face", 500, 350, 15, 15, Black, 5, oval);
            face.transform.SetParent(actor.transform, false);
            face.transform.localPosition = new Vector3(0, .15f, 0);
            face.transform.localScale = new Vector3(.34f, .34f, 1);
        }
        ending = Draw("outcome bar", 500, 153, 432, 42, Cyan, 4);

        var endOfFrame = new WaitForEndOfFrame();
        while (true)
        {
            yield return endOfFrame;
            #if UNITY_WEBGL && !UNITY_EDITOR
            GA_Paint(frame.revision, WorldX(sorter), WorldY(sorter) - 28, WorldX(west), WorldY(west) - 28, WorldX(east), WorldY(east) - 28);
            #endif
        }
    }

    private void Update()
    {
        if (sorter == null) return;
        #if UNITY_WEBGL && !UNITY_EDITOR
        var json = GA_Frame(frame.revision);
        if (!string.IsNullOrEmpty(json))
        {
            frame = JsonUtility.FromJson<Frame>(json);
            changedAt = Time.unscaledTime;
        }
        #endif
        var age = Time.unscaledTime - changedAt;
        var clock = frame.reduced || frame.fast ? 0 : Time.unscaledTime;
        var staticCue = frame.reduced || frame.fast;
        var hasAction = frame.lastAction.Length > 0;
        var moving = hasAction && !staticCue && age < .73f;
        var action = frame.reduced || frame.fast ? 1f : Mathf.Clamp01(age / .72f);
        var left = frame.lastAction == "left";
        var direction = frame.lastAction == "wait" ? 0 : left ? -1 : 1;
        for (var i = 0; i < traces.Length; i++)
            Place(traces[i], 84 + i % 4 * 256 + 51 * Mathf.Sin(clock * (4f + i * .2f) + i), 379 + i / 4 * 65 + i % 4 * 11);
        for (var i = 0; i < 5; i++)
        {
            capacityMarks[i].color = i < frame.capacity ? Cyan : Black;
            sizeMarks[i].color = i < frame.size ? Light : Black;
        }
        Place(pulse, 500, 244 + 9f * Mathf.Sin(clock * 5));
        Place(west, 153, 265 + 4f * Mathf.Sin(clock * 4));
        Place(east, 847, 269 + 6f * Mathf.Sin(clock * 3 + 1));
        var x = moving ? 500 + direction * (85 + 150 * action) : 500;
        Place(sorter, x, (moving ? 460 - direction * direction * 45 * action : 455) + 6f * Mathf.Sin(clock * 5));
        impact.enabled = hasAction && (moving || staticCue);
        impact.color = frame.lastResult == "clear" ? Cyan : Red;
        Place(impact, 500 + direction * (30 + 210 * action), 453 - 31 * action);
        impact.transform.localScale = new Vector3(1.4f + 1.7f * action, .33f + .64f * action, 1);
        ending.enabled = frame.status != "playing";
        ending.color = frame.status == "won" ? Cyan : Red;
    }

    private SpriteRenderer Draw(string label, float x, float y, float width, float height, Color ink, int order, Sprite shape = null)
    {
        var mark = new GameObject(label).AddComponent<SpriteRenderer>();
        mark.transform.SetParent(transform);
        mark.sprite = shape ?? block;
        mark.color = ink;
        mark.sortingOrder = order;
        mark.transform.localScale = new Vector3(width / 100, height / 100, 1);
        Place(mark, x, y);
        return mark;
    }

    private static void Place(SpriteRenderer mark, float x, float y) =>
        mark.transform.position = new Vector3((x - 500) / 100, (350 - y) / 100, 0);

    private static float WorldX(SpriteRenderer mark) => 500 + mark.transform.position.x * 100;
    private static float WorldY(SpriteRenderer mark) => 350 - mark.transform.position.y * 100;
    private static Color Ink(int rgb) => new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);
}
