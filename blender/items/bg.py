"""assets/ui/bg.png: 1600x900 B&W floating platforms and spikes, perspective camera. No character, no logo."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
import bpy, common
from common import box, cone
from mathutils import Vector
common.reset(); random.seed(7)
plats = [(-9, 4, 2.0, 6, 1.4, 5), (-2, 0, 1.0, 7, 1.0, 5), (6, 6, 3.2, 5, 1.2, 5), (12, 14, 4.2, 4, 1.0, 4),
         (-12, 16, 5.5, 5, 1.2, 4), (1, 22, 6.0, 7, 1.2, 6), (-6, 30, 3.5, 6, 1.0, 5), (9, 30, 7.0, 5, 1.0, 5), (16, 22, 0.5, 4, 0.8, 4)]
for (x, y, z, sx, sz, sy) in plats:
    box((x, y, z), (sx, sy, sz), bevel=0.12)
    for k in range(random.choice((1, 2, 3))):
        cone((x + random.uniform(-sx / 2 + .5, sx / 2 - .5), y + random.uniform(-sy / 2 + .5, sy / 2 - .5), z + sz / 2 + 0.45), 0.4, 0.01, 0.9, 'z') if random.random() < 0.45 else None
for (x, y, z, s) in ((-5, 10, 8, 1.2), (4, 14, 9, 1.0), (-14, 8, 8.5, 1.4), (15, 8, 6, 1.0), (-1, 36, 10, 1.6), (0, 8, 4.5, 0.8)):
    box((x, y, z), (s, s, s), (20, 30, 15), 0.1)
sc = common._setup(900, 4.0)
sc.render.resolution_x = 1600; sc.render.resolution_y = 900
sc.render.film_transparent = False
w = sc.world; w.use_nodes = True
b = w.node_tree.nodes["Background"]; b.inputs["Color"].default_value = (1, 1, 1, 1); b.inputs["Strength"].default_value = 1.0
bpy.ops.object.camera_add(location=(2, -18, 9))
cam = bpy.context.object; sc.camera = cam
cam.rotation_euler = (Vector((2, 12, 4.5)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.lens = 28; cam.data.clip_end = 500
sc.render.filepath = os.path.abspath(sys.argv[-1])
bpy.ops.render.render(write_still=True)
