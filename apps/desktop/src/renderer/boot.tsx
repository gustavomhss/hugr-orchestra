// This entry sorts first, so its import of the app would load app-shell's optional `window.api` before the desktop's
// own declaration and that one would lose; referencing it here keeps the desktop's typing in force.
/// <reference path="./env.d.ts" />
async function boot() {
  if (new URLSearchParams(location.search).has("splash")) {
    const [{ render }, { CometSplash }] = await Promise.all([import("solid-js/web"), import("./splash/comet-splash")])
    render(() => <CometSplash />, document.getElementById("splash")!)
    // Paint the first splash frame before loading the app. A minimized window may never run animation frames.
    await new Promise((start) => {
      requestAnimationFrame(() => setTimeout(start))
      setTimeout(start, 200)
    })
  }
  await import("./index")
}

void boot()
