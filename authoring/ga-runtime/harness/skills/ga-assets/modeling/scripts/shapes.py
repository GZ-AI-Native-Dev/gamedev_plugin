# Original Game-Anything code, distributed under the repository's MIT licence.
# SPDX-License-Identifier: MIT
"""Meter-scale prop, furniture, building and character blockout recipes."""

import bpy


def box(label, xyz, size, material):
    """Create a named cube part with dimensions applied to its mesh."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    part = bpy.context.object
    part.name = label
    part.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    part.data.materials.append(material)
    return part


def ladder_stand(size, mat):
    """Create a grounded workshop ladder with two rails, steps and foot plates."""
    w, d, h = size
    parts = [box(f"foot-{side}", (side * .36 * w, 0, .025 * h),
                 (.28 * w, d, .05 * h), mat["frame"]) for side in (-1, 1)]
    for side in (-1, 1):
        x = side * .36 * w
        parts.append(box(f"rail-{side}", (x, .17 * d, .53 * h),
                         (.14 * w, .24 * d, .94 * h), mat["accent"]))
    for i in range(5):
        parts.append(box(f"step-{i + 1}", (0, .03 * d, (.16 + i * .155) * h),
                         (.70 * w, .47 * d, .065 * h), mat["base"]))
    return parts


def shop_bench(size, mat):
    """Create a slatted inspection bench with easy-to-read end braces."""
    w, d, h = size
    parts = [box(f"support-{side}", (side * .34 * w, 0, .38 * h),
                 (.14 * w, .74 * d, .76 * h), mat["accent"]) for side in (-1, 1)]
    for i in (-1, 0, 1):
        parts.append(box(f"seat-{i + 2}", (0, i * .36 * d, .88 * h),
                         (w, .28 * d, .24 * h), mat["base"]))
    parts.append(box("crossbar", (0, 0, .30 * h), (.76 * w, .23 * d, .13 * h), mat["frame"]))
    return parts


def shed(size, mat):
    """Create a shell with a sloped pent roof and inset-style door and trim."""
    w, d, h = size
    verts = [(-.5*w, -.5*d, .70*h), (.5*w, -.5*d, .70*h), (.5*w, .5*d, .82*h),
             (-.5*w, .5*d, .82*h), (-.5*w, -.5*d, .88*h), (.5*w, -.5*d, .88*h),
             (.5*w, .5*d, h), (-.5*w, .5*d, h)]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    roof = bpy.data.meshes.new("roof")
    roof.from_pydata(verts, [], faces)
    roof.update()
    top = bpy.data.objects.new("roof", roof)
    bpy.context.collection.objects.link(top)
    roof.materials.append(mat["accent"])
    return [top, box("shell", (0, 0, .41*h), (.90*w, .88*d, .82*h), mat["base"]),
            box("door", (0, -.46*d, .29*h), (.29*w, .045*d, .54*h), mat["frame"])]


def character_blockout(size, mat):
    """Create an unrigged character silhouette with separated limbs."""
    w, d, h = size
    parts = [box("head", (0, 0, .84*h), (.63*w, d, .32*h), mat["base"]),
             box("torso", (0, 0, .55*h), (.57*w, .77*d, .26*h), mat["accent"])]
    for side in (-1, 1):
        parts.append(box(f"arm-{side}", (.405*w*side, 0, .54*h),
                         (.19*w, .56*d, .27*h), mat["accent"]))
        parts.append(box(f"leg-{side}", (.18*w*side, 0, .22*h),
                         (.25*w, .72*d, .44*h), mat["frame"]))
    return parts


BUILDERS = {
    "ladder-stand": ladder_stand,
    "shop-bench": shop_bench,
    "shed": shed,
    "character-blockout": character_blockout,
}
