"""Render all items: /home/claude/wt-t15/blender/items/build.py [id ...]
Writes raw renders to blender/out_raw/, then crop.py makes the final assets."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import common, models
raw = os.path.join(os.path.dirname(__file__), '..', 'out_raw')
os.makedirs(raw, exist_ok=True)
ids = [a for a in sys.argv[1:] if not a.startswith('-')] or list(models.MODELS)
for i in ids:
    for suffix, res, line in (('', 512, 4.0), ('-s', 256, 3.0 if i.startswith('proj-') else 6.0)):
        common.reset(); models.MODELS[i](); common.render(os.path.abspath(os.path.join(raw, i + suffix + '.png')), res, line)
    print('rendered', i, flush=True)
