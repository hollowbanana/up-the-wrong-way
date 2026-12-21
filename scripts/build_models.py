import bpy
import bmesh
import math
import os
import shutil
from mathutils import Vector, Euler

WORKSPACE = "/workspace"
MODELS_DIR = os.path.join(WORKSPACE, "assets", "models")
TEX_DIR = os.path.join(WORKSPACE, "assets", "textures")
os.makedirs(MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    name,
    base_color,
    roughness=0.6,
    metallic=0.0,
    use_vcol=True,
    ao_strength=0.42,
    emission=None,
    emission_strength=0.0,
    alpha=1.0,
    coat_weight=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat_weight > 0.0:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = 0.25
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_textured_mat(name, tex_filename, roughness=0.75, metallic=0.0, uv_scale=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    src = os.path.join(TEX_DIR, tex_filename)
    tmp_path = os.path.join("/tmp", tex_filename)
    if os.path.exists(src):
        shutil.copy2(src, tmp_path)
        img = bpy.data.images.load(tmp_path, check_existing=True)
        img.pack()
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        if uv_scale != 1.0:
            coord = nt.nodes.new("ShaderNodeTexCoord")
            mapping = nt.nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
            nt.links.new(coord.outputs["UV"], mapping.inputs["Vector"])
            nt.links.new(mapping.outputs["Vector"], tex_node.inputs["Vector"])
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (0.45, 0.45, 0.45, 1.0)

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_uv_and_ao(obj, top_ao=1.0, bot_ao=0.74):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    uv_layer = bm.loops.layers.uv.verify()
    col_layer = bm.loops.layers.color.verify()

    zs = [v.co.z for v in bm.verts]
    min_z, max_z = (min(zs), max(zs)) if zs else (0.0, 1.0)
    span_z = max(max_z - min_z, 1e-4)

    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            v = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (v.x * 0.5 + 0.5, v.y * 0.5 + 0.5)
            elif ax >= ay:
                loop[uv_layer].uv = (v.y * 0.5 + 0.5, v.z * 0.5 + 0.5)
            else:
                loop[uv_layer].uv = (v.x * 0.5 + 0.5, v.z * 0.5 + 0.5)

            h = (v.z - min_z) / span_z
            ao = bot_ao + (top_ao - bot_ao) * h
            # Soft directional rim/cavity modulation from normal
            ao *= 0.88 + 0.12 * max(0.0, n.z * 0.5 + 0.5)
            ao = max(0.55, min(1.0, ao))
            loop[col_layer] = (ao, ao, ao, 1.0)

    bm.to_mesh(mesh)
    bm.free()
    mesh.color_attributes.active_color_index = 0
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes[0].name = "Col"


def create_empty(name, location=(0, 0, 0), parent=None):
    empty = bpy.data.objects.new(name, None)
    empty.location = location
    bpy.context.collection.objects.link(empty)
    if parent:
        empty.parent = parent
    return empty


def create_sculpted_box(
    name,
    size,
    location=(0, 0, 0),
    rotation=(0, 0, 0),
    bevel=0.015,
    segments=2,
    mat=None,
    parent=None,
    taper_top=(1.0, 1.0),
    taper_bot=(1.0, 1.0),
):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        if v.co.z > 0:
            v.co.x *= size[0] * taper_top[0]
            v.co.y *= size[1] * taper_top[1]
        else:
            v.co.x *= size[0] * taper_bot[0]
            v.co.y *= size[1] * taper_bot[1]
        v.co.z *= size[2]
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=bm.edges[:],
            offset=bevel,
            segments=segments,
            affect="EDGES",
            clamp_overlap=True,
        )
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-4)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    add_uv_and_ao(obj)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if parent:
        obj.parent = parent
    return obj


def create_lofted_tube(
    name,
    profile,
    segments=16,
    location=(0, 0, 0),
    rotation=(0, 0, 0),
    mat=None,
    parent=None,
    cap_top=True,
    cap_bot=True,
    cap_round=0.35,
):
    """
    Creates a smooth anatomically-lofted mesh from a list of rings:
    profile = [(z, rx, ry, ox, oy), ...] ordered from top to bottom (or bottom to top).
    Mesh vertices are centered cleanly around local origin if location != (0,0,0).
    """
    bm = bmesh.new()
    verts_rings = []
    for z, rx, ry, ox, oy in profile:
        ring = []
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments
            v = bm.verts.new((ox + math.cos(ang) * rx, oy + math.sin(ang) * ry, z))
            ring.append(v)
        verts_rings.append(ring)

    for i in range(len(verts_rings) - 1):
        r0 = verts_rings[i]
        r1 = verts_rings[i + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_top:
        z0, rx0, ry0, ox0, oy0 = profile[0]
        dz = math.copysign(min(rx0, ry0) * cap_round, profile[0][0] - profile[-1][0])
        top_c = bm.verts.new((ox0, oy0, z0 + dz))
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((verts_rings[0][sn], verts_rings[0][s], top_c))

    if cap_bot:
        z1, rx1, ry1, ox1, oy1 = profile[-1]
        dz = math.copysign(min(rx1, ry1) * cap_round, profile[-1][0] - profile[0][0])
        bot_c = bm.verts.new((ox1, oy1, z1 + dz))
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((verts_rings[-1][s], verts_rings[-1][sn], bot_c))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    add_uv_and_ao(obj)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if parent:
        obj.parent = parent
    return obj


def create_ellipsoid(
    name,
    radii,
    location=(0, 0, 0),
    rotation=(0, 0, 0),
    u_seg=18,
    v_seg=14,
    mat=None,
    parent=None,
    jaw_taper=0.0,
):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        if jaw_taper > 0.0 and z < 0.0:
            # Subtle anatomical taper toward chin/jawline
            t = min(1.0, -z)
            x *= 1.0 - jaw_taper * t * 0.42
            # Push chin slightly forward (-Y in Blender)
            if y < 0.0:
                y *= 1.0 - jaw_taper * t * 0.14
            else:
                y *= 1.0 - jaw_taper * t * 0.30
        v.co.x = x * radii[0]
        v.co.y = y * radii[1]
        v.co.z = z * radii[2]
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    add_uv_and_ao(obj)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if parent:
        obj.parent = parent
    return obj


def build_jian_loca():
    clear_scene()

    # Materials matching Jian Loca's visual identity with realistic PBR roughness/coat/AO
    mat_skin = make_mat("Skin", (0.74, 0.54, 0.41), roughness=0.62, ao_strength=0.38)
    mat_lip = make_mat("Lips", (0.58, 0.37, 0.31), roughness=0.55, ao_strength=0.25)
    mat_hair = make_mat("Hair", (0.055, 0.05, 0.052), roughness=0.64, ao_strength=0.32, coat_weight=0.15)
    mat_glasses = make_mat("GlassesFrame", (0.035, 0.035, 0.04), roughness=0.22, metallic=0.12, ao_strength=0.2)
    mat_lens = make_mat("GlassesLens", (0.76, 0.84, 0.90), roughness=0.06, metallic=0.15, alpha=0.34, use_vcol=False)
    mat_eye_white = make_mat("EyeWhite", (0.93, 0.92, 0.90), roughness=0.28, use_vcol=False)
    mat_pupil = make_mat("Pupil", (0.07, 0.055, 0.045), roughness=0.18, use_vcol=False)
    mat_jacket = make_mat("CharcoalOliveJacket", (0.20, 0.235, 0.185), roughness=0.84, ao_strength=0.48)
    mat_jacket_trim = make_mat("JacketTrim", (0.15, 0.175, 0.14), roughness=0.80, ao_strength=0.42)
    mat_shirt = make_mat("Undershirt", (0.84, 0.83, 0.79), roughness=0.88, ao_strength=0.40)
    mat_belt = make_mat("Belt", (0.09, 0.085, 0.08), roughness=0.52, ao_strength=0.35)
    mat_trousers = make_mat("DarkTrousers", (0.115, 0.125, 0.145), roughness=0.86, ao_strength=0.48)
    mat_sneaker_upper = make_mat("SneakerUpper", (0.16, 0.175, 0.205), roughness=0.74, ao_strength=0.45)
    mat_sneaker_accent = make_mat("SneakerAccent", (0.28, 0.30, 0.33), roughness=0.66, ao_strength=0.35)
    mat_sneaker_sole = make_mat("SneakerSole", (0.87, 0.86, 0.83), roughness=0.68, ao_strength=0.35)
    mat_watch_band = make_mat("WatchBand", (0.12, 0.125, 0.135), roughness=0.42, metallic=0.35, ao_strength=0.3)
    mat_watch_face = make_mat("WatchFace", (0.05, 0.08, 0.10), roughness=0.12, metallic=0.55, use_vcol=False)
    mat_watch_bezel = make_mat("WatchBezel", (0.74, 0.76, 0.78), roughness=0.22, metallic=0.88, ao_strength=0.2)
    mat_backpack = make_mat("Backpack", (0.095, 0.10, 0.11), roughness=0.82, ao_strength=0.48)
    mat_buckle = make_mat("BackpackBuckle", (0.58, 0.60, 0.62), roughness=0.32, metallic=0.78, ao_strength=0.25)

    # Facing -Y in Blender -> facing +Z in Three.js (Y-up export)
    # Total height ~1.78m, realistic athletic-average adult male proportions (1:7.3 head ratio)
    root = create_empty("JianLoca_Root", (0, 0, 0))

    # -------------------------------------------------------------------------
    # HIPS & PELVIS (z = 0.92m)
    # -------------------------------------------------------------------------
    hips = create_empty("hips", (0, 0, 0.92), parent=root)
    # Anatomically contoured pelvis/hip block (no waist gap!)
    create_lofted_tube(
        "pelvis_mesh",
        profile=[
            (0.11, 0.148, 0.102, 0.0, 0.0),
            (0.05, 0.158, 0.108, 0.0, 0.004),
            (-0.02, 0.162, 0.110, 0.0, 0.008),
            (-0.09, 0.145, 0.098, 0.0, 0.004),
        ],
        segments=16,
        mat=mat_trousers,
        parent=hips,
        cap_round=0.25,
    )
    # Subtle belt & buckle at waist
    create_lofted_tube(
        "waist_belt",
        profile=[
            (0.018, 0.154, 0.106, 0.0, 0.0),
            (-0.018, 0.156, 0.108, 0.0, 0.0),
        ],
        segments=16,
        location=(0, 0, 0.095),
        mat=mat_belt,
        parent=hips,
        cap_top=False,
        cap_bot=False,
    )
    create_sculpted_box("belt_buckle", (0.044, 0.014, 0.036), (0, -0.108, 0.095), bevel=0.004, mat=mat_buckle, parent=hips)

    # -------------------------------------------------------------------------
    # SPINE & CHEST (anatomically tapered torso + charcoal/olive open jacket)
    # -------------------------------------------------------------------------
    spine = create_empty("spine", (0, 0, 0.09), parent=hips)
    # Lower torso bridge (eliminates any waist gap when leaning or hanging!)
    create_lofted_tube(
        "waist_undershirt",
        profile=[
            (0.16, 0.156, 0.106, 0.0, -0.004),
            (0.08, 0.146, 0.100, 0.0, -0.002),
            (-0.01, 0.148, 0.102, 0.0, 0.0),
        ],
        segments=16,
        mat=mat_shirt,
        parent=spine,
        cap_round=0.18,
    )

    chest = create_empty("chest", (0, 0, 0.19), parent=spine)

    # Anatomical undershirt torso (ribcage broadening to shoulders)
    create_lofted_tube(
        "undershirt_mesh",
        profile=[
            (0.25, 0.165, 0.102, 0.0, -0.002),
            (0.18, 0.178, 0.112, 0.0, -0.008),
            (0.07, 0.164, 0.108, 0.0, -0.008),
            (-0.06, 0.150, 0.102, 0.0, -0.004),
            (-0.18, 0.148, 0.100, 0.0, -0.002),
        ],
        segments=18,
        mat=mat_shirt,
        parent=chest,
        cap_round=0.22,
    )

    # Charcoal/olive open-front jacket: contoured back, shoulder yoke, left/right front panels, collar & lapels
    create_lofted_tube(
        "jacket_back_shell",
        profile=[
            (0.255, 0.182, 0.095, 0.0, 0.024),
            (0.17, 0.196, 0.105, 0.0, 0.026),
            (0.04, 0.180, 0.102, 0.0, 0.024),
            (-0.10, 0.172, 0.100, 0.0, 0.022),
            (-0.21, 0.176, 0.102, 0.0, 0.024),
        ],
        segments=16,
        mat=mat_jacket,
        parent=chest,
        cap_round=0.18,
    )
    # Sculpted open-front jacket panels (tapered, natural cloth drape)
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_sculpted_box(
            f"jacket_front_{suffix}",
            (0.118, 0.115, 0.455),
            (side_sign * 0.122, -0.052, 0.02),
            rotation=(0.0, 0.0, side_sign * -0.06),
            bevel=0.028,
            segments=3,
            mat=mat_jacket,
            parent=chest,
            taper_top=(1.04, 0.96),
            taper_bot=(0.98, 1.02),
        )
        # Front lapel fold & chest pocket detail
        create_sculpted_box(
            f"jacket_lapel_{suffix}",
            (0.042, 0.026, 0.18),
            (side_sign * 0.082, -0.106, 0.155),
            rotation=(0.06, side_sign * -0.14, side_sign * -0.18),
            bevel=0.008,
            mat=mat_jacket_trim,
            parent=chest,
        )
        create_sculpted_box(
            f"jacket_pocket_{suffix}",
            (0.068, 0.016, 0.064),
            (side_sign * 0.128, -0.108, 0.065),
            bevel=0.005,
            mat=mat_jacket_trim,
            parent=chest,
        )

    # Contoured standing/folded jacket collar wrapping around neck base
    create_lofted_tube(
        "jacket_collar",
        profile=[
            (0.042, 0.095, 0.088, 0.0, 0.010),
            (0.008, 0.106, 0.096, 0.0, 0.012),
            (-0.026, 0.122, 0.105, 0.0, 0.010),
        ],
        segments=16,
        location=(0, 0.008, 0.252),
        mat=mat_jacket_trim,
        parent=chest,
        cap_top=False,
        cap_bot=True,
        cap_round=0.15,
    )

    # -------------------------------------------------------------------------
    # BACKPACK (contoured urban pack with curved shoulder straps & buckles)
    # -------------------------------------------------------------------------
    backpack = create_empty("backpack", (0, 0.135, 0.03), parent=chest)
    create_sculpted_box(
        "backpack_main",
        (0.295, 0.145, 0.40),
        (0, 0.048, 0.015),
        bevel=0.046,
        segments=3,
        mat=mat_backpack,
        parent=backpack,
        taper_top=(0.90, 0.85),
        taper_bot=(1.02, 1.04),
    )
    create_sculpted_box(
        "backpack_pocket",
        (0.24, 0.062, 0.195),
        (0, 0.118, -0.065),
        bevel=0.026,
        segments=2,
        mat=mat_backpack,
        parent=backpack,
        taper_top=(0.94, 0.88),
    )
    create_sculpted_box("backpack_zipper", (0.21, 0.014, 0.014), (0, 0.148, 0.015), bevel=0.004, mat=mat_buckle, parent=backpack)
    create_sculpted_box("backpack_handle", (0.09, 0.022, 0.032), (0, 0.04, 0.22), bevel=0.008, mat=mat_backpack, parent=backpack)
    # Ergonomic shoulder straps
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_sculpted_box(
            f"strap_top_{suffix}",
            (0.052, 0.225, 0.024),
            (side_sign * 0.122, -0.005, 0.245),
            rotation=(0.08, 0, side_sign * -0.06),
            bevel=0.008,
            mat=mat_backpack,
            parent=chest,
        )
        create_sculpted_box(
            f"strap_front_{suffix}",
            (0.052, 0.024, 0.35),
            (side_sign * 0.124, -0.112, 0.075),
            rotation=(-0.03, 0, side_sign * 0.04),
            bevel=0.008,
            mat=mat_backpack,
            parent=chest,
        )
        create_sculpted_box(
            f"strap_buckle_{suffix}",
            (0.058, 0.030, 0.026),
            (side_sign * 0.126, -0.118, -0.025),
            bevel=0.005,
            mat=mat_buckle,
            parent=chest,
        )

    # -------------------------------------------------------------------------
    # NECK & HEAD (refined facial structure, glasses, mustache, forward-fringe hair)
    # -------------------------------------------------------------------------
    neck = create_empty("neck", (0, 0.0, 0.26), parent=chest)
    create_lofted_tube(
        "neck_mesh",
        profile=[
            (0.095, 0.049, 0.052, 0.0, -0.004),
            (0.045, 0.052, 0.054, 0.0, -0.002),
            (-0.010, 0.062, 0.060, 0.0, 0.002),
        ],
        segments=14,
        mat=mat_skin,
        parent=neck,
        cap_round=0.2,
    )

    head = create_empty("head", (0, -0.008, 0.092), parent=neck)
    # Sculpted cranium with tapered jawline & chin
    create_ellipsoid(
        "head_cranium",
        (0.096, 0.106, 0.122),
        (0, 0, 0.108),
        u_seg=22,
        v_seg=16,
        mat=mat_skin,
        parent=head,
        jaw_taper=0.45,
    )
    # Subtle brow ridge & cheek structure
    create_sculpted_box("brow_ridge", (0.118, 0.028, 0.018), (0, -0.092, 0.138), bevel=0.008, mat=mat_skin, parent=head)
    create_ellipsoid("chin_contour", (0.042, 0.036, 0.028), (0, -0.072, 0.018), u_seg=12, v_seg=10, mat=mat_skin, parent=head)

    # Ears with subtle angle
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_ellipsoid(
            f"ear_{suffix}",
            (0.015, 0.023, 0.031),
            (side_sign * 0.094, 0.006, 0.104),
            rotation=(0.0, side_sign * 0.14, side_sign * -0.18),
            u_seg=12,
            v_seg=10,
            mat=mat_skin,
            parent=head,
        )

    # Sculpted nose (bridge + tip)
    create_sculpted_box(
        "nose_bridge",
        (0.019, 0.026, 0.034),
        (0, -0.102, 0.100),
        rotation=(-0.18, 0, 0),
        bevel=0.007,
        mat=mat_skin,
        parent=head,
        taper_top=(0.82, 0.78),
        taper_bot=(1.15, 1.15),
    )
    create_ellipsoid("nose_tip", (0.014, 0.014, 0.011), (0, -0.112, 0.086), u_seg=10, v_seg=8, mat=mat_skin, parent=head)

    # Subtle lower lip under mustache
    create_ellipsoid("mouth_lip", (0.022, 0.010, 0.007), (0, -0.098, 0.048), u_seg=10, v_seg=8, mat=mat_lip, parent=head)

    # Eyes & expressive eyebrows
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_ellipsoid(
            f"eye_white_{suffix}",
            (0.017, 0.009, 0.011),
            (side_sign * 0.035, -0.096, 0.118),
            u_seg=12,
            v_seg=8,
            mat=mat_eye_white,
            parent=head,
        )
        create_ellipsoid(
            f"pupil_{suffix}",
            (0.0085, 0.006, 0.0085),
            (side_sign * 0.035, -0.102, 0.118),
            u_seg=10,
            v_seg=8,
            mat=mat_pupil,
            parent=head,
        )
        create_sculpted_box(
            f"eyebrow_{suffix}",
            (0.040, 0.012, 0.010),
            (side_sign * 0.037, -0.099, 0.141),
            rotation=(0, 0, side_sign * -0.08),
            bevel=0.004,
            mat=mat_hair,
            parent=head,
        )

    # Distinct dark mustache (contoured 3-segment taper)
    create_sculpted_box(
        "mustache_center",
        (0.048, 0.016, 0.013),
        (0, -0.104, 0.065),
        bevel=0.005,
        mat=mat_hair,
        parent=head,
    )
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_sculpted_box(
            f"mustache_{suffix}",
            (0.028, 0.014, 0.011),
            (side_sign * 0.026, -0.100, 0.062),
            rotation=(0.06, side_sign * 0.24, side_sign * -0.28),
            bevel=0.004,
            mat=mat_hair,
            parent=head,
            taper_top=(0.9, 0.9),
            taper_bot=(0.75, 0.8),
        )

    # Black rectangular glasses (crisp modern rectangular frames + tinted lenses + temple arms)
    glasses_z = 0.118
    glasses_y = -0.111
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        cx = side_sign * 0.041
        create_sculpted_box(f"glasses_top_{suffix}", (0.058, 0.009, 0.007), (cx, glasses_y, glasses_z + 0.018), bevel=0.002, mat=mat_glasses, parent=head)
        create_sculpted_box(f"glasses_bot_{suffix}", (0.056, 0.009, 0.0065), (cx, glasses_y, glasses_z - 0.017), bevel=0.002, mat=mat_glasses, parent=head)
        create_sculpted_box(f"glasses_in_{suffix}", (0.007, 0.009, 0.039), (cx - side_sign * 0.026, glasses_y, glasses_z), bevel=0.002, mat=mat_glasses, parent=head)
        create_sculpted_box(f"glasses_out_{suffix}", (0.007, 0.009, 0.039), (cx + side_sign * 0.026, glasses_y, glasses_z), bevel=0.002, mat=mat_glasses, parent=head)
        create_sculpted_box(f"glasses_lens_{suffix}", (0.048, 0.0025, 0.030), (cx, glasses_y + 0.001, glasses_z), bevel=0.001, mat=mat_lens, parent=head)
        create_sculpted_box(
            f"glasses_arm_{suffix}",
            (0.006, 0.118, 0.008),
            (side_sign * 0.083, -0.052, glasses_z + 0.004),
            rotation=(-0.03, 0, side_sign * -0.12),
            bevel=0.002,
            mat=mat_glasses,
            parent=head,
        )
    create_sculpted_box("glasses_bridge", (0.022, 0.009, 0.007), (0, glasses_y, glasses_z + 0.010), bevel=0.002, mat=mat_glasses, parent=head)

    # Dark straight hair with layered forward fringe
    create_ellipsoid("hair_cap", (0.105, 0.114, 0.092), (0, 0.010, 0.162), u_seg=20, v_seg=14, mat=mat_hair, parent=head)
    create_sculpted_box(
        "hair_back",
        (0.188, 0.082, 0.136),
        (0, 0.068, 0.118),
        bevel=0.034,
        segments=3,
        mat=mat_hair,
        parent=head,
        taper_top=(1.02, 0.96),
        taper_bot=(0.82, 0.72),
    )
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_sculpted_box(
            f"hair_side_{suffix}",
            (0.028, 0.102, 0.106),
            (side_sign * 0.091, 0.016, 0.140),
            bevel=0.012,
            mat=mat_hair,
            parent=head,
            taper_bot=(0.75, 0.85),
        )
        # Sideburn taper
        create_sculpted_box(
            f"hair_sideburn_{suffix}",
            (0.016, 0.026, 0.044),
            (side_sign * 0.092, -0.018, 0.102),
            bevel=0.005,
            mat=mat_hair,
            parent=head,
            taper_bot=(0.6, 0.65),
        )
    # Layered forward straight fringe locks across forehead
    fringe_locks = [
        (-0.072, -0.086, 0.172, 0.032, 0.064, 0.22),
        (-0.044, -0.098, 0.169, 0.034, 0.070, 0.15),
        (-0.014, -0.104, 0.167, 0.036, 0.072, 0.11),
        (0.018, -0.103, 0.168, 0.035, 0.070, 0.12),
        (0.048, -0.097, 0.170, 0.034, 0.066, 0.16),
        (0.074, -0.085, 0.173, 0.030, 0.060, 0.22),
    ]
    for idx, (fx, fy, fz, fw, fh, tilt) in enumerate(fringe_locks):
        create_sculpted_box(
            f"hair_fringe_{idx}",
            (fw, 0.024, fh),
            (fx, fy, fz),
            rotation=(tilt, 0, -fx * 1.45),
            bevel=0.007,
            mat=mat_hair,
            parent=head,
            taper_top=(1.05, 1.0),
            taper_bot=(0.68, 0.72),
        )

    # -------------------------------------------------------------------------
    # ARMS: Sculpted shoulder caps + rolled jacket sleeves + forearms + wristwatch + gripping hands
    # Exact joint lengths: shoulder->elbow = 0.28m, elbow->wrist = 0.25m, wrist->gripPoint = 0.06m
    # Total shoulder-to-grip reach = 0.59m
    # -------------------------------------------------------------------------
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        shoulder = create_empty(f"shoulder_{suffix}", (side_sign * 0.205, 0.0, 0.215), parent=chest)
        upper_arm = create_empty(f"upperArm_{suffix}", (0, 0, 0), parent=shoulder)

        # Rounded deltoid / shoulder cap so raising arms overhead stays seamless with no gap!
        create_ellipsoid(
            f"shoulder_cap_{suffix}",
            (0.064, 0.062, 0.064),
            (0, 0, -0.008),
            u_seg=14,
            v_seg=10,
            mat=mat_jacket,
            parent=upper_arm,
        )

        # Jacket upper sleeve (centered properly with joint origin at 0)
        create_lofted_tube(
            f"sleeve_upper_{suffix}",
            profile=[
                (0.0, 0.059, 0.057, 0.0, 0.0),
                (-0.08, 0.056, 0.054, 0.0, 0.0),
                (-0.17, 0.053, 0.051, 0.0, 0.0),
                (-0.235, 0.051, 0.049, 0.0, 0.0),
            ],
            segments=14,
            mat=mat_jacket,
            parent=upper_arm,
            cap_round=0.28,
        )

        # Rolled sleeve cuff (origin centered at cuff position -> zero pf-glb-check offset warning!)
        create_lofted_tube(
            f"sleeve_cuff_{suffix}",
            profile=[
                (0.024, 0.055, 0.054, 0.0, 0.0),
                (0.008, 0.059, 0.058, 0.0, 0.0),
                (-0.012, 0.058, 0.057, 0.0, 0.0),
                (-0.024, 0.053, 0.052, 0.0, 0.0),
            ],
            segments=14,
            location=(0, 0, -0.242),
            mat=mat_jacket_trim,
            parent=upper_arm,
            cap_round=0.18,
        )

        # Elbow joint & anatomically tapered bare forearm
        forearm = create_empty(f"forearm_{suffix}", (0, 0, -0.28), parent=upper_arm)
        create_lofted_tube(
            f"forearm_mesh_{suffix}",
            profile=[
                (0.015, 0.043, 0.041, 0.0, 0.0),
                (-0.05, 0.045, 0.042, 0.0, -0.002),
                (-0.14, 0.038, 0.035, 0.0, -0.001),
                (-0.245, 0.031, 0.026, 0.0, 0.0),
            ],
            segments=14,
            mat=mat_skin,
            parent=forearm,
            cap_round=0.25,
        )

        # Detailed wristwatch on left wrist (centered local origin -> zero orbit warnings!)
        if suffix == "L":
            create_lofted_tube(
                "wristwatch_band",
                profile=[
                    (0.012, 0.035, 0.031, 0.0, 0.0),
                    (0.0, 0.036, 0.032, 0.0, 0.0),
                    (-0.012, 0.035, 0.031, 0.0, 0.0),
                ],
                segments=16,
                location=(0, 0, -0.212),
                mat=mat_watch_band,
                parent=forearm,
                cap_top=False,
                cap_bot=False,
            )
            create_sculpted_box(
                "wristwatch_case",
                (0.024, 0.030, 0.030),
                (0.027, -0.008, -0.212),
                bevel=0.006,
                mat=mat_watch_bezel,
                parent=forearm,
            )
            create_sculpted_box(
                "wristwatch_face",
                (0.008, 0.022, 0.022),
                (0.037, -0.008, -0.212),
                bevel=0.002,
                mat=mat_watch_face,
                parent=forearm,
            )

        # Hand with sculpted palm, curled finger grip block, thumb, and exact gripPoint empty for IK!
        hand = create_empty(f"hand_{suffix}", (0, 0, -0.25), parent=forearm)
        create_sculpted_box(
            f"hand_palm_{suffix}",
            (0.036, 0.068, 0.068),
            (0, -0.004, -0.034),
            bevel=0.012,
            mat=mat_skin,
            parent=hand,
            taper_top=(0.92, 0.88),
            taper_bot=(1.04, 1.02),
        )
        # Curled fingers (ready to wrap around bars & hook ledges cleanly!)
        create_sculpted_box(
            f"hand_fingers_{suffix}",
            (0.034, 0.064, 0.052),
            (-side_sign * 0.010, -0.010, -0.082),
            rotation=(0.0, side_sign * -0.35, 0.0),
            bevel=0.011,
            mat=mat_skin,
            parent=hand,
            taper_bot=(0.82, 0.88),
        )
        # Articulated thumb
        create_sculpted_box(
            f"hand_thumb_{suffix}",
            (0.020, 0.022, 0.048),
            (-side_sign * 0.022, -0.034, -0.032),
            rotation=(0.42, side_sign * 0.18, 0),
            bevel=0.007,
            mat=mat_skin,
            parent=hand,
        )
        # Exact palm/finger grip contact center used by CharacterAnimator 2-bone IK
        create_empty(f"gripPoint_{suffix}", (0, -0.006, -0.062), parent=hand)

    # -------------------------------------------------------------------------
    # LEGS: Contoured dark trousers + detailed athletic sneakers grounded at z = 0
    # hips=0.92 -> hip=-0.04 (0.88) -> shin=-0.41 (0.47) -> foot=-0.39 (0.08) -> sole bottom at 0.00
    # -------------------------------------------------------------------------
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        hip_joint = create_empty(f"hip_{suffix}", (side_sign * 0.095, 0.0, -0.04), parent=hips)
        thigh = create_empty(f"thigh_{suffix}", (0, 0, 0), parent=hip_joint)
        create_lofted_tube(
            f"thigh_mesh_{suffix}",
            profile=[
                (0.02, 0.082, 0.084, 0.0, 0.0),
                (-0.10, 0.079, 0.082, 0.0, -0.004),
                (-0.26, 0.069, 0.071, 0.0, -0.003),
                (-0.41, 0.060, 0.061, 0.0, 0.0),
            ],
            segments=14,
            mat=mat_trousers,
            parent=thigh,
            cap_round=0.3,
        )

        shin = create_empty(f"shin_{suffix}", (0, 0, -0.41), parent=thigh)
        create_lofted_tube(
            f"shin_mesh_{suffix}",
            profile=[
                (0.02, 0.059, 0.060, 0.0, 0.0),
                (-0.11, 0.061, 0.063, 0.0, 0.006),
                (-0.26, 0.051, 0.052, 0.0, 0.003),
                (-0.37, 0.046, 0.047, 0.0, 0.0),
            ],
            segments=14,
            mat=mat_trousers,
            parent=shin,
            cap_round=0.22,
        )
        # Trouser ankle hem cuff (centered origin!)
        create_lofted_tube(
            f"trouser_cuff_{suffix}",
            profile=[
                (0.018, 0.050, 0.052, 0.0, 0.0),
                (-0.018, 0.051, 0.053, 0.0, 0.0),
            ],
            segments=14,
            location=(0, 0, -0.375),
            mat=mat_trousers,
            parent=shin,
            cap_round=0.12,
        )

        foot = create_empty(f"foot_{suffix}", (0, 0, -0.39), parent=shin)
        # Sculpted sneaker upper + heel collar + tongue + rubber midsole/outsole (bottom at z = -0.08 -> world z = 0.00)
        create_sculpted_box(
            f"sneaker_upper_{suffix}",
            (0.094, 0.225, 0.054),
            (0, -0.042, -0.032),
            bevel=0.018,
            segments=3,
            mat=mat_sneaker_upper,
            parent=foot,
            taper_top=(0.86, 0.90),
        )
        create_sculpted_box(
            f"sneaker_tongue_{suffix}",
            (0.056, 0.068, 0.024),
            (0, -0.048, -0.004),
            rotation=(-0.28, 0, 0),
            bevel=0.008,
            mat=mat_sneaker_accent,
            parent=foot,
        )
        create_sculpted_box(
            f"sneaker_heel_{suffix}",
            (0.092, 0.048, 0.048),
            (0, 0.046, -0.026),
            bevel=0.014,
            mat=mat_sneaker_accent,
            parent=foot,
        )
        create_sculpted_box(
            f"sneaker_sole_{suffix}",
            (0.102, 0.242, 0.028),
            (0, -0.044, -0.066),
            bevel=0.008,
            segments=2,
            mat=mat_sneaker_sole,
            parent=foot,
        )

    out_path = os.path.join(MODELS_DIR, "jian_loca.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_lights=False,
        export_yup=True,
        export_attributes=True,
        export_image_format="WEBP",
        export_image_quality=85,
    )
    print(f"Exported {out_path}")


if __name__ == "__main__":
    build_jian_loca()
