# Original Game-Anything code, distributed under the repository's MIT licence.
# SPDX-License-Identifier: MIT
"""Build a dimensioned, named low-poly GLB from an explicit JSON recipe."""

import argparse
import json
import math
import re
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import BUILDERS


def material(name, hex_color):
    """Convert an authored sRGB swatch to the 3D editor material's linear space."""
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", hex_color):
        raise ValueError(f"Invalid swatch for {name}: {hex_color}")
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb]
    value = (*linear, 1)
    item = bpy.data.materials.new(name)
    item.diffuse_color = value
    item.use_nodes = True
    shader = item.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = value
    shader.inputs["Roughness"].default_value = .78
    return item


def inspect(parts):
    """Return the mesh triangle count and world-space meter bounds."""
    bpy.context.view_layer.update()
    vertices = [obj.matrix_world @ v.co for obj in parts for v in obj.data.vertices]
    low = Vector(min(v[axis] for v in vertices) for axis in range(3))
    high = Vector(max(v[axis] for v in vertices) for axis in range(3))
    count = 0
    for obj in parts:
        obj.data.calc_loop_triangles()
        count += len(obj.data.loop_triangles)
    return low, high, count


def capture(scene, output, low, high, size):
    """Render matched material and neutral clay views at four fixed azimuths."""
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    shade = scene.display.shading
    shade.light = "STUDIO"
    shade.show_shadows = True
    shade.show_cavity = True
    shade.cavity_type = "BOTH"
    shade.background_type = "WORLD"
    scene.world.color = (.27, .30, .28)
    camera_data = bpy.data.cameras.new("OctantView")
    camera = bpy.data.objects.new("OctantView", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    target = (low + high) / 2
    extent = max(high - low)
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = extent * 1.62
    camera_data.clip_end = extent * 25
    camera_data.clip_start = extent * .001
    for mode in ("material", "clay"):
        shade.color_type = "MATERIAL" if mode == "material" else "SINGLE"
        shade.single_color = (.57, .57, .55)
        for azimuth in (45, 135, 225, 315):
            angle = math.radians(azimuth)
            camera.location = target + Vector((math.cos(angle), math.sin(angle), .62)) * (extent * 4)
            camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = str(output / f"{mode}-{azimuth:03}.png")
            bpy.ops.render.render(write_still=True)


def main():
    """Parse recipe, build the asset, write GLB and optional review views."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recipe", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--views", type=int, metavar="PIXELS")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    recipe = json.loads(args.recipe.read_text(encoding="utf-8"))
    slug = recipe["id"]
    if not re.fullmatch(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*", slug):
        raise ValueError("Use a lowercase kebab ID for the asset and its glTF root")
    dims = recipe["meters"]
    if len(dims) != 3 or any(not math.isfinite(value) or not .01 <= value <= 100 for value in dims):
        raise ValueError("meters needs width, depth and height in the range 0.01 through 100")
    if args.views is not None and not 128 <= args.views <= 1536:
        raise ValueError("--views must be 128 through 1536")
    max_triangles = recipe["max_triangles"]
    if type(max_triangles) is not int or max_triangles < 1:
        raise ValueError("max_triangles must be a positive integer")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    mats = {key: material(key, color) for key, color in recipe["palette"].items()}
    parts = BUILDERS[recipe["family"]](dims, mats)
    root = bpy.data.objects.new(slug, None)
    scene.collection.objects.link(root)
    for i, obj in enumerate(parts, 1):
        obj.name = f"{slug}-{i:02d}-{obj.name}"
        obj.parent = root
    low, high, triangles = inspect(parts)
    actual = high - low
    if triangles > max_triangles:
        raise ValueError(f"{triangles} triangles exceed the {max_triangles} budget")
    if abs(low.z) > .0001 or any(abs(a - declared) > .0001 for a, declared in zip(actual, dims)):
        raise ValueError(f"Measured bounds {tuple(actual)} or ground {low.z} disagree with recipe")
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    asset_file = output / f"{slug}.glb"
    bpy.ops.export_scene.gltf(filepath=str(asset_file), export_format="GLB", export_yup=True)
    metrics = {
        "asset": asset_file.name, "family": recipe["family"], "pack": recipe["pack"],
        "units": "meters", "pivot": "ground-center, glTF Y up", "parts": len(parts),
        "boundsBlenderXYZ": [list(low), list(high)], "triangles": triangles, "maxTriangles": max_triangles,
        "authoring": f"Blender {bpy.app.version_string}", "palette": recipe["palette"],
    }
    (output / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    if args.views:
        capture(scene, output, low, high, args.views)


if __name__ == "__main__":
    main()
