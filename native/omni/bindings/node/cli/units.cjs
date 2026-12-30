'use strict'

const path = require('node:path')

const SIGNATURE = 'Managed by HuGR - Fabric user-service installer v1'
const SYSTEMD_NAME = 'hugr-fabric.service'
const LAUNCHD_NAME = 'io.hugr.fabric'

function absolutePath(value, name) {
  if (typeof value !== 'string' || !path.posix.isAbsolute(value) || /[\x00-\x1f\x7f]/.test(value)) {
    throw Object.assign(new Error(`${name} must be an absolute path without control characters`), { code: 'INVALID_PATH' })
  }
  return path.posix.normalize(value)
}

function systemdArgument(value) {
  // ExecStart's ':' disables environment expansion; '%' specifiers still need escaping.
  // https://www.freedesktop.org/software/systemd/man/255/systemd.service.html#ExecStart=
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('%', '%%')}"`
}

function systemdUnit({ binary, stateDir }) {
  const args = [absolutePath(binary, 'binary'), 'serve', '--state-dir', absolutePath(stateDir, 'stateDir')]
  return `# ${SIGNATURE}\n[Unit]\nDescription=HuGR - Fabric user process observer\n\n[Service]\nType=simple\nExecStart=:${args.map(systemdArgument).join(' ')}\nRestart=on-failure\nRestartSec=2\nUMask=0077\nNoNewPrivileges=yes\n\n[Install]\nWantedBy=default.target\n`
}

function xml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
}

function launchAgent({ binary, stateDir }) {
  const args = [absolutePath(binary, 'binary'), 'serve', '--state-dir', absolutePath(stateDir, 'stateDir')]
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${SIGNATURE} -->\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n  <key>Label</key><string>${LAUNCHD_NAME}</string>\n  <key>ProgramArguments</key>\n  <array>\n${args.map(value => `    <string>${xml(value)}</string>`).join('\n')}\n  </array>\n  <key>RunAtLoad</key><true/>\n  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>\n  <key>ThrottleInterval</key><integer>2</integer>\n  <key>Umask</key><integer>63</integer>\n</dict>\n</plist>\n`
}

module.exports = { SIGNATURE, SYSTEMD_NAME, LAUNCHD_NAME, absolutePath, systemdUnit, launchAgent }
