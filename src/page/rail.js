/** @prose
 * # The rail's place
 *
 * Inline, straight after the rail and before the page paints. So the rail's open folders and its
 * scroll come back on the first frame, instead of jumping after it. If the current file is out of
 * view, it's scrolled to the middle. The rail saves its state as the page is left.
 */
(() => {
  /** @type {HTMLElement | null} */
  const rail = document.querySelector(".rail");
  if (!rail) return;
  try {
    /** @type {unknown} */
    const saved = JSON.parse(sessionStorage.getItem("prose:rail") || "null");
    if (
      saved &&
      typeof saved === "object" &&
      "open" in saved &&
      Array.isArray(saved.open) &&
      "scroll" in saved &&
      typeof saved.scroll === "number"
    ) {
      /** @type {NodeListOf<HTMLDetailsElement>} */
      const folders = rail.querySelectorAll("details[data-folder]");
      for (const d of folders) {
        if (saved.open.includes(d.dataset.folder)) d.open = true;
      }
      rail.scrollTop = saved.scroll;
    }
  } catch {
    // Blocked storage, or a saved rail that isn't JSON, leaves the rail as the page draws it.
  }
  // Set by hand, since `scrollIntoView` would also move where the keyboard's Tab starts from.
  const current = rail.querySelector("[aria-current]");
  if (current) {
    const r = current.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) {
      rail.scrollTop +=
        r.top + r.height / 2 - rail.getBoundingClientRect().top - rail.clientHeight / 2;
    }
  }
  addEventListener("pagehide", () => {
    try {
      /** @type {NodeListOf<HTMLDetailsElement>} */
      const opened = rail.querySelectorAll("details[data-folder][open]");
      const open = [...opened].map((d) => d.dataset.folder);
      sessionStorage.setItem("prose:rail", JSON.stringify({ open, scroll: rail.scrollTop }));
    } catch {
      // Storage the browser blocks forgets the rail, and the next page draws it afresh.
    }
  });
})();
