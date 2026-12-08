import { expect, test } from "bun:test"
import {
  isRendererOrigin,
  rendererCsp,
  rendererCspBaseline,
  rendererDevFilter,
  rendererDevUrl,
  rendererDocumentHeaders,
  withRendererDocumentHeaders,
} from "./renderer-origin"

test("a packaged app registers no webRequest hook, a dev one filters to the dev server's host", () => {
  expect(rendererDevFilter(undefined)).toBeUndefined()
  expect(rendererDevFilter("http://localhost:5173")).toEqual({ urls: ["http://localhost/*"] })
  expect(rendererDevFilter("http://127.0.0.1:5173/sub/")).toEqual({ urls: ["http://127.0.0.1/*"] })
})

test("development replaces policy headers once and keeps the full policy report-only", () => {
  const headers = withRendererDocumentHeaders({
    "content-security-policy": ["default-src *"],
    "CONTENT-SECURITY-POLICY-REPORT-ONLY": ["default-src *"],
    "Content-Type": ["text/html"],
  }, false)
  expect(headers).toEqual({
    "Content-Type": ["text/html"],
    "Document-Policy": ["include-js-call-stacks-in-crash-reports"],
    "Content-Security-Policy": [rendererCspBaseline],
    "Content-Security-Policy-Report-Only": [rendererCsp],
  })
  expect(Object.keys(headers).some((name) => name.toLowerCase() === "access-control-allow-origin")).toBe(false)
})

test("packaged documents enforce the complete policy and carry no report-only fallback", () => {
  const policy = rendererDocumentHeaders(true)
  expect(policy).toEqual({
    "Document-Policy": "include-js-call-stacks-in-crash-reports",
    "Content-Security-Policy": rendererCsp,
  })
  expect(policy).not.toHaveProperty("Content-Security-Policy-Report-Only")
  expect(rendererCsp).toContain("default-src 'self'")
  expect(rendererCsp).toContain("worker-src 'self' blob:")
  expect(rendererCsp).toContain("'wasm-unsafe-eval'")
  expect(rendererCsp).not.toContain("'unsafe-eval'")
})

test("a packaged app ignores the dev server URL, an unpackaged one honors it", () => {
  expect(rendererDevUrl(true, "http://localhost:5173")).toBeUndefined()
  expect(rendererDevUrl(false, "http://localhost:5173")).toBe("http://localhost:5173")
  expect(rendererDevUrl(false, undefined)).toBeUndefined()
  expect(rendererDevUrl(false, "not a url")).toBeUndefined()
})

test("only the renderer's own origin is trusted", () => {
  const dev = "http://localhost:5173"
  expect(isRendererOrigin("oc://renderer/index.html", undefined)).toBe(true)
  expect(isRendererOrigin("oc://other/index.html", undefined)).toBe(false)
  expect(isRendererOrigin("https://evil.example/index.html", undefined)).toBe(false)
  expect(isRendererOrigin("http://localhost:5173/index.html", undefined)).toBe(false)
  expect(isRendererOrigin("http://localhost:5173/index.html", dev)).toBe(true)
  expect(isRendererOrigin("http://localhost:5174/index.html", dev)).toBe(false)
  expect(isRendererOrigin(undefined, dev)).toBe(false)
  expect(isRendererOrigin("", dev)).toBe(false)
})
