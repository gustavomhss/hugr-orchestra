/** Retained Markdown has no document base; only absolute web links have a usable destination. */
export function markUnavailableMaestroReferences(root: HTMLElement) {
  root.querySelectorAll<HTMLAnchorElement>("a").forEach((anchor) => {
    const target = (anchor.getAttribute("href") ?? "").trim()
    if (/^https?:\/\//i.test(target) && URL.canParse(target)) return
    const reference = document.createElement("span")
    reference.dataset.maestroReference = target
    if (target) reference.title = target
    reference.append(...anchor.childNodes)
    anchor.replaceWith(reference)
  })
  return !!root.querySelector("[data-maestro-reference]")
}
