// Electron starts native initialization after this ESM entry settles. Keep the runtime in its
// own chunk so its lazy CLI and owned-serve dependencies never import an awaiting entry.
const { launchHandoff } = await import("./desktop-main")
if (launchHandoff) await launchHandoff

export {}
