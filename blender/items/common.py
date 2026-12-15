"""Shared Blender helpers for the OvO B&W item art: flat white shapes, thick black Freestyle outlines."""
import bpy, math, os
from mathutils import Vector, Euler

_mats = {}
def _mat(name, col):
    if name in _mats and _mats[name].name in bpy.data.materials:
        return _mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*col, 1); em.inputs["Strength"].default_value = 1.0
    nt.links.new(em.outputs[0], out.inputs[0])
    _mats[name] = m
    return m

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()

def _fin(o, blk, bevel):
    o.data.materials.append(_mat("Blk", (0, 0, 0)) if blk else _mat("Wht", (1, 1, 1)))
    if bevel:
        md = o.modifiers.new("bev", "BEVEL"); md.width = bevel; md.segments = 2
    bpy.ops.object.shade_smooth()
    return o

def _rot(r):
    return tuple(math.radians(v) for v in r)

AXROT = {'x': (0, 90, 0), 'y': (90, 0, 0), 'z': (0, 0, 0)}

def box(loc, size, rot=(0, 0, 0), bevel=0.05, blk=False):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=_rot(rot))
    o = bpy.context.object; o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    return _fin(o, blk, min(bevel, min(size) * 0.45))

def cyl(loc, r, d, ax='x', rot=None, bevel=0.03, blk=False, verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, location=loc, rotation=_rot(rot or AXROT[ax]), vertices=verts)
    return _fin(bpy.context.object, blk, min(bevel, r * 0.4, d * 0.4))

def cone(loc, r1, r2, d, ax='x', rot=None, blk=False):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=d, location=loc, rotation=_rot(rot or AXROT[ax]), vertices=24)
    return _fin(bpy.context.object, blk, 0)

def sph(loc, r, sc=(1, 1, 1), blk=False):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=24, ring_count=14)
    o = bpy.context.object; o.scale = sc
    bpy.ops.object.transform_apply(scale=True)
    return _fin(o, blk, 0)

def tor(loc, R, r, ax='x', rot=None, blk=False):
    rr = {'x': (0, 90, 0), 'y': (90, 0, 0), 'z': (0, 0, 0)}[ax]
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=loc, rotation=_rot(rot or rr), major_segments=28, minor_segments=10)
    return _fin(bpy.context.object, blk, 0)

def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']

def _setup(res, line):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 16; sc.cycles.device = 'CPU'
    try: sc.cycles.use_denoising = False
    except Exception: pass
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.use_freestyle = True
    sc.render.line_thickness_mode = 'ABSOLUTE'; sc.render.line_thickness = line
    vl = sc.view_layers[0]; vl.use_freestyle = True
    fs = vl.freestyle_settings
    ls = fs.linesets[0] if fs.linesets else fs.linesets.new("L")
    ls.select_by_visibility = True; ls.select_by_edge_types = True
    ls.select_silhouette = True; ls.select_border = True; ls.select_crease = True
    if ls.linestyle is None: ls.linestyle = bpy.data.linestyles.new("LS")
    ls.linestyle.color = (0, 0, 0); ls.linestyle.thickness = line
    fs.crease_angle = math.radians(140)
    return sc

def frame(cam_dir=(2.6, -4.6, 2.0), margin=1.12):
    """Add an ortho 3/4 camera auto-fitted to the bounds of all meshes."""
    sc = bpy.context.scene
    pts = []
    for o in mesh_objects():
        for c in o.bound_box:
            pts.append(o.matrix_world @ Vector(c))
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (lo + hi) / 2
    d = Vector(cam_dir)
    bpy.ops.object.camera_add(location=ctr + d * 3)
    cam = bpy.context.object; sc.camera = cam
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type = 'ORTHO'; cam.data.clip_end = 200
    bpy.context.view_layer.update()
    inv = cam.matrix_world.inverted()
    q = [inv @ p for p in pts]
    minx, maxx = min(p.x for p in q), max(p.x for p in q)
    miny, maxy = min(p.y for p in q), max(p.y for p in q)
    cam.location += cam.matrix_world.to_quaternion() @ Vector(((minx + maxx) / 2, (miny + maxy) / 2, 0))
    cam.data.ortho_scale = max(maxx - minx, maxy - miny) * margin

def render(path, res=512, line=5.0, cam_dir=(2.6, -4.6, 2.0)):
    sc = _setup(res, line)
    frame(cam_dir)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
