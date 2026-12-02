// Invocations that never start a child process, so a binary without its omni addon still serves them.
// Every other command may spawn (the service daemon, shells, language servers) and needs the addon up front.
export function needsOmni(argv: readonly string[]) {
  if (argv.some((arg) => arg === "--version" || arg === "-v" || arg === "--help" || arg === "-h")) return false
  const words = argv.filter((arg) => !arg.startsWith("-"))
  return !(words[0] === "help" || (words[0] === "db" && (words[1] === "path" || words[1] === "verify-backup")))
}

// Only the canonical argv emitted by Desktop's owned launcher can skip the command parser.
export function desktopOwnedServePort(argv: readonly string[]) {
  if (
    argv.length !== 6 ||
    argv[0] !== "serve" ||
    argv[1] !== "--hostname" ||
    argv[2] !== "127.0.0.1" ||
    argv[3] !== "--port" ||
    argv[5] !== "--activity-approval-stdin"
  ) return
  const port = Number(argv[4])
  if (Number.isInteger(port) && port >= 1 && port <= 65_535 && String(port) === argv[4]) return port
}
