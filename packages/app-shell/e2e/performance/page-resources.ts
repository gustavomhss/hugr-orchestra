import type { Page } from "@playwright/test"

const resources = new WeakMap<Page, (() => Promise<void>)[]>()

/** Benchmark-owned resources must finish teardown before the next isolated browser scope starts. */
export function registerPageResource(page: Page, close: () => Promise<void>) {
  const owned = resources.get(page) ?? []
  owned.push(close)
  resources.set(page, owned)
}

export async function closePageResources(page: Page) {
  const owned = resources.get(page) ?? []
  resources.delete(page)
  const results = await Promise.allSettled(owned.map((close) => close()))
  const errors = results.flatMap((result) => result.status === "rejected" ? [result.reason] : [])
  if (errors.length) throw new AggregateError(errors, "Benchmark page resource cleanup failed")
}
