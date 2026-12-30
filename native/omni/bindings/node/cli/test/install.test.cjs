'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { createServer } = require('node:net')
const { install, uninstall } = require('../install.cjs')
const { query } = require('../client.cjs')
const { SIGNATURE, systemdUnit, launchAgent } = require('../units.cjs')

// These tests never invoke a host service manager. Linux CI separately exercises
// the actual installed service; launchd coverage here is rendering and protocol only.
async function fixture(t, platform = 'linux') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fabric-install-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const home = path.join(root, 'home')
  const configHome = path.join(home, '.config')
  const stateDir = path.join(root, 'state')
  const binary = path.join(root, 'native service')
  const unitPath = platform === 'linux' ? path.join(configHome, 'systemd/user/hugr-fabric.service') : path.join(home, 'Library/LaunchAgents/io.hugr.fabric.plist')
  await fs.writeFile(binary, 'fixture binary: never executed', { mode: 0o700 })
  const manager = { loaded: false, active: false, enabled: '', foreign: '', failure: null, pid: 12345, calls: [] }
  const run = async (command, args) => {
    manager.calls.push([command, ...args])
    if (manager.failure?.(command, args)) { manager.failure = null; return { success: false, stdout: '', stderr: 'injected manager failure' } }
    const success = stdout => ({ success: true, stdout: stdout || '', stderr: '' })
    if (command === 'systemctl') {
      const action = args[1]
      if (action === 'show') return success(`LoadState=${manager.loaded ? 'loaded' : 'not-found'}\nFragmentPath=${manager.loaded ? manager.foreign || unitPath : ''}\nActiveState=${manager.active ? 'active' : 'inactive'}\nUnitFileState=${manager.enabled}\nMainPID=${manager.active ? manager.pid : 0}\n`)
      if (action === 'daemon-reload') manager.loaded = await fs.stat(unitPath).then(() => true, () => false)
      if (action === 'enable') { manager.enabled = args.includes('--runtime') ? 'enabled-runtime' : 'enabled'; if (args.includes('--now')) manager.active = true }
      if (action === 'disable') { manager.enabled = 'disabled'; if (args.includes('--now')) manager.active = false }
      if (action === 'restart' || action === 'start') manager.active = true
      if (action === 'stop') manager.active = false
      return success()
    }
    assert.equal(command, 'launchctl')
    if (args[0] === 'print') {
      if (args[1] === `gui/${process.getuid()}`) return success('GUI domain available')
      return manager.loaded ? success(`path = ${manager.foreign || unitPath}\nstate = ${manager.active ? 'running' : 'waiting'}\npid = ${manager.active ? manager.pid : 0}\n`) : { success: false, stdout: '', stderr: 'service not found' }
    }
    if (args[0] === 'bootstrap') manager.loaded = true
    if (args[0] === 'bootout') { manager.loaded = false; manager.active = false }
    if (args[0] === 'kickstart') manager.active = true
    return success()
  }
  return { options: { home, configHome, stateDir, binary, platform, run }, manager, unitPath, manifestPath: path.join(stateDir, 'install.json'), root }
}

async function listener(t, stateDir, pid) {
  await fs.mkdir(stateDir, { recursive: true, mode: 0o700 })
  const sockets = new Set()
  const server = createServer(socket => {
    sockets.add(socket)
    socket.on('error', () => {})
    socket.on('close', () => sockets.delete(socket))
    socket.once('data', () => socket.end(`${JSON.stringify({ v: 2, ok: true, result: { service: { pid } } })}\n`))
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(path.join(stateDir, 'service.sock'), resolve) })
  await fs.chmod(path.join(stateDir, 'service.sock'), 0o600)
  t.after(async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)) })
  return server
}

test('systemd renders literal paths and no shell or inherited environment', () => {
  const unit = systemdUnit({ binary: '/opt/space $% "quote"/fabric', stateDir: '/home/test/%h/$USER/back\\slash' })
  assert.ok(unit.includes('ExecStart=:"/opt/space $%% \\"quote\\"/fabric" "serve" "--state-dir" "/home/test/%%h/$USER/back\\\\slash"'))
  assert.ok(unit.includes('Restart=on-failure\nRestartSec=2\nUMask=0077\n'))
  assert.ok(!unit.includes('Environment='))
  assert.ok(!unit.includes('/bin/sh'))
  assert.throws(() => systemdUnit({ binary: '/opt/fabric\nExecStart=/evil', stateDir: '/state' }), { code: 'INVALID_PATH' })
  assert.throws(() => systemdUnit({ binary: 'relative', stateDir: '/state' }), { code: 'INVALID_PATH' })
})

test('launchd renders XML-safe argv and a user agent', () => {
  const unit = launchAgent({ binary: '/opt/a&b/fabric', stateDir: '/home/<user>/"state"' })
  assert.ok(unit.includes('<string>/opt/a&amp;b/fabric</string>'))
  assert.ok(unit.includes('<string>/home/&lt;user&gt;/&quot;state&quot;</string>'))
  assert.ok(unit.includes('<key>Label</key><string>io.hugr.fabric</string>'))
  assert.ok(unit.includes('<key>Umask</key><integer>63</integer>'))
  assert.ok(!unit.includes('EnvironmentVariables'))
  assert.throws(() => launchAgent({ binary: '/fabric', stateDir: '/state\u0000evil' }), { code: 'INVALID_PATH' })
})

test('Linux install is idempotent and uninstall retains unrelated state', async t => {
  const f = await fixture(t)
  const first = await install(f.options)
  assert.equal(first.changed, true)
  assert.equal(first.manager, 'systemd-user')
  assert.equal((await fs.stat(f.options.stateDir)).mode & 0o777, 0o700)
  assert.equal((await fs.stat(f.manifestPath)).mode & 0o777, 0o600)
  assert.equal(await fs.readFile(f.unitPath, 'utf8'), systemdUnit(f.options))
  await fs.writeFile(path.join(f.options.stateDir, 'history.json'), 'keep')
  assert.equal((await install(f.options)).changed, false)
  assert.equal(f.manager.calls.filter(call => call.includes('restart')).length, 1)
  assert.equal((await uninstall(f.options)).changed, true)
  await assert.rejects(fs.stat(f.unitPath), { code: 'ENOENT' })
  await assert.rejects(fs.stat(f.manifestPath), { code: 'ENOENT' })
  assert.equal(await fs.readFile(path.join(f.options.stateDir, 'history.json'), 'utf8'), 'keep')
  assert.equal(f.manager.active, false)
  assert.ok(f.manager.calls.every(call => ['systemctl', 'launchctl'].includes(call[0])))
  assert.equal((await uninstall(f.options)).changed, false)
})

test('foreign unit, including a copied signature, is preserved', async t => {
  const f = await fixture(t)
  await fs.mkdir(path.dirname(f.unitPath), { recursive: true })
  const foreign = `# ${SIGNATURE}\n[Service]\nExecStart=/foreign\n`
  await fs.writeFile(f.unitPath, foreign)
  await assert.rejects(install(f.options), { code: 'FOREIGN_SERVICE' })
  assert.equal(await fs.readFile(f.unitPath, 'utf8'), foreign)
  assert.equal(f.manager.calls.length, 0)
})

test('a loaded unit from another systemd search path is never replaced', async t => {
  const f = await fixture(t)
  f.manager.loaded = true
  f.manager.foreign = '/etc/systemd/user/hugr-fabric.service'
  await assert.rejects(install(f.options), { code: 'FOREIGN_SERVICE' })
  assert.equal(f.manager.calls.length, 1)
  await assert.rejects(fs.stat(f.unitPath), { code: 'ENOENT' })
})

test('a foreground listener blocks new service installation and remains reachable', async t => {
  const f = await fixture(t)
  const server = await listener(t, f.options.stateDir, 54321)
  await assert.rejects(install(f.options), { code: 'SERVICE_CONFLICT' })
  assert.equal(f.manager.calls.length, 1)
  await assert.rejects(fs.stat(f.unitPath), { code: 'ENOENT' })
  await assert.rejects(fs.stat(f.manifestPath), { code: 'ENOENT' })
  assert.equal(server.listening, true)
  assert.equal((await query(f.options.stateDir, { op: 'status' })).service.pid, 54321)
})

for (const platform of ['linux', 'darwin']) {
  test(`${platform} refuses an inactive owned service whose socket belongs to another session`, async t => {
    const f = await fixture(t, platform)
    await install(f.options)
    const unit = await fs.readFile(f.unitPath, 'utf8')
    const manifest = await fs.readFile(f.manifestPath, 'utf8')
    f.manager.active = false
    await listener(t, f.options.stateDir, 54321)
    f.manager.calls.length = 0
    await assert.rejects(install(f.options), { code: 'SERVICE_CONFLICT' })
    assert.equal(await fs.readFile(f.unitPath, 'utf8'), unit)
    assert.equal(await fs.readFile(f.manifestPath, 'utf8'), manifest)
    assert.equal(f.manager.calls.length, 1)
    assert.equal((await query(f.options.stateDir, { op: 'status' })).service.pid, 54321)
  })
}

test('an active owned listener must match the manager PID before reinstalling', async t => {
  const f = await fixture(t)
  await install(f.options)
  await listener(t, f.options.stateDir, f.manager.pid)
  assert.equal((await install(f.options)).changed, false)
  f.manager.pid += 1
  f.manager.calls.length = 0
  await assert.rejects(install(f.options), { code: 'SERVICE_CONFLICT' })
  assert.equal(f.manager.calls.length, 1)
})

test('an insecure listener is not treated as absent', async t => {
  const f = await fixture(t)
  await listener(t, f.options.stateDir, 54321)
  await fs.chmod(path.join(f.options.stateDir, 'service.sock'), 0o666)
  await assert.rejects(install(f.options), { code: 'INSECURE_PATH' })
  assert.equal(f.manager.calls.length, 1)
  await assert.rejects(fs.stat(f.unitPath), { code: 'ENOENT' })
})

test('external systemd overrides block service mutation', async t => {
  const f = await fixture(t)
  await install(f.options)
  f.manager.calls.length = 0
  const run = async (command, args) => {
    const result = await f.options.run(command, args)
    return args.includes('show') ? { ...result, stdout: `${result.stdout}DropInPaths=/etc/systemd/user/service.d/override.conf\n` } : result
  }
  await assert.rejects(uninstall({ ...f.options, run }), { code: 'FOREIGN_SERVICE' })
  assert.equal(f.manager.calls.length, 1)
  assert.equal(f.manager.active, true)
})

test('edited owned unit blocks uninstall without stopping it', async t => {
  const f = await fixture(t)
  await install(f.options)
  const edited = `${await fs.readFile(f.unitPath, 'utf8')}# owner edit\n`
  await fs.writeFile(f.unitPath, edited)
  f.manager.calls.length = 0
  await assert.rejects(uninstall(f.options), { code: 'FOREIGN_SERVICE' })
  assert.equal(await fs.readFile(f.unitPath, 'utf8'), edited)
  assert.equal(f.manager.active, true)
  assert.equal(f.manager.calls.length, 0)
})

test('symlink artifacts and non-private state are refused without permission edits', async t => {
  const f = await fixture(t)
  await fs.mkdir(f.options.stateDir, { mode: 0o755 })
  await assert.rejects(install(f.options), { code: 'UNSAFE_DIRECTORY' })
  assert.equal((await fs.stat(f.options.stateDir)).mode & 0o777, 0o755)
  await fs.chmod(f.options.stateDir, 0o700)
  await fs.mkdir(path.dirname(f.unitPath), { recursive: true })
  const target = path.join(f.root, 'foreign')
  await fs.writeFile(target, 'untouched')
  await fs.symlink(target, f.unitPath)
  await assert.rejects(install(f.options), { code: 'UNSAFE_FILE' })
  assert.equal(await fs.readFile(target, 'utf8'), 'untouched')
  assert.equal(f.manager.calls.length, 0)
})

test('failed fresh activation rolls back only owned service files', async t => {
  const f = await fixture(t)
  f.manager.failure = (_, args) => args.includes('enable')
  await assert.rejects(install(f.options), error => error.code === 'SERVICE_COMMAND_FAILED' && error.rollbackErrors.length === 0)
  await assert.rejects(fs.stat(f.unitPath), { code: 'ENOENT' })
  await assert.rejects(fs.stat(f.manifestPath), { code: 'ENOENT' })
  await assert.rejects(fs.stat(path.join(f.options.stateDir, 'install.lock')), { code: 'ENOENT' })
  assert.ok(f.manager.calls.some(call => call.join(' ') === 'systemctl --user disable --now hugr-fabric.service'))
})

test('failed upgrade restores the exact receipt, unit, and active service', async t => {
  const f = await fixture(t)
  await install(f.options)
  const unit = await fs.readFile(f.unitPath, 'utf8')
  const manifest = await fs.readFile(f.manifestPath, 'utf8')
  const replacement = path.join(f.root, 'new binary')
  await fs.writeFile(replacement, 'never executed', { mode: 0o700 })
  f.manager.failure = (_, args) => args.includes('restart')
  await assert.rejects(install({ ...f.options, binary: replacement }), error => error.rollbackErrors.length === 0)
  assert.equal(await fs.readFile(f.unitPath, 'utf8'), unit)
  assert.equal(await fs.readFile(f.manifestPath, 'utf8'), manifest)
  assert.equal(f.manager.active, true)
  assert.equal(f.manager.enabled, 'enabled')
})

for (const platform of ['linux', 'darwin']) {
  test(`${platform} reinstall reloads an in-place package upgrade without duplicate registration`, async t => {
    const f = await fixture(t, platform)
    await install(f.options)
    const unit = await fs.readFile(f.unitPath, 'utf8')
    const manifest = await fs.readFile(f.manifestPath, 'utf8')
    await fs.writeFile(f.options.binary, 'new executable bytes at the same path')
    f.manager.calls.length = 0
    assert.equal((await install(f.options)).changed, false)
    assert.equal(await fs.readFile(f.unitPath, 'utf8'), unit)
    assert.equal(await fs.readFile(f.manifestPath, 'utf8'), manifest)
    const reload = platform === 'linux' ? ['systemctl', '--user', 'restart', 'hugr-fabric.service'] : ['launchctl', 'kickstart', '-k', `gui/${process.getuid()}/io.hugr.fabric`]
    assert.deepEqual(f.manager.calls.filter(call => call.includes('restart') || call.includes('kickstart')), [reload])
    assert.ok(!f.manager.calls.some(call => call.includes('bootstrap') || call.includes('bootout')))
    assert.equal(f.manager.active, true)
  })
}

test('failed uninstall keeps owned files and restores service state', async t => {
  const f = await fixture(t)
  await install(f.options)
  f.manager.failure = (_, args) => args.includes('daemon-reload')
  await assert.rejects(uninstall(f.options), error => error.rollbackErrors.length === 0)
  assert.equal(await fs.readFile(f.unitPath, 'utf8'), systemdUnit(f.options))
  assert.equal(f.manager.active, true)
  assert.equal(f.manager.enabled, 'enabled')
})

test('installation lock prevents concurrent service mutations', async t => {
  const f = await fixture(t)
  await fs.mkdir(f.options.stateDir, { mode: 0o700 })
  const lock = path.join(f.options.stateDir, 'install.lock')
  await fs.writeFile(lock, 'someone else', { mode: 0o600 })
  await assert.rejects(install(f.options), error => error.code === 'INSTALL_BUSY' && error.message.includes('Inspect it') && error.message.includes('remove only this lock file'))
  assert.equal(await fs.readFile(lock, 'utf8'), 'someone else')
  assert.equal(f.manager.calls.length, 0)
})

test('unsupported Windows and missing binary make no service changes', async t => {
  const f = await fixture(t)
  await assert.rejects(install({ ...f.options, platform: 'win32' }), { code: 'UNSUPPORTED_PLATFORM' })
  await assert.rejects(uninstall({ ...f.options, platform: 'win32' }), { code: 'UNSUPPORTED_PLATFORM' })
  await assert.rejects(install({ ...f.options, binary: path.join(f.root, 'missing') }), { code: 'MISSING_BINARY' })
  await assert.rejects(fs.stat(f.options.stateDir), { code: 'ENOENT' })
  assert.equal(f.manager.calls.length, 0)
})

test('launchd protocol installs, repeats, and removes only its own user agent', async t => {
  const f = await fixture(t, 'darwin')
  assert.equal((await install(f.options)).manager, 'launchd')
  assert.equal(await fs.readFile(f.unitPath, 'utf8'), launchAgent(f.options))
  assert.equal((await install(f.options)).changed, false)
  assert.equal(f.manager.calls.filter(call => call[1] === 'bootstrap').length, 1)
  assert.equal((await uninstall(f.options)).changed, true)
  assert.ok(f.manager.calls.some(call => call.join(' ') === `launchctl bootout gui/${process.getuid()}/io.hugr.fabric`))
  await assert.rejects(fs.stat(f.unitPath), { code: 'ENOENT' })
})

test('failed launchd activation rolls back its files and registration', async t => {
  const f = await fixture(t, 'darwin')
  f.manager.failure = (_, args) => args.includes('kickstart')
  await assert.rejects(install(f.options), error => error.rollbackErrors.length === 0)
  assert.equal(f.manager.loaded, false)
  await assert.rejects(fs.stat(f.unitPath), { code: 'ENOENT' })
  await assert.rejects(fs.stat(f.manifestPath), { code: 'ENOENT' })
})
