// Example mod: a small FPS counter in the corner of the screen.
// Copy this file to start your own mod, then add it to mods/mods.json.
OvOMods.register({
  id: 'fps-counter',
  name: 'FPS Counter',
  description: 'Shows frames per second in a corner of the screen.',
  author: 'OvO Mod Loader',
  version: '1.0.0',

  settings: {
    corner: { type: 'select', label: 'Corner', default: 'top-right',
      options: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] },
    color: { type: 'color', label: 'Text color', default: '#7cff8a' },
    size: { type: 'slider', label: 'Text size', default: 14, min: 10, max: 32 }
  },

  onEnable(ctx) {
    const box = document.createElement('div');
    box.style.cssText =
      'position:fixed;z-index:2147483640;padding:3px 7px;border-radius:6px;' +
      'background:rgba(0,0,0,.55);font:600 14px ui-monospace,Consolas,monospace;pointer-events:none';
    ctx.addElement(box); // removed for you when the mod is turned off
    ctx.box = box;
    ctx.frames = 0;
    ctx.elapsed = 0;
    box.textContent = '-- FPS';
    this.applyStyle(ctx);
  },

  onTick(ctx, dt) {
    ctx.frames++;
    ctx.elapsed += dt;
    if (ctx.elapsed >= 0.5) {
      ctx.box.textContent = Math.round(ctx.frames / ctx.elapsed) + ' FPS';
      ctx.frames = 0;
      ctx.elapsed = 0;
    }
  },

  onSettingChange(ctx) {
    this.applyStyle(ctx);
  },

  applyStyle(ctx) {
    const s = ctx.box.style;
    const corner = ctx.get('corner');
    s.top = corner.startsWith('top') ? '8px' : '';
    s.bottom = corner.startsWith('bottom') ? '8px' : '';
    s.left = corner.endsWith('left') ? '8px' : '';
    s.right = corner.endsWith('right') ? '8px' : '';
    s.color = ctx.get('color');
    s.fontSize = ctx.get('size') + 'px';
  }
});
