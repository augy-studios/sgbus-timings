// What is liquid glass here (docs/liquid-glass-spec.md): the Edge Tray, the map's bars and
// buttons, the trip and offline bars, the dropdowns and the windows. Cards are content, so plain.

import { startGlass, bindQuality, getQuality, onQuality } from "./glass-page.js";

const root = document.documentElement;

bindQuality();

// A window is shaped once it has been opened, not all of them at load.
function lensOpened(el) {
  if (!el.classList.contains("modal-backdrop") || el.classList.contains("hidden")) return;
  const modal = el.querySelector(":scope > .modal");
  if (!modal || modal.classList.contains("lensed")) return;
  modal.classList.add("lensed");
  const nudge = document.createElement("i"); // the lens looks again when elements change
  document.body.append(nudge);
  nudge.remove();
}
new MutationObserver((changes) => changes.forEach((c) => lensOpened(c.target)))
  .observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });

startGlass({
  lens: [
    ".glass-btn:not(.appIconBtn)",
    ".tray-tab",
    ".mapTop",
    ".mapSheet",
    ".mapRouteBar",
    ".mapSaveSheet",
    ".tripBar",
    ".offline-notice",
    "#acList",
    ".panelModal .acList",
    ".glanceMenu",
    ".modal-backdrop:not(.docked) > .modal.lensed:not(.recapModal):not(.celebrate)",
  ],
  // High contrast and the Material look have solid surfaces, whatever Graphics says.
  chosen: {
    get: () => (root.dataset.contrast === "more" || root.dataset.look === "material" ? "low" : getQuality()),
    on: (changed) => {
      onQuality(changed);
      new MutationObserver(changed).observe(root, { attributeFilter: ["data-contrast", "data-look"] });
    },
  },
});

document.querySelectorAll(".modal-backdrop").forEach(lensOpened);
