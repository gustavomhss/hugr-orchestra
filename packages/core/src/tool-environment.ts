export * as ToolEnvironment from "./tool-environment"

// Tool children inherit only operational context. Authentication for providers and the server
// never passes through this module. Exact grants use the host's environment-name semantics.
const baseline = new Set([
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "PWD", "TMPDIR", "TMP", "TEMP", "TZ", "LANG",
  "TERM", "COLORTERM", "NO_COLOR", "FORCE_COLOR", "CLICOLOR", "CLICOLOR_FORCE", "COLUMNS", "LINES", "CI",
  "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
  "HOMEDRIVE", "HOMEPATH", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMDATA", "COMMONPROGRAMFILES",
  "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_RUNTIME_DIR",
  "GOPATH", "GOROOT", "GOMODCACHE", "GOCACHE", "GOFLAGS", "CARGO_HOME", "RUSTUP_HOME", "CARGO_TARGET_DIR",
  "JAVA_HOME", "JDK_HOME", "DOTNET_ROOT", "DOTNET_ROOT_X64", "NUGET_PACKAGES", "VIRTUAL_ENV",
  "CONDA_PREFIX", "PYENV_ROOT", "NVM_DIR", "PNPM_HOME", "BUN_INSTALL",
  "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY",
  "LC_ALL", "LC_CTYPE", "LC_NUMERIC", "LC_TIME", "LC_COLLATE", "LC_MONETARY", "LC_MESSAGES",
  "LC_PAPER", "LC_NAME", "LC_ADDRESS", "LC_TELEPHONE", "LC_MEASUREMENT", "LC_IDENTIFICATION",
])
const bootstrap = /^(?:NODE_OPTIONS|NODE_PATH|BUN_OPTIONS|BUN_PRELOAD|LD_PRELOAD|LD_AUDIT|LD_LIBRARY_PATH|DYLD_.*|PYTHONSTARTUP|PYTHONPATH|RUBYOPT|RUBYLIB|PERL5OPT|PERL5LIB|BASH_ENV|ENV|SHELLOPTS|BASHOPTS)$/i
const credential = /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bsk_live_[A-Za-z0-9]{20,}\b|^[a-z][a-z\d+.-]*:\/\/[^\s/@]+@/i
const nameKey = (name: string) => process.platform === "win32" ? name.toUpperCase() : name

/** Exact, host-bound name grants; diagnostics contain names only, never values or their hashes. */
export function select(input: NodeJS.ProcessEnv, inherit: ReadonlyArray<string> = []) {
  if (!Array.isArray(inherit) || inherit.length > 64 || inherit.some((name) =>
    typeof name !== "string" || !/^[A-Za-z_][A-Za-z\d_]{0,127}$/.test(name) || bootstrap.test(name)))
    throw new Error("sandbox-environment-invalid-grants")
  const grants = new Set(inherit.map(nameKey))
  const omitted: string[] = []
  const granted: string[] = []
  const env = Object.fromEntries(Object.entries(input).flatMap(([name, value]) => {
    if (value === undefined) return []
    const key = name.toUpperCase()
    if (!bootstrap.test(name) && grants.has(nameKey(name))) {
      granted.push(name)
      return [[name, value]]
    }
    if (!bootstrap.test(name) && baseline.has(key) && !credential.test(value))
      return [[name, value]]
    omitted.push(name)
    return []
  }))
  return { env, granted, omitted }
}

/** Values already bound to this command, never names to resolve against the host environment. */
export function command(input: Readonly<Record<string, string>>) {
  const entries = Object.entries(input)
  if (entries.some(([name, value]) => !/^[A-Za-z_][A-Za-z\d_]{0,127}$/.test(name) ||
    bootstrap.test(name) || typeof value !== "string" || value.includes("\0")))
    throw new Error("sandbox-environment-invalid-command")
  return Object.fromEntries(entries)
}
