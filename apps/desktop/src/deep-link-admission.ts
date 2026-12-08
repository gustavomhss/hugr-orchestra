export const MAX_DEEP_LINK_CHARS = 16 * 1024
export const MAX_DEEP_LINKS = 128

// OS arguments are untrusted. Preserve the original valid payload for the downstream router; never normalize it.
export function admitDeepLinks(urls: readonly string[], capacity = MAX_DEEP_LINKS) {
  const links: string[] = []
  let rejected = 0
  for (const value of urls) {
    if (!value.startsWith("orchestra://")) continue
    if (links.length >= capacity || value.length > MAX_DEEP_LINK_CHARS ||
      /[\u0000-\u001f\u007f]/.test(value) || !URL.canParse(value)) {
      rejected++
      continue
    }
    links.push(value)
  }
  return { links, rejected }
}

