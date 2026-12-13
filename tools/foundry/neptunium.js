// Neptunium's module id, shared by the other tools. The id also names Neptunium's document flags (`flags.<id>`) and
// hooks (`<id>.importComplete`), so they are all built from it here. Load this file before the others;
// HbmPipeline does.
globalThis.HbmNeptunium = (() => {
  const id = "plutonium";
  /** Neptunium's public API, or an error when it isn't active. */
  function api() {
    const a = game.modules.get(id)?.api;
    if (!a) throw new Error("Neptunium is not active");
    return a;
  }
  return { id, api, flags: doc => doc?.flags?.[id], importHook: `${id}.importComplete` };
})();
