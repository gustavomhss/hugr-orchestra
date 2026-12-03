import { minimatch } from "minimatch"

export function matchGlob(pattern: string, filepath: string): boolean {
  return minimatch(filepath, pattern, { dot: true })
}
