/* OvO Client - auto-updating loader (custom mod version).
 * Paste this small file into OvO Mod Hub's "+ Add Mod" box instead of the big one
 * if you want the newest version every time. Needs internet. */
(function () {
  if (window.OvOMods) return;
  fetch('https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/custom-mod/ovo-client.js?t=' + Date.now())
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
    .then(function (code) { (0, eval)(code); })
    .catch(function (e) { console.error("[OvO Client] could not download:", e); });
})();
