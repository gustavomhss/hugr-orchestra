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
import type { LayoutInput, LayoutReceipt, LayoutResult, LayoutScene } from "./atlas-v2-layout.types"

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
  const externalCards = await explorer
    .locator(".atv-lane-consumers article[data-node-id], .atv-lane-dependencies article[data-node-id]")
    .count()
  assert.ok(externalCards > 0)
  // Each focusable relation owns a hit path and one visible line; internal child relations may add connectors.
  const connectors = explorer.locator("svg.atv-connectors > g[data-relation-id] > path.atv-relation-line")
  await expect.poll(() => connectors.count()).toBeGreaterThanOrEqual(externalCards)
  const scenes: LayoutScene[] = []
  for (let sample = 0; sample < 3; sample++) {
    const started = performance.now()
    const scene = await explorer.evaluate((root, scopeId) => {
      const canvas = root.querySelector(".atv-canvas")
      const group = root.querySelector(".atv-scope-boundary")
      const anchor = root.querySelector(".atv-scope-caption")
      const scroller = root.querySelector(".atv-lane-inside .atv-lane-nodes")
      if (
        !(canvas instanceof HTMLElement) ||
        !(group instanceof HTMLElement) ||
        !(anchor instanceof HTMLElement) ||
        !(scroller instanceof HTMLElement)
      )
        throw new Error("The rendered map and unit viewport geometry are unavailable")
      const bounds = canvas.getBoundingClientRect()
      const rect = (element: Element) => {
        const value = element.getBoundingClientRect()
        return { x: value.x - bounds.x, y: value.y - bounds.y, width: value.width, height: value.height }
      }
      const cards = [...canvas.querySelectorAll("article[data-node-id]")]
      const nodes = cards.map((element) => {
        const id = element.getAttribute("data-node-id")
        const lane = element.closest(".atv-lane-consumers")
          ? ("consumers" as const)
          : element.closest(".atv-lane-inside")
            ? ("inside" as const)
            : element.closest(".atv-lane-dependencies")
              ? ("dependencies" as const)
              : undefined
        if (!id || !lane || !element.getClientRects().length)
          throw new Error("Every measured card must have a rendered layout box, native ID and lane")
        return {
          ...rect(element),
          id,
          occurrence: `${lane}:${id}`,
          lane,
          label: element.querySelector(".atv-node-title strong")?.textContent ?? id,
          selected: element.querySelector("button.atv-node-select")?.getAttribute("aria-pressed") === "true",
        }
      })
      const scrollRect = rect(scroller)
      const clip = {
        x: scrollRect.x + scroller.clientLeft,
        y: scrollRect.y + scroller.clientTop,
        width: scroller.clientWidth,
        height: scroller.clientHeight,
      }
      const inside = nodes.filter((node) => node.lane === "inside")
      const visible = inside.filter(
        (node) =>
          Math.min(node.x + node.width, clip.x + clip.width) > Math.max(node.x, clip.x) &&
          Math.min(node.y + node.height, clip.y + clip.height) > Math.max(node.y, clip.y),
      )
      const style = getComputedStyle(scroller)
      const paths = [...canvas.querySelectorAll("svg.atv-connectors > g[data-relation-id] > path.atv-relation-line")]
      const anchors = cards.map((element, index) => ({
        id: nodes[index]!.id,
        occurrence: nodes[index]!.occurrence,
        rect: rect(element),
        clip: rect(element.closest(".atv-lane-nodes") ?? canvas),
      }))
      anchors.push({ id: scopeId, occurrence: `scope:${scopeId}`, rect: rect(anchor), clip: rect(canvas) })
      const unitViewport = {
        selector: ".atv-lane-inside .atv-lane-nodes",
        clip,
        scrollTop: scroller.scrollTop,
        scrollLeft: scroller.scrollLeft,
        scrollWidth: scroller.scrollWidth,
        scrollHeight: scroller.scrollHeight,
        clientWidth: scroller.clientWidth,
        clientHeight: scroller.clientHeight,
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        visibleOccurrences: visible.map((node) => node.occurrence),
        partiallyVisibleOccurrences: visible
          .filter(
            (node) =>
              node.x < clip.x ||
              node.y < clip.y ||
              node.x + node.width > clip.x + clip.width ||
              node.y + node.height > clip.y + clip.height,
          )
          .map((node) => node.occurrence),
      }
      return {
        nodes,
        group: rect(group),
        scopeAnchor: rect(anchor),
        unitViewport,
        extent: { width: canvas.scrollWidth, height: canvas.scrollHeight },
        anchors,
        connectorPaths: paths.map((path) => path.getAttribute("d") ?? ""),
        connectorRelationIds: paths.map((path) => {
          const id = path.parentElement?.getAttribute("data-relation-id")
          if (!id) throw new Error("Every rendered connector must retain its native projected relation identity")
          return id
        }),
      }
    }, scope)
    scenes.push({ ...scene, captureEnvelopeMs: performance.now() - started })
  }
  const input: LayoutInput = {
    schemaVersion: 1,
    scope,
    selectedId,
    sourceURL: page.url(),
    snapshot,
    viewport,
    theme: "light",
    scenes,
  }
  const inputPath = testInfo.outputPath("atlas-v2-layout-input.json")
  const receiptPath = testInfo.outputPath("atlas-v2-layout-receipt.json")
  const bytes = JSON.stringify(input, null, 2) + "\n"
  writeFileSync(inputPath, bytes, { encoding: "utf8", flag: "wx" })
  await testInfo.attach("Atlas B06 layout input and native projection source", {
    path: inputPath,
    contentType: "application/json",
  })
  const tools = mkdtempSync(join(tmpdir(), "atlas-b06-layout-"))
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
    assert.equal(receipt.kind, "atlas-layout-engine-experiment")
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
    await testInfo.attach("Atlas B06 measured layout receipt", { path: receiptPath, contentType: "application/json" })
    const htmlPath = testInfo.outputPath("atlas-v2-layout-comparison.html")
    const html = comparisonHTML(receipt)
    writeFileSync(htmlPath, html, { encoding: "utf8", flag: "wx" })
    await testInfo.attach("Atlas B06 isolated layout comparison", { path: htmlPath, contentType: "text/html" })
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
      await expect(sheet.getByRole("heading", { name: "Experimento de layout B06", exact: true })).toBeVisible()
      await expect(sheet.locator('[data-layout="current"] [data-layout-card]')).toHaveCount(
        receipt.current.samples[0]!.nodes.length,
      )
      await expect(sheet.locator('[data-layout="elk"] [data-layout-card]')).toHaveCount(
        receipt.elk.samples[0]!.nodes.length,
      )
      await sheet.evaluate(() => document.fonts.ready.then(() => undefined))
      const file = "atlas-v2-layout-comparison.png"
      const path = testInfo.outputPath(file)
      const image = await sheet.screenshot({ path, fullPage: true, animations: "disabled" })
      await testInfo.attach("Atlas B06 isolated geometry comparison — outside product capture matrix", {
        path,
        contentType: "image/png",
      })
      return {
        status: "MEASURED_PENDING_REVIEW",
        receiptFile: "atlas-v2-layout-receipt.json",
        receiptSHA256: digest(readFileSync(receiptPath)),
        inputSHA256: receipt.inputSHA256,
        comparison: {
          file,
          sha256: digest(image),
          htmlFile: "atlas-v2-layout-comparison.html",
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
    `<section data-layout="${key}"><header><h2>${title}</h2><p>${value.metrics.nodeCount} cartões no grafo · ${value.metrics.uniqueObjectCount} objetos · ${value.metrics.visibleNodeCount} cartões no desenho · ${value.metrics.extent.width.toFixed(1)} × ${value.metrics.extent.height.toFixed(1)} px · ${value.metrics.overlapPairs.length} pares visíveis sobrepostos · repetição idêntica: ${stable ? "sim" : "não"}</p><p class="note">${value.unitViewport ? `Unidade rolável: janela ${value.unitViewport.clip.width.toFixed(1)} × ${value.unitViewport.clip.height.toFixed(1)} px; scrollTop ${value.unitViewport.scrollTop.toFixed(1)}, scrollLeft ${value.unitViewport.scrollLeft.toFixed(1)}; ${value.unitViewport.visibleOccurrences.length} cartões internos visíveis, ${value.unitViewport.partiallyVisibleOccurrences.length} parcialmente. O recorte observado é preservado abaixo.` : "Layout completo produzido pelo ELK; todos os cartões são desenhados, sem aplicar a janela rolável da interface."}</p></header>${diagram(value, receipt.projection.scope.title, key, scale)}</section>`
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Atlas B06 — experimento isolado de layout</title><style>body{margin:0;background:#f5f6f8;color:#172031;font:15px/1.5 Arial,sans-serif}main{padding:28px 32px}h1{margin:0;font-size:28px}h2{margin:0;font-size:20px}p{margin:8px 0}code{font-size:12px;overflow-wrap:anywhere}.note{color:#526078;max-width:1200px}section{background:white;border:1px solid #ccd3df;border-radius:12px;padding:20px;margin-top:24px}section header{margin-bottom:16px}svg{display:block}footer{margin-top:24px;border-top:1px solid #ccd3df;padding-top:16px}.badge{display:inline-block;padding:3px 10px;border:1px solid #d6b45f;border-radius:20px;color:#72510b;background:#fff5d9}</style><main><span class="badge">Comparação isolada · decisão pendente</span><h1>Experimento de layout B06</h1><p>Projeção real do Atlas · mecanismo atual e ELK Layered 0.12.0 · uma variante 1440/light</p><p class="note">Mesmos objetos, relações agregadas e dimensões de cartões. A alternativa atual preserva a janela rolável da unidade; ELK mostra seu layout completo. Essa diferença de apresentação não estabelece um ranking por área ou quantidade visível. Escala comum de desenho: ${scale.toFixed(4)}. Relações de composição aparecem como agrupamento; dependências mantêm suas setas. Esta folha complementa as doze capturas da interface.</p><p><code>${escape(receipt.binding.scope)}</code><br><code>Manifesto: ${escape(receipt.binding.manifestId)}</code></p>${panel("current", "Atual · viewport rolável e curvas observadas no navegador", current, receipt.current.identicalGeometry)}${panel("elk", "ELK Layered · layout hierárquico completo da mesma projeção", elk, receipt.elk.identicalGeometry)}<footer><strong>Medição e limites</strong><p class="note">A leitura de geometria atual inclui transporte Playwright; o tempo ELK cobre somente a chamada de layout. Esses tempos não comparam velocidade de motores. Três observações/cálculos medem repetição com entradas constantes. O recibo JSON contém posições, dimensões, clip/scroll, sobreposições visíveis, versão/hash do motor e limites completos.</p><p class="note">O revisor registra a escolha do mecanismo após examinar legibilidade, estabilidade e orçamento. Esta folha não aprova BASE nem mede p95, pintura ou escala geral.</p></footer></main></html>`
}

function diagram(result: LayoutResult, scope: string, prefix: string, scale: number) {
  const group = result.group
  const clip = result.unitViewport?.clip
  const viewportClip = clip
    ? `<clipPath id="${prefix}-unit-viewport" clipPathUnits="userSpaceOnUse"><rect x="${clip.x}" y="${clip.y}" width="${clip.width}" height="${clip.height}"/></clipPath>`
    : ""
  return `<svg role="img" aria-label="${escape(prefix)}: posições dos mesmos objetos" width="${result.extent.width * scale}" height="${result.extent.height * scale}" viewBox="0 0 ${result.extent.width} ${result.extent.height}" xmlns="http://www.w3.org/2000/svg"><defs>${viewportClip}<marker id="${prefix}-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1 L7 4 L1 7" fill="none" stroke="#667897"/></marker></defs><rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" rx="10" fill="#f1f5fd" stroke="#8398bc" stroke-dasharray="5 4"/><text x="${group.x + 12}" y="${group.y + 24}" fill="#526078" font-size="13">Unidade · ${escape(scope)}</text><g fill="none" stroke="#667897" stroke-width="1.5">${result.edgePaths.map((path) => `<path d="${escape(path)}" marker-end="url(#${prefix}-arrow)"/>`).join("")}</g>${result.nodes.map((node, index) => `<g data-layout-card="${escape(node.occurrence)}"${clip && node.lane === "inside" ? ` clip-path="url(#${prefix}-unit-viewport)"` : ""}><title>${escape(node.id)}</title><defs><clipPath id="${prefix}-clip-${index}"><rect x="${node.x + 12}" y="${node.y + 4}" width="${Math.max(1, node.width - 24)}" height="${Math.max(1, node.height - 8)}"/></clipPath></defs><rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="8" fill="${node.lane === "inside" ? "#ffffff" : "#f5f1ff"}" stroke="${node.selected ? "#2b60ca" : "#adb9cc"}" stroke-width="${node.selected ? 2 : 1}"/><g clip-path="url(#${prefix}-clip-${index})"><text x="${node.x + 12}" y="${node.y + 26}" fill="#172031" font-weight="600" font-size="14">${escape(node.label)}</text><text x="${node.x + 12}" y="${node.y + 46}" fill="#637089" font-size="10">${escape(node.id)}</text><text x="${node.x + 12}" y="${node.y + node.height - 14}" fill="#637089" font-size="10">${escape(node.lane)}${node.selected ? " · selecionado" : ""}</text></g></g>`).join("")}</svg>`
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
