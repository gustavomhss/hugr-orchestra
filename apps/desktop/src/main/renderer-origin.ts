// The renderer's own origin and what is allowed to act as it. No electron import: windows.ts and ipc.ts pass in
// app.isPackaged, so this runs under bun test.

export const rendererProtocol = "oc"
export const rendererHost = "renderer"

/**
 * The dev server URL, only for an unpackaged app. A packaged build ignores ELECTRON_RENDERER_URL: otherwise an
 * environment variable could point the privileged window, and every IPC handler behind it, at any page.
 */
export function rendererDevUrl(packaged: boolean, value: string | undefined) {
  if (packaged || !value || !URL.canParse(value)) return undefined
  return value
}

/** Whether a URL is the renderer's own origin: oc://renderer, or the dev server when one is allowed. */
export function isRendererOrigin(value: string | undefined, devUrl: string | undefined) {
  if (!value || !URL.canParse(value)) return false
  const url = new URL(value)
  if (url.protocol === `${rendererProtocol}:` && url.host === rendererHost) return true
  if (!devUrl) return false
  return url.origin === new URL(devUrl).origin
}

/**
 * The webRequest filter for dev server responses, or none for a packaged app. Every listener runs in the main process
 * for each matching request, so it is never left unfiltered: SSE and API calls would all round-trip through main. The
 * pattern leaves the port out because a match pattern omits it to mean any port; the listener checks the origin.
 */
export function rendererDevFilter(devUrl: string | undefined) {
  if (!devUrl) return undefined
  const url = new URL(devUrl)
  return { urls: [`${url.protocol}//${url.hostname}/*`] }
}

/** A minimum enforced policy retained in development, where HMR needs broader dynamic behavior. */
export const rendererCspBaseline = "object-src 'none'; base-uri 'self'"

/**
 * The packaged renderer policy. It deliberately permits the product's actual remote API/media/frame surface and blob
 * workers while refusing arbitrary script execution, plugins, base rewriting and form submission away from self.
 * `wasm-unsafe-eval` permits WebAssembly compilation without enabling JavaScript `unsafe-eval`.
 */
export const rendererCsp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: http: https:",
  "media-src 'self' data: blob: http: https:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob: http: https: ws: wss:",
  "worker-src 'self' blob:",
  "frame-src 'self' http: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ")

/**
 * Renderer document headers are mode-explicit. Packaged bytes enforce the complete policy and carry no report-only
 * duplicate. Development enforces the non-breaking baseline and reports the complete policy while Vite/HMR runs.
 */
export function rendererDocumentHeaders(packaged: boolean) {
  const common = { "Document-Policy": "include-js-call-stacks-in-crash-reports" }
  return packaged
    ? { ...common, "Content-Security-Policy": rendererCsp }
    : {
        ...common,
        "Content-Security-Policy": rendererCspBaseline,
        "Content-Security-Policy-Report-Only": rendererCsp,
      }
}

/** The headers of a renderer HTML document, replacing any the response already set under another casing. */
export function withRendererDocumentHeaders(headers: Record<string, string[]>, packaged: boolean) {
  const policy = rendererDocumentHeaders(packaged)
  const names = Object.keys(policy).map((name) => name.toLowerCase())
  return {
    ...Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name.toLowerCase()))),
    ...Object.fromEntries(Object.entries(policy).map(([name, value]) => [name, [value]])),
  }
}
