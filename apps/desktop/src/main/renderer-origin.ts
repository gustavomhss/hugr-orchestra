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

/** The headers of a dev renderer HTML document, replacing any the response already set under another casing. */
export function withRendererDocumentHeaders(headers: Record<string, string[]>) {
  const names = Object.keys(rendererDevDocumentHeaders).map((name) => name.toLowerCase())
  return {
    ...Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name.toLowerCase()))),
    ...Object.fromEntries(Object.entries(rendererDevDocumentHeaders).map(([name, value]) => [name, [value]])),
  }
}

/**
 * The production renderer policy. Remote data and frames remain available to the product, while executable content is
 * confined to the application origin. WebAssembly compilation is explicit; arbitrary JavaScript eval and plugins are
 * not allowed. Blob workers, inline styles and the broad provider transport surface are declared rather than falling
 * through a permissive default.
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

// Development tooling may inject scripts the production bundle never uses. Keep the non-breaking minimum enforced in
// dev and observe the exact production policy there; packaged oc:// documents enforce rendererCsp directly.
export const rendererDevCsp = "object-src 'none'; base-uri 'self'"
export const rendererCspReportOnly = rendererCsp

/** What every packaged renderer HTML document carries through the oc:// protocol handler. */
export const rendererDocumentHeaders = {
  "Document-Policy": "include-js-call-stacks-in-crash-reports",
  "Content-Security-Policy": rendererCsp,
}

/** What a dev-server renderer document carries through the tightly filtered webRequest hook. */
export const rendererDevDocumentHeaders = {
  "Document-Policy": "include-js-call-stacks-in-crash-reports",
  "Content-Security-Policy": rendererDevCsp,
  "Content-Security-Policy-Report-Only": rendererCspReportOnly,
}
