import { createHash } from "node:crypto"
import { gunzipSync } from "node:zlib"
import { expect, test } from "@playwright/test"

// Unmodified npm axe-core@4.14.1 package, including its MPL-2.0 license.
const packageURL = "https://registry.npmjs.org/axe-core/-/axe-core-4.14.1.tgz"
const integrity = "FHfa+lmNjQZfJz1q8wKqIDwC6DExcHt/pkjNQb09a3NPjCKg2rhu5qb2S4r76ASyFNNtuFooJpZe37OgudVGtQ=="

function member(archive: Buffer, name: string) {
  for (let offset = 0; offset + 512 <= archive.length;) {
    const header = archive.subarray(offset, offset + 512)
    const entry = header.subarray(0, 100).toString().replace(/\0.*$/, "")
    const size = Number.parseInt(header.subarray(124, 136).toString().replace(/\0.*$/, "").trim() || "0", 8)
    if (entry === name) return archive.subarray(offset + 512, offset + 512 + size).toString()
    if (!entry || !Number.isSafeInteger(size)) break
    offset += 512 + Math.ceil(size / 512) * 512
  }
  throw new Error(`Missing tar member ${name}`)
}

test("Lucy C03: upstream axe detects a seeded image-alt violation in an isolated rendered page", async ({ browser }, info) => {
  test.skip(info.config.metadata.lucyCompliance !== true, "Requires the focused C03 qualification config")
  const response = await fetch(packageURL, { redirect: "error", signal: AbortSignal.timeout(30_000) })
  expect(response.ok).toBe(true)
  if (!response.body) throw new Error("axe package response has no body")
  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let size = 0
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    size += chunk.value.byteLength
    if (size > 1_000_000) {
      await reader.cancel()
      throw new Error("axe package exceeds the size limit")
    }
    chunks.push(Buffer.from(chunk.value))
  }
  const tarball = Buffer.concat(chunks)
  expect(createHash("sha512").update(tarball).digest("base64")).toBe(integrity)
  const archive = gunzipSync(tarball)
  const manifest = JSON.parse(member(archive, "package/package.json"))
  expect(manifest.version).toBe("4.14.1")
  expect(manifest.license).toBe("MPL-2.0")
  expect(member(archive, "package/LICENSE")).toContain("Mozilla Public License, version 2.0")
  const source = member(archive, "package/axe.min.js")
  // An executable override would not establish the lockfile-selected Chromium.
  expect(process.env.PLAYWRIGHT_EXECUTABLE_PATH).toBeFalsy()
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 800, height: 600 } })
  try {
    const requests: string[] = []
    await context.route("**/*", async (route) => {
      const url = route.request().url()
      requests.push(url)
      if (url !== "https://lucy-c03.invalid/fixture") return route.abort()
      return route.fulfill({ status: 200, contentType: "text/html", headers: { "content-security-policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'" }, body: `<!doctype html><html lang="en"><head><title>Lucy fixture</title></head><body><main><h1>Accessibility fixture</h1><img id="target" alt="A blue square" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect width='40' height='40' fill='blue'/%3E%3C/svg%3E"><script>document.body.dataset.fixtureScriptRan = 'yes'</script></main></body></html>` })
    })
    const page = await context.newPage()
    await page.goto("https://lucy-c03.invalid/fixture")
    await expect(page.locator("#target")).toBeVisible()
    await expect(page.locator("body")).not.toHaveAttribute("data-fixture-script-ran", "yes")
    expect(requests).toEqual(["https://lucy-c03.invalid/fixture"])
    const cdp = await context.newCDPSession(page)
    // DevTools runs the verified bundle. The document's CSP still blocks its own scripts.
    const injected = await cdp.send("Runtime.evaluate", { expression: source })
    expect(injected.exceptionDetails).toBeUndefined()
    const scan = async () => {
      const result = await cdp.send("Runtime.evaluate", {
        expression: `axe.run(document, {runOnly: {type: 'rule', values: ['image-alt']}}).then(r => ({version: axe.version, violations: r.violations.map(x => ({id: x.id, targets: x.nodes.map(n => n.target)})), passes: r.passes.map(x => x.id), incomplete: r.incomplete.map(x => x.id), inapplicable: r.inapplicable.map(x => x.id)}))`,
        awaitPromise: true,
        returnByValue: true,
      })
      expect(result.exceptionDetails).toBeUndefined()
      return result.result.value as { version: string; violations: { id: string; targets: string[][] }[]; passes: string[]; incomplete: string[]; inapplicable: string[] }
    }
    const positive = await scan()
    expect(positive.version).toBe("4.14.1")
    expect(positive.violations).toEqual([])
    expect(positive.incomplete).toEqual([])
    expect(positive.inapplicable).toEqual([])
    expect(positive.passes).toEqual(["image-alt"])
    const seeded = await cdp.send("Runtime.evaluate", { expression: `document.querySelector('#target').removeAttribute('alt')`, returnByValue: true })
    expect(seeded.exceptionDetails).toBeUndefined()
    const negative = await scan()
    expect(negative.violations).toEqual([{ id: "image-alt", targets: [["#target"]] }])
    expect(negative.incomplete).toEqual([])
    expect(negative.inapplicable).toEqual([])
    await page.locator("#target").evaluate((element) => element.remove())
    const inapplicable = await scan()
    expect(inapplicable.violations).toEqual([])
    expect(inapplicable.passes).toEqual([])
    expect(inapplicable.inapplicable).toEqual(["image-alt"])
    expect(requests).toEqual(["https://lucy-c03.invalid/fixture"])
    console.log(`C03 axe-core ${negative.version} Chromium ${browser.version()} ${process.platform}-${process.arch}: image-alt clean and seeded violation`)
  } finally {
    await context.close()
  }
})
