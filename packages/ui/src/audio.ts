let files: Record<string, () => Promise<string>> | undefined

export function getAudioFiles() {
  if (files) return files
  files = import.meta.glob("./assets/audio/*.aac", { import: "default" }) as Record<
    string,
    () => Promise<string>
  >
  return files
}
