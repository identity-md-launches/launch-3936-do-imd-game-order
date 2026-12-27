"""Builds every 3D model of Pet Every Dog! in Blender and exports them for the game.

    blender -b -P tools/blender/build_models.py

Writes public/models/dogs.glb, public/models/park.glb and the editable art/pet-every-dog.blend.
Needs Blender 4.0 or newer (its glTF exporter needs numpy). Each model is one mesh object whose
origin is the point the game places or rotates it by. Coordinates below are game coordinates in
meters: x right, y up, z forward (a dog looks along +z). Colors are painted per face.
"""
import gzip
import json
import math
import os
import random
import tempfile

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # game y-up to Blender z-up


def lin(color, shade=1.0):
    h = color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        c = c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
        out.append(min(1.0, c * shade))
    return (*out, 1.0)


class Model:
    """Collects painted pieces in one bmesh and turns them into a Blender object."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.faces.layers.float_color.new("paint")

    def paint(self, faces, color):
        """color: a hex string, or a function (center, normal) -> hex or (hex, shade)."""
        for f in faces:
            c = color(f.calc_center_median(), f.normal) if callable(color) else color
            f[self.col] = lin(*c) if isinstance(c, tuple) else lin(c)

    def _finish(self, faces, color, matrix=None):
        faces = [f for f in faces if f.is_valid]
        if matrix is not None:
            verts = {v for f in faces for v in f.verts}
            bmesh.ops.transform(self.bm, matrix=matrix, verts=list(verts))
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        for f in faces:
            f.normal_update()
        self.paint(faces, color)
        return faces

    def box(self, size, pos, color, rot=(0, 0, 0), bevel=0.0, taper=1.0):
        before = set(self.bm.faces)
        r = bmesh.ops.create_cube(self.bm, size=1)
        for v in r["verts"]:
            k = taper if v.co.y > 0 else 1.0
            v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1], v.co.z * size[2] * k))
        if bevel:
            edges = list({e for v in r["verts"] for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=1, affect="EDGES", profile=0.5)
        faces = [f for f in self.bm.faces if f not in before]
        return self._finish(faces, color, Matrix.Translation(pos) @ Euler(rot, "XYZ").to_matrix().to_4x4())

    def blob(self, radius, pos, color, scale=(1, 1, 1), sub=1, rough=0.0, rng=None, rot=(0, 0, 0)):
        before = set(self.bm.faces)
        r = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=radius)
        for v in r["verts"]:
            k = 1 + (rng.uniform(-rough, rough) if rng else 0)
            v.co = Vector((v.co.x * scale[0] * k, v.co.y * scale[1] * k, v.co.z * scale[2] * k))
        faces = [f for f in self.bm.faces if f not in before]
        return self._finish(faces, color, Matrix.Translation(pos) @ Euler(rot, "XYZ").to_matrix().to_4x4())

    def loft(self, rings, color, sides=8, square=1.0):
        """Skin over rings of (center, rx, ry). Rings lie across the path; square < 1 gives boxier rings."""
        loops = []
        for i, (c, rx, ry) in enumerate(rings):
            a, b = Vector(rings[max(0, i - 1)][0]), Vector(rings[min(len(rings) - 1, i + 1)][0])
            d = (b - a).normalized()
            side = Vector((1, 0, 0))
            if abs(d.x) > 0.8:
                side = Vector((0, 0, 1))
            side = (side - d * side.dot(d)).normalized()
            up = d.cross(side)
            loop = []
            for k in range(sides):
                t = (k + 0.5) / sides * math.tau
                cx, sy = math.cos(t), math.sin(t)
                cx = math.copysign(abs(cx) ** square, cx)
                sy = math.copysign(abs(sy) ** square, sy)
                loop.append(self.bm.verts.new(Vector(c) + side * (cx * rx) + up * (sy * ry)))
            loops.append(loop)
        faces = []
        for l0, l1 in zip(loops, loops[1:]):
            for k in range(sides):
                faces.append(self.bm.faces.new((l0[k], l0[(k + 1) % sides], l1[(k + 1) % sides], l1[k])))
        faces.append(self.bm.faces.new(loops[0]))
        faces.append(self.bm.faces.new(loops[-1]))
        return self._finish(faces, color)

    def prism(self, outline, depth, pos, color, rot=(0, 0, 0)):
        """Extrudes an outline of (x, y) points along z, centered on pos."""
        front = [self.bm.verts.new((x, y, depth / 2)) for x, y in outline]
        back = [self.bm.verts.new((x, y, -depth / 2)) for x, y in outline]
        n = len(outline)
        faces = [self.bm.faces.new(front), self.bm.faces.new(back)]
        for i in range(n):
            faces.append(self.bm.faces.new((front[i], front[(i + 1) % n], back[(i + 1) % n], back[i])))
        return self._finish(faces, color, Matrix.Translation(pos) @ Euler(rot, "XYZ").to_matrix().to_4x4())

    def finish(self, collection, at):
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        self.bm.transform(TO_BLENDER)
        mesh = bpy.data.meshes.new(self.name)
        colors = [tuple(f[self.col]) for f in self.bm.faces]
        self.bm.to_mesh(mesh)
        self.bm.free()
        for a in [a for a in mesh.attributes if a.name == "paint"]:
            mesh.attributes.remove(a)
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        for poly, c in zip(mesh.polygons, colors):
            for li in poly.loop_indices:
                layer.data[li].color = c
        mesh.color_attributes.active_color = layer
        mesh.color_attributes.render_color_index = 0
        mesh.materials.append(paint_material())
        obj = bpy.data.objects.new(self.name, mesh)
        obj.location = at
        collection.objects.link(obj)
        return obj


def paint_material():
    mat = bpy.data.materials.get("Paint")
    if mat:
        return mat
    mat = bpy.data.materials.new("Paint")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Color"
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 1
    mat.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


# ---------------------------------------------------------------- dogs
BLACK, DARK, WHITE, PINK, TAN = "#151515", "#2a2a2a", "#ffffff", "#f0a0a0", "#b5733a"


def dog_parts(b, colors, tag):
    main, accent = colors
    seed = sum(ord(c) for c in tag)
    rng = random.Random(seed)
    L, H, W, leg = b["len"], b["h"], b["h"] * 0.85, b["leg"]
    fluffy = b.get("fluffy", False)
    poodle = b["id"] == "poodle"
    pattern = b["pattern"]
    fl = 1.1 if fluffy else 1.0
    rough = 0.07 if fluffy else 0.0
    white_dog = main.lower() == "#ffffff"
    out = []

    def coat(c, n):
        """Color of the torso at a point, by coat pattern."""
        shade = 0.82 if n.y < -0.6 else 1.0
        t, up = c.z / L, (c.y - leg) / H
        if pattern == "belly" and (n.y < -0.35 or (t > 0.3 and up < 0.78)):
            return accent, shade
        if pattern == "saddle" and up > 0.55 and t < 0.32:
            return accent, shade
        if pattern == "tri":
            if t > 0.36 and up < 0.85:
                return WHITE, shade
            if white_dog:
                if up > 0.5 and -0.42 < t < 0.24:
                    return accent, shade
                if up > 0.45 and t >= 0.24:
                    return "#a8632f", shade
                return WHITE, shade
            if n.y < -0.5:
                return TAN, shade
        if pattern == "patches" and ((t < -0.12 and up > 0.35 and c.x > -0.05) or (0.08 < t < 0.3 and c.x < 0 and up > 0.3)):
            return accent, shade
        return main, shade

    # torso: deep chest, tucked waist, neck rising to the head
    m = Model(f"dog_{tag}_torso")
    mid = leg + H * 0.52
    prof = [(-0.53, 0.42, 0.42, 0.10), (-0.46, 0.80, 0.80, 0.05), (-0.28, 0.98, 0.94, 0.02), (-0.06, 0.88, 0.84, 0.04),
            (0.12, 0.95, 0.96, 0.00), (0.30, 1.06, 1.08, -0.03), (0.44, 0.92, 0.94, 0.00), (0.53, 0.5, 0.55, 0.06)]
    rings = []
    for t, w, h, dy in prof:
        j = 1 + rng.uniform(-rough, rough)
        rings.append(((0, mid + dy * H, t * L), W / 2 * w * fl * j, H / 2 * h * fl * j))
    m.loft(rings, coat, sides=10, square=0.85)
    neck = lambda c, n: (accent if pattern == "belly" and c.z > L / 2 + 0.02 else WHITE if pattern == "tri" and c.z > L / 2 + 0.04 else TAN if white_dog and pattern == "tri" else main)
    m.loft([((0, leg + H * 0.55, L / 2 - 0.16), 0.15 * fl, 0.16 * fl), ((0, leg + H * 0.82, L / 2 - 0.02), 0.125 * fl, 0.13 * fl), ((0, leg + H * 1.06, L / 2 + 0.08), 0.105 * fl, 0.11 * fl)], neck, sides=8)
    if pattern == "spots":
        # spots follow the body: a flat pentagon laid on the skin
        for i in range(17):
            t = rng.uniform(-0.42, 0.4)
            a = rng.uniform(-0.1, math.pi + 0.1)
            near = min(prof, key=lambda p: abs(p[0] - t))
            sx, sy = math.cos(a), math.sin(a)
            p = Vector((sx * W / 2 * near[1] * 0.99, mid + near[3] * H + sy * H / 2 * near[2] * 0.99, t * L))
            q = Vector((0, 0, 1)).rotation_difference(Vector((sx, sy, 0)))
            m.blob(rng.uniform(0.045, 0.075), p, accent, scale=(1, 1, 0.3), rot=q.to_euler())
    if fluffy:
        m.blob(0.17, (0, leg + H * 0.42, L * 0.46), accent if pattern == "belly" else WHITE if pattern == "tri" else main, scale=(1, 1.15, 0.75), rough=0.1, rng=rng)
    out.append(m)

    # legs: pivot at the hip, paw on the ground
    light = accent if pattern in ("tri", "belly") else main
    if white_dog and pattern == "tri":
        light = WHITE
    paw = light if pattern != "mask" or main == accent else main
    if pattern == "patches":
        light = paw = main
    thin = 0.8 if b["size"] < 0.6 else 1.0
    for part in ("front", "back"):
        m = Model(f"dog_{tag}_{part}")
        up = main if pattern == "tri" and not white_dog else (light if part == "front" else main)
        def leg_color(c, n, up=up):
            return light if c.y < -leg * 0.5 else up
        if part == "front":
            m.loft([((0, 0.09, -0.01), 0.062 * thin, 0.085), ((0, -leg * 0.35, 0), 0.056 * thin, 0.06), ((0, -leg * 0.65, 0.005), 0.047 * thin, 0.047), ((0, -leg + 0.02, 0.01), 0.052 * thin, 0.052)], leg_color, sides=6)
        else:
            m.loft([((0, 0.12, 0.02), 0.06 * thin, 0.12), ((0, -leg * 0.2, 0.025), 0.062 * thin, 0.1), ((0, -leg * 0.55, -0.035), 0.045 * thin, 0.05), ((0, -leg + 0.02, -0.005), 0.05 * thin, 0.05)], leg_color, sides=6)
        m.box((0.13 * thin, 0.07, 0.17), (0, -leg + 0.035, 0.03), paw, bevel=0.018)
        if poodle:
            m.blob(0.095, (0, -leg * 0.68, 0), main, rough=0.08, rng=rng)
        out.append(m)

    # head: pivot at the neck
    m = Model(f"dog_{tag}_head")
    hs = 0.34
    cy, cz = 0.14, 0.12
    muzzle = DARK if pattern == "mask" and (main != accent or b["id"] == "pug") else accent if pattern in ("belly", "tri") else main
    if pattern == "tri":
        muzzle = WHITE
    top = main
    if pattern == "tri" and white_dog:
        top = "#a8632f"

    def face(c, n):
        shade = 0.85 if n.y < -0.6 else 1.0
        if pattern == "belly" and c.z > cz + 0.05 and c.y < cy + 0.02:
            return accent, shade
        if pattern == "belly" and n.y < -0.4:
            return accent, shade
        if pattern == "tri" and c.z > cz + 0.09 and abs(c.x) < 0.06:
            return WHITE, shade
        if pattern == "patches" and c.x > 0.02 and c.y > cy - 0.05:
            return accent, shade
        return top, shade

    r = hs / 2 * (1.08 if fluffy else 1.0)
    head_rings = [((0, cy - 0.01, cz - r * 1.02), r * 0.55, r * 0.6), ((0, cy, cz - r * 0.62), r * 0.95, r * 0.95), ((0, cy + 0.01, cz), r * 1.08, r * 1.04), ((0, cy, cz + r * 0.6), r * 0.98, r * 0.92), ((0, cy - 0.015, cz + r * 1.02), r * 0.66, r * 0.62)]
    m.loft(head_rings, face, sides=10, square=0.8)
    front = cz + r
    sl = b["snout"] * 0.8
    m.loft([((0, cy - 0.07, front - 0.06), 0.098, 0.082), ((0, cy - 0.075, front + sl * 0.55), 0.083, 0.068), ((0, cy - 0.07, front + sl), 0.07, 0.056)], lambda c, n: (muzzle, 0.85 if n.y < -0.6 else 1.0), sides=8, square=0.8)
    m.box((0.085, 0.06, 0.05), (0, cy - 0.035, front + sl), BLACK, bevel=0.014)
    for s in (-1, 1):
        ex, ey, ez = s * hs * 0.27, cy + 0.045, cz + r * 0.9
        if pattern == "spots" and s > 0:
            m.blob(0.07, (ex, ey, ez - 0.03), accent, scale=(1, 1, 0.5))
        m.box((0.07, 0.078, 0.05), (ex, ey, ez), BLACK, bevel=0.014)
        m.box((0.024, 0.024, 0.012), (ex + 0.014, ey + 0.018, ez + 0.026), WHITE)
        if pattern == "tri" and not white_dog:
            m.box((0.045, 0.028, 0.02), (ex, ey + 0.065, ez - 0.012), TAN, rot=(-0.3, 0, 0))
        ear = main
        if pattern == "tri":
            ear = "#8a5a33" if white_dog else main
        elif pattern == "mask" and (main != accent or b["id"] == "pug"):
            ear = DARK
        elif pattern == "spots" or (pattern == "patches" and s > 0) or pattern == "saddle":
            ear = accent
        if b["ear"] in ("up", "big"):
            big = b["ear"] == "big"
            w, h, lean = (0.1, 0.27, 0.45) if big else (0.072, 0.17, 0.12)
            tri = [(-w, 0), (w, 0), (0.012, h), (-0.012, h)]
            inner = [(x * 0.55, y * 0.72 + 0.012) for x, y in tri]
            base = (s * hs * (0.4 if big else 0.31), cy + r * 0.78, cz - 0.02)
            m.prism(tri, 0.055, base, ear, rot=(-0.12, 0, -s * lean))
            m.prism(inner, 0.02, (base[0], base[1], base[2] + 0.024), PINK, rot=(-0.12, 0, -s * lean))
        else:
            eh = 0.3 if b["ear"] == "long" else 0.2
            x = s * (r * 1.0)
            m.loft([((x - s * 0.03, cy + r * 0.72, cz - 0.03), 0.026, 0.055), ((x + s * 0.03, cy + r * 0.55, cz - 0.02), 0.03, 0.08), ((x + s * 0.045, cy + r * 0.6 - eh * 0.65, cz - 0.005), 0.028, 0.088 if not poodle else 0.1), ((x + s * 0.035, cy + r * 0.6 - eh, cz), 0.02, 0.045)], ear, sides=6)
    if poodle:
        m.blob(0.18, (0, cy + r * 1.12, cz - 0.02), main, scale=(1, 0.8, 1), rough=0.08, rng=rng)
    elif fluffy:
        for s in (-1, 1):
            m.blob(0.085, (s * r * 0.75, cy - 0.09, cz - 0.02), accent if pattern == "belly" else main, scale=(0.8, 1.2, 1), rough=0.1, rng=rng)
    out.append(m)

    # tail: pivot at the rump, pointing back
    m = Model(f"dog_{tag}_tail")
    if b["tail"] == "stub":
        m.blob(0.075, (0, 0.02, -0.02), main, scale=(1, 0.9, 1.1))
    elif b["tail"] == "curl":
        path = [((0, -0.03, 0.03), 0.05), ((0, 0.1, -0.07), 0.062), ((0, 0.23, -0.06), 0.066), ((0, 0.28, 0.05), 0.06), ((0, 0.21, 0.12), 0.035)]
        m.loft([(p, w, w) for p, w in path], lambda c, n: accent if pattern == "belly" and c.z > -0.02 and c.y > 0.12 else main, sides=6)
    elif b["tail"] == "up":
        path = [((0, -0.03, 0.04), 0.045), ((0, 0.07, -0.07), 0.042), ((0, 0.2, -0.13), 0.036), ((0, 0.33, -0.14), 0.024)]
        tip = WHITE if pattern == "tri" else accent if pattern == "patches" else main
        m.loft([(p, w, w) for p, w in path], lambda c, n: tip if c.y > 0.2 else main if not (pattern == "tri" and white_dog) else accent, sides=6)
        if poodle:
            m.blob(0.1, (0, 0.36, -0.14), main, rough=0.08, rng=rng)
    else:
        w = 0.075 if fluffy else 0.045
        path = [((0, -0.03, 0.04), 0.045, 0.045), ((0, 0.02, -0.12), 0.045, w), ((0, 0.08, -0.27), 0.042, w * 1.15), ((0, 0.17, -0.41), 0.02, w * 0.45)]
        tip = WHITE if pattern == "tri" else accent if pattern in ("saddle", "belly") else main
        m.loft(path, lambda c, n: tip if c.z < -0.27 else main, sides=6)
    out.append(m)
    return out


def dog_extras():
    m = Model("dog_tongue")
    m.loft([((0, 0, -0.06), 0.034, 0.012), ((0, -0.012, 0.02), 0.04, 0.012), ((0, -0.04, 0.075), 0.026, 0.01)], "#f07a90", sides=6)
    c = Model("dog_collar")
    ring = lambda y, rr: ((0, y, 0), rr, rr)
    c.loft([ring(-0.035, 0.135), ring(-0.03, 0.15), ring(0.03, 0.15), ring(0.035, 0.135)], "#ff4f86", sides=10)
    c.blob(0.045, (0, -0.06, 0.145), "#ffd23f", scale=(1, 1, 0.5))
    return [m, c]


# ---------------------------------------------------------------- player
def player_parts():
    skin, shirt, pants, hair, shoe = "#e0a878", "#2f8fd0", "#34495e", "#5a3a22", "#7a3b2a"
    m = Model("player_body")
    m.loft([((0, 0.76, 0), 0.23, 0.15), ((0, 0.86, 0), 0.24, 0.155), ((0, 1.12, 0), 0.25, 0.16), ((0, 1.28, 0), 0.26, 0.15), ((0, 1.35, 0), 0.13, 0.1)], lambda c, n: pants if c.y < 0.82 else "#ffd23f" if c.y < 0.88 else shirt, sides=8, square=0.7)
    m.box((0.52, 0.09, 0.33), (0, 0.85, 0), "#ffd23f", bevel=0.02)
    m.loft([((0, 1.32, 0), 0.08, 0.08), ((0, 1.42, 0), 0.08, 0.08)], skin, sides=6)
    m.loft([((0, 1.36, 0.01), 0.13, 0.12), ((0, 1.44, 0.01), 0.195, 0.185), ((0, 1.6, 0.01), 0.205, 0.195), ((0, 1.74, 0), 0.15, 0.15)], skin, sides=10, square=0.8)
    m.loft([((0, 1.42, -0.09), 0.17, 0.09), ((0, 1.6, -0.08), 0.22, 0.14), ((0, 1.7, -0.02), 0.225, 0.21), ((0, 1.82, -0.02), 0.14, 0.14)], hair, sides=8, square=0.8)
    # cap with a bill
    m.loft([((0, 1.695, -0.01), 0.255, 0.25), ((0, 1.79, -0.01), 0.24, 0.235), ((0, 1.9, -0.02), 0.14, 0.14)], "#ff5b8a", sides=10, square=0.85)
    m.box((0.3, 0.035, 0.18), (0, 1.71, 0.28), "#c2185b", rot=(0.12, 0, 0), bevel=0.012)
    for s in (-1, 1):
        m.box((0.055, 0.075, 0.03), (s * 0.085, 1.57, 0.197), BLACK, bevel=0.01)
        m.box((0.05, 0.03, 0.02), (s * 0.13, 1.5, 0.185), "#e88f7a")
    m.box((0.12, 0.028, 0.02), (0, 1.475, 0.197), "#b5584a")
    # backpack with a bone badge
    m.box((0.34, 0.4, 0.16), (0, 1.1, -0.22), "#f2a93b", bevel=0.04)
    m.box((0.16, 0.05, 0.02), (0, 1.12, -0.305), WHITE)
    for sx in (-0.08, 0.08):
        for dy in (-0.025, 0.025):
            m.blob(0.032, (sx, 1.12 + dy, -0.305), WHITE, scale=(1, 1, 0.5))
    arm = Model("player_arm")
    arm.loft([((0, 0.03, 0), 0.075, 0.085), ((0, -0.08, 0), 0.088, 0.095), ((0, -0.24, 0), 0.075, 0.08), ((0, -0.42, 0), 0.055, 0.06)], lambda c, n: shirt if c.y > -0.2 else skin, sides=6)
    arm.blob(0.072, (0, -0.46, 0.01), skin)
    lg = Model("player_leg")
    lg.loft([((0, 0.02, 0), 0.105, 0.115), ((0, -0.35, 0), 0.085, 0.095), ((0, -0.64, 0), 0.075, 0.085)], lambda c, n: pants if c.y > -0.45 else "#2b3d50", sides=6)
    lg.box((0.17, 0.12, 0.27), (0, -0.72, 0.04), shoe, bevel=0.03)
    lg.box((0.18, 0.035, 0.28), (0, -0.763, 0.04), WHITE)
    return [m, arm, lg]


# ---------------------------------------------------------------- park
WOOD, WOOD2, WOOD3 = "#a8794a", "#9b6d40", "#6b4a2b"


def leafy(rng, base, light, dark):
    def pick(c, n):
        k = rng.uniform(0.92, 1.08)
        return (light if n.y > 0.45 else dark if n.y < -0.35 else base), k
    return pick


def trees():
    out = []
    for idx, (base, light, dark) in enumerate([("#2f7d32", "#3f9a45", "#24642a"), ("#3d8b37", "#55a844", "#2f7030")]):
        for v in range(2):
            rng = random.Random(40 + idx * 10 + v)
            m = Model(f"tree_{idx}_{v}")
            bark = lambda c, n: ("#6b4526", 0.85 + 0.3 * abs(n.x))
            lean = rng.uniform(-0.12, 0.12)
            m.loft([((0, 0, 0), 0.42, 0.42), ((0, 0.25, 0), 0.27, 0.27), ((lean * 0.5, 1.4, 0), 0.21, 0.21), ((lean, 2.7, 0), 0.17, 0.17)], bark, sides=7)
            for a in (0.4, 2.5, 4.6):
                m.loft([((0, 1.75, 0), 0.1, 0.1), ((math.cos(a) * 0.8, 2.6, math.sin(a) * 0.8), 0.06, 0.06)], bark, sides=5)
            leaf = leafy(rng, base, light, dark)
            m.blob(1.25, (lean, 3.35, 0), leaf, scale=(1.05, 0.8, 1.05), sub=2, rough=0.06, rng=rng)
            for i in range(5):
                a = i / 5 * math.tau + v
                m.blob(rng.uniform(0.72, 0.92), (math.cos(a) * 0.98, rng.uniform(2.85, 3.3), math.sin(a) * 0.98), leaf, scale=(1, 0.78, 1), rough=0.09, rng=rng)
            m.blob(0.85, (lean, 4.25, 0.1), leaf, scale=(1.05, 0.75, 1.05), rough=0.08, rng=rng)
            out.append(m)
    return out


def dog_houses():
    out = []
    for i, c in enumerate(["#d94f3d", "#3e7cc4", "#f2c14e", "#2fa36b", "#9b59b6", "#e67e22"]):
        m = Model(f"dog_house_{i}")
        m.box((2.3, 0.08, 2.3), (0, 0.04, 0), "#b08860")
        m.box((1.5, 0.05, 1.3), (0, 0.1, 0.25), "#ff9fb8", bevel=0.02)  # cushion
        for k in range(5):
            y = 0.2 + k * 0.25
            shade = 1.0 if k % 2 else 0.86
            col = lambda p, n, s=shade, c=c: (c, s)
            m.box((2.2, 0.254, 0.12), (0, y, 1.05), col)
            for s in (-1, 1):
                m.box((0.12, 0.254, 2.1), (s * 1.05, y, 0), col)
                m.box((0.46, 0.254, 0.12), (s * 0.87, y, -1.05), col)  # front, left and right of the doorway
        m.prism([(-1.1, 1.32), (1.1, 1.32), (0, 2.08)], 0.1, (0, 0, 1.05), c)
        m.prism([(-1.1, 1.32), (1.1, 1.32), (0, 2.08)], 0.1, (0, 0, -1.05), c)
        for s in (-1, 1):  # door trim
            m.box((0.1, 1.3, 0.18), (s * 0.63, 0.72, -1.06), WHITE)
        m.box((1.36, 0.12, 0.2), (0, 1.38, -1.06), WHITE)
        m.box((0.42, 0.09, 0.05), (0, 1.66, -1.12), WHITE)  # bone sign
        for sx in (-0.2, 0.2):
            for dy in (-0.045, 0.045):
                m.blob(0.062, (sx, 1.66 + dy, -1.12), WHITE, scale=(1, 1, 0.5))
        ang = math.atan2(0.76, 1.1)
        for s in (-1, 1):
            for k in range(4):  # overlapping shingle rows
                t = (k + 0.5) / 4
                m.box((0.4, 0.09, 2.6), (s * (1.3 - t * 1.3), 1.27 + t * 0.9 + 0.02, 0), ("#5a3b26", 1.15 if k % 2 else 0.95), rot=(0, 0, -s * ang))
        m.box((0.2, 0.12, 2.66), (0, 2.2, 0), "#4a2f1d", bevel=0.03)
        out.append(m)
    b = Model("bowl")
    b.loft([((0, 0, 0), 0.24, 0.24), ((0, 0.13, 0), 0.19, 0.19)], "#e8483f", sides=10)
    b.loft([((0, 0.12, 0), 0.15, 0.15), ((0, 0.16, 0), 0.1, 0.1)], "#8a5a33", sides=8)
    return out + [b]


def picnic_table():
    m = Model("picnic_table")
    for k in range(4):
        m.box((2.6, 0.1, 0.26), (0, 0.81, -0.42 + k * 0.28), (WOOD, 1.08 if k % 2 else 0.94), bevel=0.015)
    for s in (-1, 1):
        for k in (0, 1):
            m.box((2.6, 0.08, 0.2), (0, 0.46, s * (0.85 + k * 0.22)), (WOOD2, 1.08 if k else 0.94), bevel=0.012)
    for sx in (-1, 1):
        for s in (-1, 1):
            m.box((0.1, 0.95, 0.12), (sx * 0.95, 0.38, s * 0.55), WOOD3, rot=(s * -0.62, 0, 0))
        m.box((0.1, 0.1, 2.2), (sx * 0.95, 0.38, 0), WOOD3)
        m.box((0.1, 0.1, 1.0), (sx * 0.95, 0.72, 0), WOOD3)
    # a slice of picnic: cloth, plate and apple, kept to one end so a dog can stand on top
    m.box((0.7, 0.012, 1.0), (-0.85, 0.868, 0), "#ffffff")
    for k in range(3):
        m.box((0.12, 0.014, 1.0), (-1.1 + k * 0.25, 0.869, 0), "#e8483f")
    m.blob(0.08, (-0.85, 0.94, 0.2), "#d9342b")
    return m


def agility():
    out = []
    m = Model("aframe")
    half, peak = 3.5, 1.6
    ang, ln = math.atan2(peak, half), math.hypot(half, peak)
    for s, c in ((-1, "#e0603a"), (1, "#f2c14e")):
        rot = (0, 0, -s * ang)
        m.box((ln, 0.1, 1.3), (s * half / 2, peak / 2, 0), c, rot=rot)
        for z in (-0.62, 0.62):
            m.box((ln, 0.14, 0.08), (s * half / 2, peak / 2 + 0.02, z), WHITE, rot=rot)
        for k in range(8):  # cleats to climb
            t = (k + 0.7) / 8.2
            m.box((0.07, 0.05, 1.14), (s * half * (1 - t), peak * t + 0.07, 0), ("#ffffff", 0.9), rot=rot)
        for z in (-0.5, 0.5):
            m.box((0.1, 1.15, 0.1), (s * 1.0, 0.56, z), "#5b6470")
    m.box((0.22, 0.12, 1.34), (0, peak + 0.02, 0), "#3e7cc4", bevel=0.03)
    out.append(m)

    m = Model("dog_walk")
    h = 1.2
    m.box((5, 0.12, 0.9), (0, h, 0), "#3e7cc4")
    a, ln = math.atan2(h, 3), math.hypot(3, h)
    for s in (-1, 1):
        m.box((ln, 0.12, 0.9), (s * 4, h / 2, 0), "#f2c14e", rot=(0, 0, -s * a))
        for k in range(6):
            t = (k + 0.7) / 6.4
            m.box((0.07, 0.05, 0.86), (s * (5.5 - 3 * t), h * t + 0.08, 0), WHITE, rot=(0, 0, -s * a))
        for sz in (-1, 1):
            m.box((0.1, 1.25, 0.1), (s * 2.2, 0.58, sz * 0.38), "#5b6470", rot=(sz * -0.12, 0, 0))
        m.box((0.08, 0.08, 0.8), (s * 2.2, 0.4, 0), "#5b6470")
    for z in (-0.42, 0.42):
        m.box((5, 0.05, 0.05), (0, h + 0.075, z), WHITE)
    out.append(m)

    for i, (c, d) in enumerate((("#7d4cc2", "#a57ae0"), ("#2fa36b", "#7fd6a8"), ("#e0603a", "#f7a37f"))):
        m = Model(f"tunnel_{i}")
        n, sides = 10, 10
        # one closed shell: outside ribs, then back along the inside, so both faces show
        stations = []
        for k in range(n + 1):
            x = -2.5 + 5 * k / n
            stations.append((x, 0.84 if k % 2 == 0 else 0.76))
        prof = stations + [(x, 0.68) for x, _ in reversed(stations)]
        loops = []
        for x, r in prof:
            loops.append([m.bm.verts.new((x, 0.76 + r * math.cos((q + 0.5) / sides * math.tau), r * math.sin((q + 0.5) / sides * math.tau))) for q in range(sides)])
        faces = []
        for j in range(len(loops)):
            l0, l1 = loops[j], loops[(j + 1) % len(loops)]
            for q in range(sides):
                faces.append((m.bm.faces.new((l0[q], l0[(q + 1) % sides], l1[(q + 1) % sides], l1[q])), j))
        m._finish([f for f, _ in faces], c)
        for f, j in faces:
            stripe = c if (j // 2) % 2 == 0 else d
            f[m.col] = lin(stripe) if j < n else lin(WHITE) if j in (n, len(loops) - 1) else lin(c, 0.55)
        for x in (-1.6, 1.6):  # sand bags hold it down
            for s in (-1, 1):
                m.box((0.4, 0.2, 0.3), (x, 0.1, s * 0.86), "#d9b870", bevel=0.05)
        out.append(m)

    m = Model("jump")
    for s in (-1, 1):
        m.box((0.1, 1.05, 0.1), (0, 0.52, s * 0.85), WHITE, bevel=0.015)
        m.box((0.45, 0.08, 0.14), (0, 0.04, s * 0.85), "#3e7cc4")
        m.prism([(-0.28, 0), (0.28, 0), (0.0, 0.7)], 0.05, (0, 0.1, s * 0.92), "#3e7cc4")
        m.blob(0.08, (0, 1.08, s * 0.85), "#f2c14e")
    for k in range(5):
        m.box((0.075, 0.075, 0.32), (0, 0.55, -0.64 + k * 0.32), WHITE if k % 2 else "#e0603a")
    out.append(m)

    m = Model("weave_pole")
    m.box((0.5, 0.05, 0.12), (0, 0.025, 0), "#5b6470")
    for k in range(5):
        m.loft([((0, 0.03 + k * 0.23, 0), 0.05, 0.05), ((0, 0.26 + k * 0.23, 0), 0.05, 0.05)], WHITE if k % 2 else "#3e7cc4", sides=6)
    out.append(m)

    m = Model("pause_table")
    m.box((1.4, 0.12, 1.4), (0, 0.54, 0), "#3e7cc4", bevel=0.03)
    m.box((1.2, 0.02, 1.2), (0, 0.6, 0), "#6aa3e0")
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.box((0.12, 0.5, 0.12), (sx * 0.55, 0.25, sz * 0.55), WHITE)
    out.append(m)
    return out


def trampoline():
    m = Model("trampoline_frame")
    half = 5
    for s in (-1, 1):
        for k in range(6):
            w = (half * 2 + 1) / 6
            c = "#2f6fd6" if k % 2 else "#4a8af0"
            p = -half - 0.5 + w * (k + 0.5)
            m.box((w - 0.04, 0.12, 0.6), (p, 0.06, s * (half + 0.25)), c, bevel=0.03)
            q = -half + half * 2 / 6 * (k + 0.5)
            m.box((0.6, 0.12, half * 2 / 6 - 0.04), (s * (half + 0.25), 0.06, q), c, bevel=0.03)
        for k in range(20):  # springs between pad and frame
            q = -half + 0.25 + k * 0.5
            m.box((0.07, 0.03, 0.3), (q, 0.09, s * (half - 0.14)), "#c9d2da")
            m.box((0.3, 0.03, 0.07), (s * (half - 0.14), 0.09, q), "#c9d2da")
    # a star in the middle to aim for
    star = []
    for k in range(10):
        r = 1.3 if k % 2 == 0 else 0.6
        star.append((math.sin(k / 10 * math.tau) * r, math.cos(k / 10 * math.tau) * r))
    m.prism(star, 0.02, (0, 0.09, 0), "#ffd23f", rot=(math.pi / 2, 0, 0))
    return [m]


def waterside():
    out = []
    rng = random.Random(5)
    m = Model("rock")
    m.blob(0.5, (0, 0.18, 0), lambda c, n: ("#8a8f96", 1.12 if n.y > 0.4 else 0.85), scale=(1, 0.7, 0.8), rough=0.14, rng=rng)
    m.blob(0.26, (0.45, 0.08, 0.25), lambda c, n: ("#7a8087", 1.1 if n.y > 0.4 else 0.85), scale=(1, 0.7, 1), rough=0.14, rng=rng)
    out.append(m)
    m = Model("reeds")
    for k in range(7):
        x, z, h = rng.uniform(-0.3, 0.3), rng.uniform(-0.25, 0.25), rng.uniform(0.9, 1.5)
        tip = (x + rng.uniform(-0.2, 0.2), h, z + rng.uniform(-0.1, 0.1))
        m.loft([((x, 0, z), 0.045, 0.045), (tip, 0.02, 0.02)], ("#4f7f2a", rng.uniform(0.85, 1.25)), sides=4)
        if k % 3 == 0:
            m.loft([((tip[0], h - 0.06, tip[2]), 0.05, 0.05), ((tip[0], h + 0.2, tip[2]), 0.045, 0.045)], "#7a4a24", sides=6)
    out.append(m)
    m = Model("sandcastle")
    sand = "#d9b870"
    m.box((1.0, 0.3, 1.0), (0, 0.15, 0), sand, bevel=0.04, taper=0.9)
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.loft([((sx * 0.38, 0, sz * 0.38), 0.17, 0.17), ((sx * 0.38, 0.5, sz * 0.38), 0.13, 0.13)], sand, sides=8)
            m.loft([((sx * 0.38, 0.5, sz * 0.38), 0.17, 0.17), ((sx * 0.38, 0.72, sz * 0.38), 0.01, 0.01)], "#c9a45a", sides=8)
    m.loft([((0, 0.3, 0), 0.24, 0.24), ((0, 0.75, 0), 0.19, 0.19)], sand, sides=8)
    m.box((0.02, 0.4, 0.02), (0, 0.95, 0), WOOD3)
    m.prism([(0, 0), (0.24, 0.08), (0, 0.16)], 0.02, (0.01, 0.98, 0), "#e8483f")
    m.box((0.2, 0.24, 0.05), (0, 0.13, 0.48), "#8f7436")
    out.append(m)
    m = Model("beach_ball")
    def stripes(c, n):
        k = int((math.atan2(c.z, c.x) / math.tau + 1) * 6) % 6
        return ["#e8483f", "#ffffff", "#ffd23f", "#ffffff", "#3e7cc4", "#ffffff"][k]
    m.blob(0.35, (0, 0.35, 0), lambda c, n: stripes(c, n), sub=2)
    out.append(m)
    return out


def bits():
    out = []
    m = Model("log")
    m.loft([((-1.5, 0.25, 0), 0.27, 0.27), ((-0.5, 0.24, 0.02), 0.24, 0.24), ((0.6, 0.25, 0), 0.25, 0.25), ((1.5, 0.25, 0), 0.23, 0.23)], lambda c, n: "#d9b27c" if abs(n.x) > 0.9 else ("#7a5230", 0.9 + 0.25 * max(0, n.y)), sides=9)
    m.loft([((0.7, 0.3, 0.1), 0.08, 0.08), ((0.95, 0.42, 0.42), 0.06, 0.06)], "#7a5230", sides=6)
    m.blob(0.2, (-0.8, 0.44, 0.02), "#5fa548", scale=(1.4, 0.3, 0.8))
    out.append(m)
    for i, c in enumerate(("#ffffff", "#f4d03f", "#e86fa0")):
        m = Model(f"flower_{i}")
        for k, (x, z, h) in enumerate(((0, 0, 0.3), (0.2, 0.12, 0.22), (-0.14, 0.17, 0.25))):
            m.box((0.03, h, 0.03), (x, h / 2, z), "#3f7a2e")
            for q in range(4):
                a = q / 4 * math.tau + k
                m.box((0.09, 0.04, 0.07), (x + math.cos(a) * 0.06, h, z + math.sin(a) * 0.06), c, rot=(0, -a, 0))
            m.box((0.06, 0.06, 0.06), (x, h + 0.015, z), "#f2a93b" if i != 1 else "#8a5a33")
        out.append(m)
    m = Model("fountain")
    m.loft([((0, 0, 0), 0.42, 0.42), ((0, 0.12, 0), 0.36, 0.36), ((0, 0.16, 0), 0.2, 0.2), ((0, 0.8, 0), 0.18, 0.18), ((0, 0.86, 0), 0.38, 0.38), ((0, 1.02, 0), 0.4, 0.4)], ("#9aa4ad", 1.0), sides=10)
    m.loft([((0, 1.0, 0), 0.33, 0.33), ((0, 1.035, 0), 0.32, 0.32)], "#4a9ee0", sides=10)
    m.loft([((0, 1.0, -0.25), 0.04, 0.04), ((0, 1.25, -0.22), 0.04, 0.04), ((0, 1.3, -0.08), 0.035, 0.035)], "#5b6470", sides=6)
    out.append(m)
    m = Model("fence")  # one 4 m section with its left post
    cream, cap = "#e8e0cf", "#d8cfbb"
    m.box((0.24, 1.2, 0.24), (-2, 0.6, 0), cap, bevel=0.02)
    m.prism([(-0.16, 0), (0.16, 0), (0, 0.16)], 0.32, (-2, 1.2, 0), cream)
    for y in (0.42, 0.9):
        m.box((4, 0.14, 0.08), (0, y, 0), cream)
    for k in range(7):
        x = -1.5 + k * 0.5
        m.prism([(-0.09, 0.12), (0.09, 0.12), (0.09, 1.0), (0, 1.12), (-0.09, 1.0)], 0.05, (x, 0, 0.06), (cream, 1.0 if k % 2 else 0.94))
    out.append(m)
    rng = random.Random(9)
    m = Model("hedge")  # one 6 m section
    leaf = leafy(rng, "#2a6b2e", "#378038", "#1f5424")
    m.box((6.1, 1.5, 2.4), (0, 0.75, 0), leaf, bevel=0.2)
    for k in range(4):
        m.blob(rng.uniform(0.95, 1.15), (-2.25 + k * 1.5, rng.uniform(1.4, 1.7), rng.uniform(-0.3, 0.3)), leaf, scale=(1, 0.8, 1.15), rough=0.08, rng=rng)
    out.append(m)
    m = Model("plank")  # white: the game tints each board
    m.box((3, 0.09, 0.62), (0, 0.255, 0), WHITE)
    for s in (-1, 1):
        m.box((0.16, 0.22, 0.72), (s * 1.38, 0.11, 0), (WHITE, 0.55))
    out.append(m)
    m = Model("boardwalk_post")
    m.box((0.18, 1.1, 0.18), (0, 0.55, 0), WOOD3, bevel=0.02)
    m.box((0.24, 0.07, 0.24), (0, 1.12, 0), WOOD2, bevel=0.02)
    m.loft([((0, 0.9, 0), 0.12, 0.12), ((0, 0.98, 0), 0.12, 0.12)], "#e8e0cf", sides=8)
    out.append(m)
    return out


# ---------------------------------------------------------------- build and export
def export(collection, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in collection.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_normals=False,
                              export_texcoords=False, export_materials="NONE", export_animations=False, export_skins=False, export_morph=False)


def save_blend(path):
    """Saves the open file without the folder names of the machine it was built on."""
    bpy.context.preferences.filepaths.save_version = 0
    with tempfile.TemporaryDirectory() as folder:
        raw = os.path.join(folder, "pet-every-dog.blend")
        bpy.ops.wm.save_as_mainfile(filepath=raw, compress=False)
        with open(raw, "rb") as f:
            data = f.read()
    where = raw.encode()
    data = data.replace(where, b"pet-every-dog.blend".ljust(len(where), b"\0")).replace(folder.encode(), bytes(len(folder.encode())))
    home = os.path.expanduser("~").encode() + b"\0"
    data = data.replace(home, bytes(len(home)))
    with open(path, "wb") as f, gzip.GzipFile(filename="", mode="wb", fileobj=f, mtime=0) as z:  # Blender opens gzip files
        z.write(data)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dogs = bpy.data.collections.new("Dogs")
    park = bpy.data.collections.new("Park")
    for c in (dogs, park):
        bpy.context.scene.collection.children.link(c)

    row = 0
    for b in json.load(open(os.path.join(ROOT, "src", "breeds.json"))):
        for vi, colors in enumerate(b["colors"]):
            for k, m in enumerate(dog_parts(b, colors, f"{b['id']}_{vi}")):
                m.finish(dogs, (k * 1.5, row * 1.8, 0))  # rows of parts, laid out for editing
            row += 1
    for k, m in enumerate(dog_extras()):
        m.finish(dogs, (k * 1.5, row * 1.8, 0))

    models = player_parts() + trees() + dog_houses() + [picnic_table()] + agility() + trampoline() + waterside() + bits()
    for k, m in enumerate(models):
        m.finish(park, (-14 - (k % 6) * 13, (k // 6) * 13, 0))

    os.makedirs(os.path.join(ROOT, "public", "models"), exist_ok=True)
    os.makedirs(os.path.join(ROOT, "art"), exist_ok=True)
    export(dogs, os.path.join(ROOT, "public", "models", "dogs.glb"))
    export(park, os.path.join(ROOT, "public", "models", "park.glb"))
    save_blend(os.path.join(ROOT, "art", "pet-every-dog.blend"))
    for c in (dogs, park):
        print(c.name, len(c.objects), "models", sum(len(o.data.polygons) for o in c.objects), "triangles")


main()
