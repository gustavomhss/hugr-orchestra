import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { performance } from "node:perf_hooks"
import { fileURLToPath } from "node:url"
import { expect, type Page, type TestInfo } from "@playwright/test"
import type { AtlasSnapshot } from "@orchestra/atlas-boundary/surface"
import type { LayoutCard, LayoutInput, LayoutReceipt, LayoutResult, LayoutScene } from "./atlas-v2-layout.types"

/** Call once with the native map and selection ready at 1440/light. The product page is read-only. */
export async function captureAtlasLayoutExperiment(page: Page, testInfo: TestInfo, snapshot: AtlasSnapshot) {
  assert.ok(process.env.CI, "Run the layout experiment through the existing test-ci Playwright runner")
  assert.equal(process.versions.bun, undefined, "Playwright must supply its real Node executable for the ELK child")
  const viewport = page.viewportSize()
  assert.ok(viewport && viewport.width === 1440)
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "light")
  const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
  await expect(workspace).toHaveAttribute("data-manifest-id", snapshot.readManifest.manifestId)
  const explorer = workspace.locator('[data-atlas-v2="explorer"]')
  await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "map")
  const scope = new URL(page.url()).searchParams.get("scope")
  const selectedId = await explorer.locator('[data-atlas-v2="inspector"]').getAttribute("data-selected-id")
  assert.ok(scope && selectedId)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const mapViewport = explorer.locator('.atv-canvas-scroll[data-presentation="map"]')
  await expect(mapViewport).toHaveAttribute("data-ready", "true")
  const externalCards = explorer.locator('.atv-map-positioned-node:not([data-lane="inside"]) article[data-node-id]')
  await expect.poll(() => externalCards.count()).toBeGreaterThan(0)
  await expect.poll(() => explorer.locator("svg.atv-connectors > g[data-relation-id] > path.atv-relation-line").count()).toBeGreaterThan(0)
  const scenes: LayoutScene[] = []
  for (let sample = 0; sample < 3; sample++) {
    const started = performance.now()
    const scene = await explorer.evaluate((root) => {
      const canvas = root.querySelector<HTMLElement>(".atv-canvas")
      const viewport = root.querySelector<HTMLElement>('.atv-canvas-scroll[data-presentation="map"]')
      if (!canvas || !viewport || !canvas.offsetWidth || !canvas.offsetHeight) throw new Error("Current map geometry unavailable")
      const bounds = canvas.getBoundingClientRect()
      const frame = viewport.getBoundingClientRect()
      const width = Number.parseFloat(canvas.style.width)
      const height = Number.parseFloat(canvas.style.height)
      const sx = bounds.width / width
      const sy = bounds.height / height
      const k = Number(viewport.dataset.cameraK)
      if (![width, height, sx, sy, k].every((value) => Number.isFinite(value) && value > 0))
        throw new Error("Invalid camera/world geometry")
      const round = (value: number) => Math.round(value * 1000) / 1000
      // Convert the observed screen boxes back to unscaled world pixels.
      const nodes = [...canvas.querySelectorAll<HTMLElement>(".atv-map-positioned-node article[data-node-id]")].map((card): LayoutCard => {
        const id = card.dataset.nodeId
        const lane = card.closest<HTMLElement>(".atv-map-positioned-node")?.dataset.lane
        if (!id || (lane !== "inside" && lane !== "consumers" && lane !== "dependencies") || !card.getClientRects().length)
          throw new Error("Every measured map object must retain a unique ID, lane and box")
        const box = card.getBoundingClientRect()
        return {
          id, lane, occurrence: `${lane}:${id}`,
          label: card.querySelector(".atv-node-title strong")?.textContent ?? id,
          selected: card.querySelector("button.atv-node-select")?.getAttribute("aria-pressed") === "true",
          x: round((box.left - bounds.left) / sx), y: round((box.top - bounds.top) / sy),
          width: round(box.width / sx), height: round(box.height / sy),
        }
      })
      const clip = {
        x: round((frame.left + viewport.clientLeft * frame.width / viewport.offsetWidth - bounds.left) / sx),
        y: round((frame.top + viewport.clientTop * frame.height / viewport.offsetHeight - bounds.top) / sy),
        width: round(viewport.clientWidth * frame.width / viewport.offsetWidth / sx),
        height: round(viewport.clientHeight * frame.height / viewport.offsetHeight / sy),
      }
      const visible = nodes.filter((node) =>
        Math.min(node.x + node.width, clip.x + clip.width) > Math.max(node.x, clip.x) &&
        Math.min(node.y + node.height, clip.y + clip.height) > Math.max(node.y, clip.y))
      return {
        nodes,
        extent: { width, height },
        connectors: [...canvas.querySelectorAll("svg.atv-connectors > g[data-relation-id] > path.atv-relation-line")].map((path) => {
          const id = path.parentElement?.getAttribute("data-relation-id")
          const value = path.getAttribute("d")
          if (!id || !value) throw new Error("A rendered connector must retain its identity and geometry")
          return { id, path: value }
        }),
        camera: {
          x: Number(viewport.dataset.cameraX), y: Number(viewport.dataset.cameraY), k, clip,
          scrollLeft: viewport.scrollLeft, scrollTop: viewport.scrollTop,
          visibleOccurrences: visible.map((node) => node.occurrence),
          partiallyVisibleOccurrences: visible.filter((node) =>
            node.x < clip.x || node.y < clip.y || node.x + node.width > clip.x + clip.width || node.y + node.height > clip.y + clip.height
          ).map((node) => node.occurrence),
        },
      }
    })
    scenes.push({ ...scene, captureEnvelopeMs: performance.now() - started })
  }
  const input: LayoutInput = {
    schemaVersion: 2,
    scope,
    selectedId,
    sourceURL: page.url(),
    snapshot,
    viewport,
    theme: "light",
    scenes,
  }
  const inputPath = testInfo.outputPath("atlas-v2-camera-layout-input.json")
  const receiptPath = testInfo.outputPath("atlas-v2-camera-layout-receipt.json")
  const bytes = JSON.stringify(input, null, 2) + "\n"
  writeFileSync(inputPath, bytes, { encoding: "utf8", flag: "wx" })
  await testInfo.attach("Atlas camera v2 layout input and native projection source", {
    path: inputPath,
    contentType: "application/json",
  })
  const tools = mkdtempSync(join(tmpdir(), "atlas-camera-layout-"))
  const outcome = { primaryFailed: false }
  try {
    const entry = fileURLToPath(new URL("./atlas-v2-layout.runtime.ts", import.meta.url))
    execFileSync("bun", [entry, inputPath, receiptPath, tools, process.execPath], {
      env: { ...process.env, BUN_BE_BUN: "1" },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 120_000,
      maxBuffer: 4_000_000,
    })
    const receipt = JSON.parse(readFileSync(receiptPath, "utf8")) as LayoutReceipt
    assert.equal(receipt.schemaVersion, 2)
    assert.equal(receipt.kind, "atlas-camera-layout-experiment")
    assert.equal(receipt.inputSHA256, digest(bytes))
    assert.deepEqual(receipt.binding, {
      scope,
      selectedId,
      manifestId: snapshot.readManifest.manifestId,
      sourceRevision: snapshot.readManifest.code?.revision ?? null,
      viewport,
      theme: "light",
    })
    assert.equal(receipt.tool.version, "0.12.0")
    assert.equal(receipt.tool.workerMode, "package-default-without-workerUrl")
    assert.equal(receipt.elk.runtime.engine, "node")
    assert.equal(receipt.elk.runtime.version, process.versions.node)
    assert.equal(receipt.elk.runtime.executable, process.execPath)
    assert.equal(receipt.current.samples.length, 3)
    assert.equal(receipt.elk.samples.length, 3)
    assert.deepEqual(receipt.projection.omission, { current: [], elk: [] })
    await testInfo.attach("Atlas camera v2 measured layout receipt", { path: receiptPath, contentType: "application/json" })
    const htmlPath = testInfo.outputPath("atlas-v2-camera-layout-comparison.html")
    const html = comparisonHTML(receipt)
    writeFileSync(htmlPath, html, { encoding: "utf8", flag: "wx" })
    await testInfo.attach("Atlas camera v2 isolated layout comparison", { path: htmlPath, contentType: "text/html" })
    const browser = page.context().browser()
    assert.ok(browser)
    const comparison = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "light",
      locale: "pt-BR",
      reducedMotion: "reduce",
    })
    const comparisonOutcome = { primaryFailed: false }
    try {
      const sheet = await comparison.newPage()
      sheet.setDefaultTimeout(10_000)
      sheet.setDefaultNavigationTimeout(30_000)
      await sheet.setContent(html)
      await expect(sheet.getByRole("heading", { name: "Experimento de layout com câmera", exact: true })).toBeVisible()
      await expect(sheet.locator('[data-layout="current"] [data-layout-card]')).toHaveCount(
        receipt.current.samples[0]!.nodes.length,
      )
      await expect(sheet.locator('[data-layout="elk"] [data-layout-card]')).toHaveCount(
        receipt.elk.samples[0]!.nodes.length,
      )
      for (const key of ["current", "elk"] as const) {
        await expect(sheet.locator(`[data-layout="${key}"] [data-layout-relation]`)).toHaveCount(receipt.projection.comparedRelationIds.length)
      }
      await sheet.evaluate(() => document.fonts.ready.then(() => undefined))
      const file = "atlas-v2-camera-layout-comparison.png"
      const path = testInfo.outputPath(file)
      const image = await sheet.screenshot({ path, fullPage: true, animations: "disabled" })
      await testInfo.attach("Atlas camera v2 isolated geometry comparison — outside product capture matrix", {
        path,
        contentType: "image/png",
      })
      return {
        status: "MEASURED_PENDING_REVIEW",
        receiptFile: "atlas-v2-camera-layout-receipt.json",
        receiptSHA256: digest(readFileSync(receiptPath)),
        inputSHA256: receipt.inputSHA256,
        comparison: {
          file,
          sha256: digest(image),
          htmlFile: "atlas-v2-camera-layout-comparison.html",
          htmlSHA256: digest(html),
        },
        manifestId: receipt.binding.manifestId,
        decision: receipt.decision,
      }
    } catch (error) {
      comparisonOutcome.primaryFailed = true
      throw error
    } finally {
      await comparison.close().catch((error: unknown) => {
        if (!comparisonOutcome.primaryFailed) throw error
        console.error("Layout comparison context cleanup failed; preserving the original error", error)
      })
    }
  } catch (error) {
    outcome.primaryFailed = true
    throw error
  } finally {
    try {
      rmSync(tools, { recursive: true, force: true })
    } catch (error) {
      if (!outcome.primaryFailed) throw error
      console.error("Layout tool cache cleanup failed; preserving the original error", error)
    }
  }
}

function comparisonHTML(receipt: LayoutReceipt) {
  const current = receipt.current.samples[0]!
  const elk = receipt.elk.samples[0]!
  const scale = Math.min(1, 1296 / Math.max(current.extent.width, elk.extent.width))
  const panel = (key: "current" | "elk", title: string, value: LayoutResult, stable: boolean) =>
    `<section data-layout="${key}"><header><h2>${title}</h2><p>${value.metrics.nodeCount} objetos · ${value.connectors.length} relações · ${value.metrics.extent.width.toFixed(1)} × ${value.metrics.extent.height.toFixed(1)} px · ${value.metrics.overlapPairs.length} pares sobrepostos · repetição idêntica: ${stable ? "sim" : "não"}</p></header>${diagram(value, key, scale)}</section>`
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Atlas — comparação de layout com câmera v2</title><style>body{margin:0;background:#f5f6f8;color:#172031;font:15px/1.5 Arial,sans-serif}main{padding:28px 32px}h1{margin:0;font-size:28px}h2{margin:0;font-size:20px}p{margin:8px 0}code{font-size:12px;overflow-wrap:anywhere}.note{color:#526078;max-width:1200px}section{background:white;border:1px solid #ccd3df;border-radius:12px;padding:20px;margin-top:24px}section header{margin-bottom:16px}svg{display:block}</style><main><h1>Experimento de layout com câmera</h1><p>Projeção nativa · motor atual e ELK Layered 0.12.0 · variante 1440/light</p><p class="note">Grafo completo, mesmas dimensões e relações renderizáveis. Escala comum: ${scale.toFixed(4)}. A janela da câmera real está registrada separadamente no recibo. As ${receipt.projection.excludedRelations.length} relações fora do desenho e ${receipt.projection.duplicateOccurrences.length} ocorrências repetidas estão explicitadas na projeção.</p><p><code>${escape(receipt.binding.scope)}</code><br><code>Manifesto: ${escape(receipt.binding.manifestId)}</code></p>${panel("current", "Atual · coordenadas de mundo e curvas observadas", current, receipt.current.identicalGeometry)}${panel("elk", "ELK Layered · mesmo grafo", elk, receipt.elk.identicalGeometry)}<p class="note">Medição isolada, decisão pendente. Os envelopes de captura do navegador e de execução ELK não medem a mesma operação. Este experimento não substitui o aceite B06 histórico, nem certifica p95, pintura ou escala geral.</p></main></html>`
}

function diagram(result: LayoutResult, prefix: string, scale: number) {
  return `<svg role="img" aria-label="${escape(prefix)}: posições dos mesmos objetos" width="${result.extent.width * scale}" height="${result.extent.height * scale}" viewBox="0 0 ${result.extent.width} ${result.extent.height}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="${prefix}-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1 L7 4 L1 7" fill="none" stroke="#667897"/></marker></defs><g fill="none" stroke="#667897" stroke-width="1.5">${result.connectors.map((edge) => `<path data-layout-relation="${escape(edge.id)}" d="${escape(edge.path)}" marker-end="url(#${prefix}-arrow)"/>`).join("")}</g>${result.nodes.map((node, index) => `<g data-layout-card="${escape(node.occurrence)}"><title>${escape(node.id)}</title><defs><clipPath id="${prefix}-clip-${index}"><rect x="${node.x + 12}" y="${node.y + 4}" width="${Math.max(1, node.width - 24)}" height="${Math.max(1, node.height - 8)}"/></clipPath></defs><rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="8" fill="${node.lane === "inside" ? "#ffffff" : "#f5f1ff"}" stroke="${node.selected ? "#2b60ca" : "#adb9cc"}" stroke-width="${node.selected ? 2 : 1}"/><g clip-path="url(#${prefix}-clip-${index})"><text x="${node.x + 12}" y="${node.y + 26}" fill="#172031" font-weight="600" font-size="14">${escape(node.label)}</text><text x="${node.x + 12}" y="${node.y + 46}" fill="#637089" font-size="10">${escape(node.id)}</text><text x="${node.x + 12}" y="${node.y + node.height - 14}" fill="#637089" font-size="10">${escape(node.lane)}${node.selected ? " · selecionado" : ""}</text></g></g>`).join("")}</svg>`
}

function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}
function digest(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}
