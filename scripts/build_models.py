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


def make_mat(name, base_color, roughness=0.6, metallic=0.0, use_vcol=True, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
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


def add_uv_and_ao(obj):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    uv_layer = bm.loops.layers.uv.verify()
    col_layer = bm.loops.layers.color.verify()

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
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

            # Vertical gradient + subtle normal AO
            h = (v.z - min_z) / span_z
            ao = 0.68 + 0.32 * h
            ao *= 0.88 + 0.12 * max(0.0, n.z * 0.5 + 0.5)
            ao = max(0.45, min(1.0, ao))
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


def create_sculpted_box(name, size, location=(0, 0, 0), rotation=(0, 0, 0), bevel=0.015, segments=2, mat=None, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, affect="EDGES", clamp_overlap=True)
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


def create_tapered_limb(name, r_top, r_bot, length, segments=12, z_offset=0.0, mat=None, parent=None, cap_spheres=True):
    bm = bmesh.new()
    rings = 6
    verts_rings = []
    for i in range(rings + 1):
        t = i / rings
        z = z_offset - t * length
        # Slight anatomical muscle curve
        bulge = 1.0 + 0.08 * math.sin(t * math.pi)
        r = (r_top * (1.0 - t) + r_bot * t) * bulge
        ring = []
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments
            v = bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z))
            ring.append(v)
        verts_rings.append(ring)

    for i in range(rings):
        r0 = verts_rings[i]
        r1 = verts_rings[i + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    # Top and bottom caps
    top_c = bm.verts.new((0, 0, z_offset + (r_top * 0.35 if cap_spheres else 0.0)))
    bot_c = bm.verts.new((0, 0, z_offset - length - (r_bot * 0.35 if cap_spheres else 0.0)))
    for s in range(segments):
        sn = (s + 1) % segments
        bm.faces.new((verts_rings[0][sn], verts_rings[0][s], top_c))
        bm.faces.new((verts_rings[-1][s], verts_rings[-1][sn], bot_c))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    add_uv_and_ao(obj)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if parent:
        obj.parent = parent
    return obj


def create_ellipsoid(name, radii, location=(0, 0, 0), rotation=(0, 0, 0), u_seg=16, v_seg=12, mat=None, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0)
    for v in bm.verts:
        v.co.x *= radii[0]
        v.co.y *= radii[1]
        v.co.z *= radii[2]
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

    # Materials matching Jian Loca's visual identity (stylized PBR, clean color blocking)
    mat_skin = make_mat("Skin", (0.76, 0.56, 0.42), roughness=0.68)
    mat_hair = make_mat("Hair", (0.06, 0.055, 0.055), roughness=0.72)
    mat_glasses = make_mat("GlassesFrame", (0.04, 0.04, 0.045), roughness=0.25, metallic=0.1)
    mat_lens = make_mat("GlassesLens", (0.72, 0.80, 0.86), roughness=0.08, metallic=0.15, alpha=0.45)
    mat_eye_white = make_mat("EyeWhite", (0.94, 0.94, 0.92), roughness=0.3, use_vcol=False)
    mat_pupil = make_mat("Pupil", (0.08, 0.06, 0.05), roughness=0.2, use_vcol=False)
    mat_jacket = make_mat("CharcoalOliveJacket", (0.21, 0.24, 0.19), roughness=0.82)
    mat_shirt = make_mat("Undershirt", (0.86, 0.85, 0.81), roughness=0.85)
    mat_trousers = make_mat("DarkTrousers", (0.12, 0.13, 0.15), roughness=0.84)
    mat_sneaker_upper = make_mat("SneakerUpper", (0.18, 0.19, 0.22), roughness=0.72)
    mat_sneaker_sole = make_mat("SneakerSole", (0.88, 0.87, 0.84), roughness=0.65)
    mat_watch_band = make_mat("WatchBand", (0.14, 0.14, 0.15), roughness=0.45, metallic=0.4)
    mat_watch_face = make_mat("WatchFace", (0.06, 0.09, 0.11), roughness=0.15, metallic=0.6)
    mat_watch_bezel = make_mat("WatchBezel", (0.72, 0.74, 0.76), roughness=0.25, metallic=0.85)
    mat_backpack = make_mat("Backpack", (0.09, 0.095, 0.105), roughness=0.80)
    mat_buckle = make_mat("BackpackBuckle", (0.55, 0.56, 0.58), roughness=0.35, metallic=0.75)

    # Note: Blender Z-up -> glTF Y-up (+Y in Blender becomes -Z forward in Three.js, so facing -Y in Blender = facing +Z in Three.js)
    # We'll orient Jian Loca facing -Y in Blender so in Three.js forward is +Z!
    root = create_empty("JianLoca_Root", (0, 0, 0))

    # Hips at z = 0.94m (total height ~1.78m)
    hips = create_empty("hips", (0, 0, 0.94), parent=root)
    create_sculpted_box("pelvis_mesh", (0.30, 0.19, 0.15), (0, 0, 0.0), bevel=0.04, mat=mat_trousers, parent=hips)

    # Spine & Chest
    spine = create_empty("spine", (0, 0, 0.08), parent=hips)
    chest = create_empty("chest", (0, 0, 0.22), parent=spine)

    # Torso undershirt core
    create_sculpted_box("undershirt_mesh", (0.31, 0.19, 0.42), (0, -0.01, 0.05), bevel=0.045, mat=mat_shirt, parent=chest)
    # Charcoal/olive open-front jacket panels (left, right, back, collar)
    create_sculpted_box("jacket_back", (0.35, 0.16, 0.45), (0, 0.04, 0.05), bevel=0.045, mat=mat_jacket, parent=chest)
    create_sculpted_box("jacket_front_L", (0.12, 0.12, 0.45), (0.12, -0.05, 0.05), bevel=0.03, mat=mat_jacket, parent=chest)
    create_sculpted_box("jacket_front_R", (0.12, 0.12, 0.45), (-0.12, -0.05, 0.05), bevel=0.03, mat=mat_jacket, parent=chest)
    create_sculpted_box("jacket_collar", (0.24, 0.18, 0.07), (0, 0.02, 0.27), bevel=0.02, mat=mat_jacket, parent=chest)

    # Backpack attached to chest
    backpack = create_empty("backpack", (0, 0.15, 0.04), parent=chest)
    create_sculpted_box("backpack_main", (0.31, 0.15, 0.42), (0, 0.04, 0.02), bevel=0.045, mat=mat_backpack, parent=backpack)
    create_sculpted_box("backpack_pocket", (0.25, 0.06, 0.20), (0, 0.11, -0.06), bevel=0.025, mat=mat_backpack, parent=backpack)
    create_sculpted_box("backpack_zipper", (0.22, 0.015, 0.015), (0, 0.14, 0.02), bevel=0.004, mat=mat_buckle, parent=backpack)
    # Twin shoulder straps wrapping over front of shoulders (as seen in reference photo!)
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_sculpted_box(f"strap_top_{suffix}", (0.055, 0.24, 0.028), (side_sign * 0.125, -0.02, 0.26), bevel=0.008, mat=mat_backpack, parent=chest)
        create_sculpted_box(f"strap_front_{suffix}", (0.055, 0.028, 0.36), (side_sign * 0.125, -0.115, 0.09), bevel=0.008, mat=mat_backpack, parent=chest)
        create_sculpted_box(f"strap_buckle_{suffix}", (0.06, 0.034, 0.026), (side_sign * 0.125, -0.12, -0.02), bevel=0.005, mat=mat_buckle, parent=chest)

    # Neck & Head
    neck = create_empty("neck", (0, 0, 0.28), parent=chest)
    create_tapered_limb("neck_mesh", 0.052, 0.058, 0.10, segments=10, z_offset=0.08, mat=mat_skin, parent=neck)

    head = create_empty("head", (0, -0.01, 0.10), parent=neck)
    # Stylized head proportions
    create_ellipsoid("head_cranium", (0.105, 0.112, 0.126), (0, 0, 0.11), u_seg=18, v_seg=14, mat=mat_skin, parent=head)
    # Ears
    create_ellipsoid("ear_L", (0.018, 0.024, 0.032), (0.103, 0.005, 0.105), mat=mat_skin, parent=head)
    create_ellipsoid("ear_R", (0.018, 0.024, 0.032), (-0.103, 0.005, 0.105), mat=mat_skin, parent=head)
    # Nose
    create_sculpted_box("nose", (0.024, 0.032, 0.032), (0, -0.112, 0.098), bevel=0.008, mat=mat_skin, parent=head)

    # Eyes (facing -Y)
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        create_ellipsoid(f"eye_white_{suffix}", (0.018, 0.010, 0.012), (side_sign * 0.038, -0.104, 0.122), u_seg=10, v_seg=8, mat=mat_eye_white, parent=head)
        create_ellipsoid(f"pupil_{suffix}", (0.009, 0.006, 0.009), (side_sign * 0.038, -0.111, 0.122), u_seg=10, v_seg=8, mat=mat_pupil, parent=head)
        # Expressive dark eyebrows
        create_sculpted_box(f"eyebrow_{suffix}", (0.042, 0.014, 0.012), (side_sign * 0.040, -0.107, 0.148), rotation=(0, 0, side_sign * -0.08), bevel=0.004, mat=mat_hair, parent=head)

    # Distinct dark mustache (key visual trait from reference photo!)
    create_sculpted_box("mustache_center", (0.056, 0.018, 0.014), (0, -0.112, 0.068), bevel=0.005, mat=mat_hair, parent=head)
    create_sculpted_box("mustache_L", (0.028, 0.016, 0.012), (0.030, -0.108, 0.065), rotation=(0, 0.22, -0.25), bevel=0.004, mat=mat_hair, parent=head)
    create_sculpted_box("mustache_R", (0.028, 0.016, 0.012), (-0.030, -0.108, 0.065), rotation=(0, -0.22, 0.25), bevel=0.004, mat=mat_hair, parent=head)

    # Black rectangular glasses (distinct thick rectangular rims + bridge + temple arms)
    glasses_z = 0.120
    glasses_y = -0.118
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        cx = side_sign * 0.044
        # Top, bottom, inner, outer rectangular rim bars
        create_sculpted_box(f"glasses_top_{suffix}", (0.062, 0.010, 0.008), (cx, glasses_y, glasses_z + 0.020), bevel=0.002, mat=mat_glasses, parent=head)
        create_sculpted_box(f"glasses_bot_{suffix}", (0.060, 0.010, 0.008), (cx, glasses_y, glasses_z - 0.020), bevel=0.002, mat=mat_glasses, parent=head)
        create_sculpted_box(f"glasses_in_{suffix}", (0.008, 0.010, 0.044), (cx - side_sign * 0.028, glasses_y, glasses_z), bevel=0.002, mat=mat_glasses, parent=head)
        create_sculpted_box(f"glasses_out_{suffix}", (0.008, 0.010, 0.044), (cx + side_sign * 0.028, glasses_y, glasses_z), bevel=0.002, mat=mat_glasses, parent=head)
        # Subtle glass lens
        create_sculpted_box(f"glasses_lens_{suffix}", (0.052, 0.003, 0.034), (cx, glasses_y + 0.001, glasses_z), bevel=0.001, mat=mat_lens, parent=head)
        # Temple arm extending back to ear
        create_sculpted_box(f"glasses_arm_{suffix}", (0.007, 0.125, 0.009), (side_sign * 0.088, -0.056, glasses_z + 0.006), rotation=(0, 0, side_sign * -0.14), bevel=0.002, mat=mat_glasses, parent=head)
    # Nose bridge
    create_sculpted_box("glasses_bridge", (0.026, 0.010, 0.008), (0, glasses_y, glasses_z + 0.012), bevel=0.002, mat=mat_glasses, parent=head)

    # Dark straight hair with forward fringe (matching reference photo!)
    create_ellipsoid("hair_cap", (0.114, 0.120, 0.095), (0, 0.010, 0.165), u_seg=18, v_seg=12, mat=mat_hair, parent=head)
    create_sculpted_box("hair_back", (0.205, 0.085, 0.140), (0, 0.075, 0.125), bevel=0.032, mat=mat_hair, parent=head)
    create_sculpted_box("hair_side_L", (0.032, 0.110, 0.110), (0.098, 0.022, 0.145), bevel=0.012, mat=mat_hair, parent=head)
    create_sculpted_box("hair_side_R", (0.032, 0.110, 0.110), (-0.098, 0.022, 0.145), bevel=0.012, mat=mat_hair, parent=head)
    # Forward straight fringe locks across forehead
    fringe_offsets = [
        (-0.075, -0.095, 0.178, 0.036, 0.065, 0.18),
        (-0.042, -0.106, 0.175, 0.038, 0.070, 0.12),
        (-0.006, -0.110, 0.173, 0.040, 0.072, 0.08),
        (0.032, -0.107, 0.175, 0.038, 0.068, 0.12),
        (0.068, -0.096, 0.178, 0.036, 0.064, 0.18),
    ]
    for idx, (fx, fy, fz, fw, fh, tilt) in enumerate(fringe_offsets):
        create_sculpted_box(
            f"hair_fringe_{idx}",
            (fw, 0.028, fh),
            (fx, fy, fz),
            rotation=(tilt, 0, -fx * 1.4),
            bevel=0.008,
            mat=mat_hair,
            parent=head,
        )

    # Arms (charcoal/olive jacket rolled sleeves + exposed skin forearms + wristwatch on left wrist)
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        shoulder = create_empty(f"shoulder_{suffix}", (side_sign * 0.21, 0.0, 0.22), parent=chest)
        upper_arm = create_empty(f"upperArm_{suffix}", (0, 0, 0), parent=shoulder)
        # Jacket upper sleeve
        create_tapered_limb(f"sleeve_upper_{suffix}", 0.060, 0.052, 0.27, segments=12, z_offset=0.0, mat=mat_jacket, parent=upper_arm)
        # Rolled sleeve cuff at elbow
        create_tapered_limb(f"sleeve_cuff_{suffix}", 0.056, 0.056, 0.045, segments=12, z_offset=-0.245, mat=mat_jacket, parent=upper_arm, cap_spheres=False)

        forearm = create_empty(f"forearm_{suffix}", (0, 0, -0.28), parent=upper_arm)
        # Exposed skin forearm below rolled sleeve
        create_tapered_limb(f"forearm_mesh_{suffix}", 0.043, 0.034, 0.25, segments=12, z_offset=0.0, mat=mat_skin, parent=forearm)

        # Wristwatch on left wrist!
        if suffix == "L":
            create_tapered_limb("wristwatch_band", 0.039, 0.039, 0.024, segments=14, z_offset=-0.205, mat=mat_watch_band, parent=forearm, cap_spheres=False)
            create_sculpted_box("wristwatch_case", (0.028, 0.030, 0.028), (0.028, -0.015, -0.217), bevel=0.005, mat=mat_watch_bezel, parent=forearm)
            create_sculpted_box("wristwatch_face", (0.010, 0.022, 0.022), (0.039, -0.015, -0.217), bevel=0.002, mat=mat_watch_face, parent=forearm)

        hand = create_empty(f"hand_{suffix}", (0, 0, -0.26), parent=forearm)
        create_sculpted_box(f"hand_palm_{suffix}", (0.048, 0.072, 0.088), (0, -0.006, -0.042), bevel=0.014, mat=mat_skin, parent=hand)
        create_sculpted_box(f"hand_thumb_{suffix}", (0.024, 0.026, 0.048), (-side_sign * 0.028, -0.032, -0.028), rotation=(0.35, 0, 0), bevel=0.008, mat=mat_skin, parent=hand)

    # Legs (dark trousers + sneakers, grounded at z = 0)
    for side_sign, suffix in [(1, "L"), (-1, "R")]:
        hip_joint = create_empty(f"hip_{suffix}", (side_sign * 0.095, 0.0, -0.04), parent=hips)
        thigh = create_empty(f"thigh_{suffix}", (0, 0, 0), parent=hip_joint)
        create_tapered_limb(f"thigh_mesh_{suffix}", 0.080, 0.064, 0.42, segments=12, z_offset=0.0, mat=mat_trousers, parent=thigh)

        shin = create_empty(f"shin_{suffix}", (0, 0, -0.42), parent=thigh)
        create_tapered_limb(f"shin_mesh_{suffix}", 0.060, 0.046, 0.40, segments=12, z_offset=0.0, mat=mat_trousers, parent=shin)

        foot = create_empty(f"foot_{suffix}", (0, 0, -0.40), parent=shin)
        # Sneaker upper + crisp white sole grounded at z = 0 (hips=0.94 - 0.04 - 0.42 - 0.40 = 0.08)
        create_sculpted_box(f"sneaker_upper_{suffix}", (0.096, 0.225, 0.056), (0, -0.042, -0.034), bevel=0.018, mat=mat_sneaker_upper, parent=foot)
        create_sculpted_box(f"sneaker_sole_{suffix}", (0.104, 0.240, 0.028), (0, -0.044, -0.066), bevel=0.008, mat=mat_sneaker_sole, parent=foot)

    # Export Jian Loca GLB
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


def build_construction_props():
    clear_scene()

    mat_steel = make_textured_mat("RustedSteel", "rusted_steel_albedo.jpg", roughness=0.62, metallic=0.65, uv_scale=1.5)
    mat_concrete = make_textured_mat("WeatheredConcrete", "concrete_albedo.jpg", roughness=0.88, metallic=0.0, uv_scale=1.5)
    mat_wood = make_textured_mat("ScaffoldWood", "wood_plank_albedo.jpg", roughness=0.84, metallic=0.0, uv_scale=1.2)
    mat_hazard = make_textured_mat("HazardPlate", "hazard_stripe_albedo.jpg", roughness=0.55, metallic=0.35, uv_scale=1.0)
    mat_lamp = make_mat("FloodlightLamp", (1.0, 0.92, 0.75), roughness=0.2, use_vcol=False, emission=(1.0, 0.88, 0.65), emission_strength=2.2)

    # 1. Steel I-Beam Girder (4m long, 0.4m high, 0.3m wide, grounded at z=0)
    girder = create_empty("Prop_IBeam", (0, 0, 0))
    create_sculpted_box("ibeam_bot", (4.0, 0.34, 0.06), (0, 0, 0.03), bevel=0.008, mat=mat_steel, parent=girder)
    create_sculpted_box("ibeam_top", (4.0, 0.34, 0.06), (0, 0, 0.37), bevel=0.008, mat=mat_steel, parent=girder)
    create_sculpted_box("ibeam_web", (3.96, 0.08, 0.30), (0, 0, 0.20), bevel=0.006, mat=mat_steel, parent=girder)

    # 2. Concrete Jersey Barrier (2.2m wide, 0.9m tall, grounded at z=0)
    barrier = create_empty("Prop_JerseyBarrier", (0, 3.0, 0))
    create_sculpted_box("barrier_base", (2.2, 0.62, 0.26), (0, 0, 0.13), bevel=0.025, mat=mat_concrete, parent=barrier)
    create_sculpted_box("barrier_mid", (2.16, 0.38, 0.36), (0, 0, 0.42), bevel=0.025, mat=mat_concrete, parent=barrier)
    create_sculpted_box("barrier_top", (2.14, 0.24, 0.32), (0, 0, 0.74), bevel=0.02, mat=mat_concrete, parent=barrier)
    create_sculpted_box("barrier_hazard", (1.8, 0.26, 0.14), (0, 0, 0.76), bevel=0.006, mat=mat_hazard, parent=barrier)

    # 3. Wooden Construction Crate / Pallet Stack (1.2m x 1.2m x 1.0m, grounded at z=0)
    crate = create_empty("Prop_WoodCrate", (4.0, 0, 0))
    create_sculpted_box("crate_body", (1.16, 1.16, 0.96), (0, 0, 0.48), bevel=0.02, mat=mat_wood, parent=crate)
    for cz in [0.06, 0.90]:
        create_sculpted_box(f"crate_trim_{cz}", (1.22, 1.22, 0.08), (0, 0, cz), bevel=0.01, mat=mat_steel, parent=crate)

    # 4. Industrial Floodlight Tower (3.8m tall, grounded at z=0)
    tower = create_empty("Prop_Floodlight", (4.0, 3.0, 0))
    create_sculpted_box("tower_base", (0.70, 0.70, 0.18), (0, 0, 0.09), bevel=0.02, mat=mat_hazard, parent=tower)
    create_sculpted_box("tower_pole", (0.12, 0.12, 3.40), (0, 0, 1.88), bevel=0.012, mat=mat_steel, parent=tower)
    create_sculpted_box("tower_head", (0.56, 0.24, 0.34), (0, -0.06, 3.62), rotation=(0.25, 0, 0), bevel=0.015, mat=mat_steel, parent=tower)
    create_sculpted_box("tower_lamp", (0.46, 0.04, 0.24), (0, -0.18, 3.60), rotation=(0.25, 0, 0), bevel=0.006, mat=mat_lamp, parent=tower)

    out_path = os.path.join(MODELS_DIR, "construction_props.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_lights=False,
        export_yup=True,
        export_image_format="WEBP",
        export_image_quality=85,
    )
    print(f"Exported {out_path}")


if __name__ == "__main__":
    build_jian_loca()
    build_construction_props()
