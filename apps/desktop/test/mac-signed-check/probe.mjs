import { readFile, writeFile } from "node:fs/promises"

const [port, mode, requestFile] = process.argv.slice(2)
const input = JSON.parse(await readFile(requestFile, "utf8"))
const pages = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json())
const page = pages.find((entry) => entry.type === "page" && entry.url.startsWith("oc://renderer/"))
if (!page) throw Error("Packaged renderer page unavailable")

async function probe({ mode, input }) {
  if (mode === "check") return window.api.updater.check()
  if (mode === "install") {
    setTimeout(() => window.api.updater.install().catch((error) => { window.updateProofError = String(error) }), 100)
    return { invoked: true }
  }
  if (mode === "close") { setTimeout(() => window.close(), 100); return true }
  if (mode === "install-error") return window.updateProofError ?? null
  for (let i = 0; i < 120 && (!window.api || document.readyState !== "complete"); i++)
    await new Promise((resolve) => setTimeout(resolve, 250))
  const sidecar = await window.api.awaitInitialization()
  const address = new URL(sidecar.url)
  if (!["127.0.0.1", "localhost", "[::1]"].includes(address.hostname)) throw Error("Desktop sidecar is not loopback")
  const headers = sidecar.password ? { Authorization: "Basic " + btoa((sidecar.username || "orchestra") + ":" + sidecar.password) } : {}
  const get = async (url) => {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(60000) })
    if (!response.ok) {
      const diagnostic = (await response.text()).slice(0, 1500)
      throw Error(url.pathname + " HTTP " + response.status + (diagnostic ? " " + diagnostic : ""))
    }
    return response.json()
  }
  const health = await get(new URL("/api/health", address))
  if (!health.healthy || health.version !== input.version || document.readyState !== "complete" || !document.body?.innerText?.trim())
    throw Error("Renderer or Desktop sidecar version failed: " + JSON.stringify({ healthy: health.healthy, version: health.version, ready: document.readyState }))
  const homeSelector = '[data-component="orchestra-home"]'
  const isHomeVisible = () => {
    const home = document.querySelector(homeSelector)
    return home?.getBoundingClientRect().height > 0 &&
      getComputedStyle(home).visibility === "visible" &&
      !document.querySelector(".comet-splash, [data-app-loading]") &&
      document.visibilityState === "visible"
  }
  const homeDeadline = Date.now() + 60000
  while (!isHomeVisible() && Date.now() < homeDeadline) await new Promise((resolve) => setTimeout(resolve, 250))
  if (!isHomeVisible()) throw Error("Desktop Home did not become visible after the opening splash")
  const key = "orchestra-ci-upgrade-profile-proof"
  if (mode === "before") localStorage.setItem(key, input.marker)
  if (localStorage.getItem(key) !== input.marker) throw Error("Renderer data from the baseline failed to persist")
  const skills = []
  for (const name of input.names) {
    const url = new URL("/api/skill/by-name", address)
    url.searchParams.set("name", name)
    url.searchParams.set("location[directory]", input.project)
    try {
      const response = await get(url)
      if (response.data?.name !== name || !response.data?.content || !response.data?.location)
        throw Error("Installed skill missing")
      skills.push({ name, location: response.data.location })
    } catch (error) {
      skills.push({ name, error: error.message })
    }
  }
  const diagnostics = {}
  if (skills.some((entry) => entry.error)) {
    for (const [label, route, scoped] of [
      ["defaultSkill", "/api/skill/by-name", false],
      ["defaultCatalog", "/api/skill/catalog", false],
      ["projectAgents", "/api/agent", true],
      ["projectCatalog", "/api/skill/catalog", true],
      ["projectSkillAgain", "/api/skill/by-name", true],
    ]) {
      const url = new URL(route, address)
      if (scoped) url.searchParams.set("location[directory]", input.project)
      if (route.endsWith("/by-name")) url.searchParams.set("name", "lucy-audit")
      try {
        const response = await get(url)
        diagnostics[label] = { reached: true, entries: Array.isArray(response.data) ? response.data.length : null, name: response.data?.name ?? null }
      } catch (error) {
        diagnostics[label] = { reached: false, error: error.message }
      }
    }
  }
  return { diagnostics, version: health.version, pid: health.pid, ready: document.readyState, renderer: location.href, preservedProfile: mode !== "before", homeVisible: true, splashDismissed: true, skills }
}

const ws = new WebSocket(page.webSocketDebuggerUrl)
try {
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = () => reject(Error("CDP connection failed"))
    setTimeout(() => reject(Error("CDP connection timeout")), 5000).unref()
  })
  const answer = await new Promise((resolve, reject) => {
    ws.onmessage = ({ data }) => {
      const message = JSON.parse(data)
      if (message.id !== 1) return
      if (message.error) reject(Error(message.error.message))
      else if (message.result.exceptionDetails) reject(Error(message.result.exceptionDetails.exception?.description ?? "Renderer execution failed"))
      else resolve(message.result.result.value)
    }
    ws.onclose = () => reject(Error("Desktop renderer closed"))
    setTimeout(() => reject(Error("Desktop probe timed out")), 650000).unref()
    ws.send(JSON.stringify({
      id: 1,
      method: "Runtime.evaluate",
      params: {
        expression: `(${probe})(${JSON.stringify({ mode, input })})`,
        awaitPromise: true,
        returnByValue: true,
      },
    }))
  })
  if (input.capture && (mode === "before" || mode === "after")) {
    const screenshot = await new Promise((resolve, reject) => {
      ws.onmessage = ({ data }) => {
        const message = JSON.parse(data)
        if (message.id !== 2) return
        if (message.error) reject(Error(message.error.message))
        else resolve(message.result.data)
      }
      setTimeout(() => reject(Error("Desktop screenshot timed out")), 10000).unref()
      ws.send(JSON.stringify({ id: 2, method: "Page.captureScreenshot", params: { format: "png" } }))
    })
    await writeFile(input.capture, Buffer.from(screenshot, "base64"))
  }
  console.log(JSON.stringify(answer))
} finally {
  ws.close()
}
