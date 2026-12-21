import { describe, expect, test } from "bun:test"
import { join, dirname, resolve } from "node:path"
import { existsSync, lstatSync, realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"

const dir = dirname(fileURLToPath(import.meta.url))
const root = resolve(dir, "../..")

const html = async (name: string) => Bun.file(join(dir, name)).text()

/**
 * Packaged Electron windows load renderer HTML via the privileged `oc://`
 * protocol. Root-relative asset paths like `src="/foo.js"` would resolve from
 * the protocol origin root instead of relative to the current HTML entrypoint.
 *
 * All local resource references must use relative paths (`./`).
 */
describe("electron renderer html", () => {
  for (const name of ["index.html"]) {
    describe(name, () => {
      test("script src attributes use relative paths", async () => {
        const content = await html(name)
        const srcs = [...content.matchAll(/\bsrc=["']([^"']+)["']/g)].map((m) => m[1])
        for (const src of srcs) {
          expect(src).not.toMatch(/^\/[^/]/)
        }
      })

      test("link href attributes use relative paths", async () => {
        const content = await html(name)
        const hrefs = [...content.matchAll(/<link[^>]+href=["']([^"']+)["']/g)].map((m) => m[1])
        for (const href of hrefs) {
          expect(href).not.toMatch(/^\/[^/]/)
        }
      })

      test("the window icon is the HuGR symbol shipped in the public directory", async () => {
        const content = await html(name)
        const icons = [...content.matchAll(/<link[^>]+rel=["'](?:shortcut )?icon["'][^>]*>/g)].map((m) => m[0])
        expect(icons).toEqual(['<link rel="icon" type="image/svg+xml" href="./orchestra/hugr-symbol-primary.svg" />'])
        expect(existsSync(join(root, "../../packages/app-shell/public/orchestra/hugr-symbol-primary.svg"))).toBe(true)
        expect(content).not.toContain("social-share")
      })

      test("no web manifest link (not applicable in Electron)", async () => {
        const content = await html(name)
        expect(content).not.toContain('rel="manifest"')
      })
    })
  }
})

/**
 * Vite resolves `publicDir` relative to `root`, not the config file.
 * This test evaluates the actual values from electron.vite.config.ts to catch
 * regressions where the publicDir path no longer resolves correctly
 * after the renderer root is accounted for.
 */
describe("electron vite publicDir", () => {
  test("the production build loads the theme from publicDir under the packaged script policy", async () => {
    const child = Bun.spawn(["node", "--input-type=module", "--eval", `
      import { loadConfigFromFile } from "electron-vite"
      import { build } from "vite"
      import path from "node:path"
      import webPlugins from "@orchestra/app/vite"
      const loaded = await loadConfigFromFile({ command: "build", mode: "production" }, "electron.vite.config.ts", process.cwd())
      if (!loaded.config.renderer || typeof loaded.config.renderer.root !== "string" || typeof loaded.config.renderer.publicDir !== "string")
        throw new Error("RENDERER_PUBLIC_DIRECTORY_MISSING")
      const renderer = loaded.config.renderer
      const publicDir = path.resolve(renderer.root, renderer.publicDir)
      const preload = (plugins) => plugins.flat(Infinity).find((plugin) => plugin?.name === "orchestra-desktop:theme-preload")
      // Build the real HTML without bundling the full Solid app. The classic script must run before mount.
      const result = await build({
        configFile: false,
        root: renderer.root,
        publicDir,
        plugins: [preload(renderer.plugins)],
        base: "./",
        logLevel: "silent",
        build: { write: false, rollupOptions: { external: ["./boot.tsx"] } },
      })
      const desktop = result.output.find((asset) => asset.fileName === "index.html").source
      const web = preload(webPlugins).transformIndexHtml('<script id="oc-theme-preload-script" src="/oc-theme-preload.js"></script>')
      console.log(JSON.stringify({ publicDir, desktop, web }))
    `], { cwd: root, env: { PATH: process.env.PATH, ORCHESTRA_CHANNEL: "prod" }, stdout: "pipe", stderr: "pipe" })
    const [output, error, status] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    expect({ status, error }).toEqual({ status: 0, error: "" })
    const configured = JSON.parse(output) as { publicDir: string; desktop: string; web: string }
    expect(configured.publicDir).toBe(realpathSync(resolve(root, "../../packages/app-shell/public")))
    expect(lstatSync(configured.publicDir).isDirectory()).toBe(true)
    const script = join(configured.publicDir, "oc-theme-preload.js")
    expect(lstatSync(script).isFile()).toBe(true)
    const tag = '<script id="oc-theme-preload-script" src="./oc-theme-preload.js"></script>'
    expect(configured.desktop.split(tag)).toHaveLength(2)
    const before = configured.desktop.slice(0, configured.desktop.indexOf(tag))
    expect(before).toContain('<style id="oc-orchestra-background">')
    expect(before).toContain('<style id="oc-orchestra-palettes">')
    expect(before).not.toContain("</head>")
    expect(configured.desktop).not.toMatch(/<script\b(?![^>]*\bsrc=)/i)
    expect(configured.web).toContain(`<script id="oc-theme-preload-script">${await Bun.file(script).text()}</script>`)
  }, 15_000)
})
