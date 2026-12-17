'use strict'

const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { createHash, randomUUID } = require('node:crypto')
const { absolutePath, systemdUnit, launchAgent, SYSTEMD_NAME, LAUNCHD_NAME } = require('./units.cjs')
const { query } = require('./client.cjs')

const FORMAT = 'hugr-fabric-user-service-v1'
const fail = (code, message) => Object.assign(new Error(message), { code })
const digest = value => createHash('sha256').update(value).digest('hex')

function context(options) {
  const platform = options.platform || process.platform
  if (!['linux', 'darwin'].includes(platform)) throw fail('UNSUPPORTED_PLATFORM', 'User-service installation supports Linux systemd and macOS launchd; Windows service installation is not available.')
  if (typeof options.run !== 'function') throw fail('MISSING_RUNNER', 'The installer requires the Fabric process runner.')
  const home = absolutePath(options.home || os.homedir(), 'home')
  const stateDir = absolutePath(options.stateDir, 'stateDir')
  if (stateDir === '/' || stateDir === home) throw fail('INVALID_PATH', 'stateDir must be a dedicated Fabric directory.')
  const configHome = platform === 'linux' ? absolutePath(options.configHome || process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'configHome') : null
  const unitPath = platform === 'linux' ? path.join(configHome, 'systemd/user', SYSTEMD_NAME) : path.join(home, 'Library/LaunchAgents', `${LAUNCHD_NAME}.plist`)
  return { ...options, home, platform, stateDir, unitPath, uid: process.getuid(), manager: platform === 'linux' ? 'systemd-user' : 'launchd', serviceName: platform === 'linux' ? SYSTEMD_NAME : LAUNCHD_NAME, manifestPath: path.join(stateDir, 'install.json') }
}

async function directory(dir, uid, privateMode) {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })
  const stat = await fs.lstat(dir)
  if (!stat.isDirectory() || stat.uid !== uid || (stat.mode & (privateMode ? 0o077 : 0o022))) {
    throw fail('UNSAFE_DIRECTORY', `${dir} must be an owned, non-symlink ${privateMode ? 'private (0700) ' : ''}directory; its permissions were not changed.`)
  }
}

async function readOwned(file, uid) {
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW).catch(error => {
    if (error.code === 'ENOENT') return null
    if (error.code === 'ELOOP') throw fail('UNSAFE_FILE', `Refusing a symlink at ${file}`)
    throw error
  })
  if (!handle) return null
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.uid !== uid || stat.nlink !== 1 || (stat.mode & 0o022)) throw fail('UNSAFE_FILE', `Refusing non-owned or writable/shared artifact ${file}`)
    return await handle.readFile('utf8')
  } finally { await handle.close() }
}

async function replaceFile(file, before, after, uid, mode) {
  if (await readOwned(file, uid) !== before) throw fail('ARTIFACT_CHANGED', `${file} changed during installation; it was preserved.`)
  if (before === after) return
  if (after === null) return fs.unlink(file)
  const temporary = `${file}.${randomUUID()}.tmp`
  await fs.writeFile(temporary, after, { flag: 'wx', mode })
  try {
    // link is exclusive for a new destination; never replace an unexpected file.
    if (before === null) await fs.link(temporary, file)
    else await fs.rename(temporary, file)
  } finally { await fs.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error }) }
}

async function artifacts(ctx) {
  const manifestText = await readOwned(ctx.manifestPath, ctx.uid)
  const unit = await readOwned(ctx.unitPath, ctx.uid)
  if (manifestText === null && unit === null) return { manifestText, unit }
  if (!manifestText || !unit) throw fail('FOREIGN_SERVICE', 'Service file and installation receipt must both exist; existing artifacts were preserved. Inspect them before reinstalling.')
  let manifest
  try { manifest = JSON.parse(manifestText) } catch { throw fail('INVALID_RECEIPT', `Invalid installation receipt ${ctx.manifestPath}`) }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw fail('INVALID_RECEIPT', `Invalid installation receipt ${ctx.manifestPath}`)
  const generated = ctx.platform === 'linux' ? systemdUnit : launchAgent
  if (manifest.format !== FORMAT || manifest.uid !== ctx.uid || manifest.platform !== ctx.platform || manifest.stateDir !== ctx.stateDir || manifest.unitPath !== ctx.unitPath || manifest.contentHash !== digest(unit) || typeof manifest.binary !== 'string' || generated({ binary: manifest.binary, stateDir: ctx.stateDir }) !== unit) {
    throw fail('FOREIGN_SERVICE', 'The service no longer matches its owned installation receipt; existing artifacts were preserved.')
  }
  return { manifestText, unit }
}

async function command(ctx, args) {
  const executable = ctx.platform === 'linux' ? 'systemctl' : 'launchctl'
  const result = await ctx.run(executable, args)
  if (!result.success) throw fail('SERVICE_COMMAND_FAILED', `${executable} ${args.join(' ')} failed: ${result.stderr || result.stdout || 'no diagnostic output'}`)
  return result
}

async function snapshot(ctx, owned) {
  if (ctx.platform === 'darwin') {
    const result = await ctx.run('launchctl', ['print', `gui/${ctx.uid}/${LAUNCHD_NAME}`])
    if (result.success && (!owned || result.stdout.match(/^\s*path = (.+)$/m)?.[1] !== ctx.unitPath)) throw fail('FOREIGN_SERVICE', 'A launchd service with this label is already registered from another location.')
    if (!result.success) await command(ctx, ['print', `gui/${ctx.uid}`])
    return { loaded: result.success, active: /^\s*state = running$/m.test(result.stdout), pid: Number(result.stdout.match(/^\s*pid = ([1-9][0-9]*)$/m)?.[1] || 0) }
  }
  const result = await ctx.run('systemctl', ['--user', 'show', SYSTEMD_NAME, '--property=LoadState,FragmentPath,ActiveState,UnitFileState,DropInPaths,MainPID'])
  const fields = Object.fromEntries(result.stdout.trim().split('\n').map(line => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)] }))
  if (!result.success && fields.LoadState !== 'not-found') throw fail('SERVICE_UNAVAILABLE', `The systemd user manager is unavailable: ${result.stderr || result.stdout}`)
  if (!fields.LoadState) throw fail('SERVICE_UNAVAILABLE', 'The systemd user manager did not return a service state.')
  if (fields.DropInPaths) throw fail('FOREIGN_SERVICE', 'The systemd service has external drop-in configuration; it was preserved without changes.')
  if (fields.LoadState !== 'not-found' && (!owned || fields.FragmentPath !== ctx.unitPath)) throw fail('FOREIGN_SERVICE', 'A systemd user service with this name already exists outside this installation.')
  if (!['', 'disabled', 'enabled', 'enabled-runtime'].includes(fields.UnitFileState || '')) throw fail('SERVICE_UNAVAILABLE', `Unsupported existing unit state: ${fields.UnitFileState}; no service changes were made.`)
  return { loaded: fields.LoadState !== 'not-found', active: ['active', 'activating', 'reloading'].includes(fields.ActiveState), enabled: fields.UnitFileState || '', pid: Number(fields.MainPID || 0) }
}

async function checkListener(ctx, before, owned) {
  const live = await query(ctx.stateDir, { op: 'status' }, 1000).catch(error => {
    if (error.code === 'ENOENT' || error.code === 'ECONNREFUSED') return null
    throw error
  })
  if (live && (!owned || !before.loaded || !before.active || !Number.isSafeInteger(before.pid) || before.pid <= 0 || live.service?.pid !== before.pid)) {
    throw fail('SERVICE_CONFLICT', `A live Fabric listener at ${ctx.stateDir} does not match this service manager's process identity. Inspect hugr-fabric status, stop the existing Fabric session, then retry installation.`)
  }
}

async function activate(ctx, before, changed) {
  if (ctx.platform === 'linux') {
    await command(ctx, ['--user', 'daemon-reload'])
    await command(ctx, ['--user', 'enable', '--now', SYSTEMD_NAME])
    // Package upgrades can replace executable bytes without changing its path.
    if (before.active) await command(ctx, ['--user', 'restart', SYSTEMD_NAME])
    return
  }
  const target = `gui/${ctx.uid}/${LAUNCHD_NAME}`
  if (before.loaded && changed) await command(ctx, ['bootout', target])
  if (!before.loaded || changed) await command(ctx, ['bootstrap', `gui/${ctx.uid}`, ctx.unitPath])
  await command(ctx, ['kickstart', ...(before.loaded && !changed ? ['-k'] : []), target])
}

async function restore(ctx, before, prior, current, managerTouched = true) {
  const errors = []
  const attempt = async action => { try { await action() } catch (error) { errors.push(error.message) } }
  await attempt(async () => {
    if (await readOwned(ctx.unitPath, ctx.uid) !== current.unit || await readOwned(ctx.manifestPath, ctx.uid) !== current.manifestText) throw fail('ARTIFACT_CHANGED', 'Rollback refused: service artifacts changed concurrently.')
  })
  if (errors.length) return errors
  // Stop only this verified service, never any observed workload or Fabric supervisor.
  if (managerTouched && ctx.platform === 'linux' && !prior.unit) await attempt(() => command(ctx, ['--user', 'disable', '--now', SYSTEMD_NAME]))
  if (managerTouched && ctx.platform === 'darwin') {
    const live = await ctx.run('launchctl', ['print', `gui/${ctx.uid}/${LAUNCHD_NAME}`]).catch(() => ({ success: false }))
    if (live.success) await attempt(() => command(ctx, ['bootout', `gui/${ctx.uid}/${LAUNCHD_NAME}`]))
  }
  const commandErrors = errors.length
  await attempt(() => replaceFile(ctx.unitPath, current.unit, prior.unit, ctx.uid, 0o644))
  await attempt(() => replaceFile(ctx.manifestPath, current.manifestText, prior.manifestText, ctx.uid, 0o600))
  if (!managerTouched || errors.length !== commandErrors) return errors
  if (ctx.platform === 'linux') {
    await attempt(() => command(ctx, ['--user', 'daemon-reload']))
    if (prior.unit) {
      await attempt(() => command(ctx, ['--user', 'disable', SYSTEMD_NAME]))
      if (before.enabled.startsWith('enabled')) await attempt(() => command(ctx, ['--user', 'enable', ...(before.enabled === 'enabled-runtime' ? ['--runtime'] : []), SYSTEMD_NAME]))
      await attempt(() => command(ctx, ['--user', before.active ? 'restart' : 'stop', SYSTEMD_NAME]))
    }
  } else if (before.loaded) await attempt(() => command(ctx, ['bootstrap', `gui/${ctx.uid}`, ctx.unitPath]))
  return errors
}

async function locked(ctx, action) {
  const lockPath = path.join(ctx.stateDir, 'install.lock')
  const lock = await fs.open(lockPath, 'wx', 0o600).catch(error => { if (error.code === 'EEXIST') throw fail('INSTALL_BUSY', `Installation lock exists at ${lockPath}. Inspect it and confirm no installation is running. If abandoned after a crash, remove only this lock file and retry.`); throw error })
  const token = `${process.pid}:${randomUUID()}\n`
  try { await lock.writeFile(token); return await action() } finally {
    await lock.close()
    if (await readOwned(lockPath, ctx.uid) !== token) throw fail('INSTALL_LOCK_CHANGED', 'The installation lock changed and was preserved.')
    await fs.unlink(lockPath)
  }
}

function receipt(ctx, changed, warnings = []) {
  return { ok: true, platform: ctx.platform, manager: ctx.manager, serviceName: ctx.serviceName, unitPath: ctx.unitPath, stateDir: ctx.stateDir, changed, warnings }
}

async function install(options) {
  const ctx = context(options)
  const binary = absolutePath(options.binary, 'binary')
  const executable = await fs.stat(binary).catch(error => { if (error.code === 'ENOENT') throw fail('MISSING_BINARY', `Native service binary is missing: ${binary}. Install the matching native package first.`); throw error })
  if (!executable.isFile() || (executable.mode & 0o022)) throw fail('UNSAFE_BINARY', 'The service binary must be a regular file without group/world write access.')
  await fs.access(binary, constants.X_OK)
  await directory(ctx.stateDir, ctx.uid, true)
  await directory(path.dirname(ctx.unitPath), ctx.uid, false)
  return locked(ctx, async () => {
    const prior = await artifacts(ctx)
    const before = await snapshot(ctx, prior.unit !== null)
    await checkListener(ctx, before, prior.unit !== null)
    const unit = (ctx.platform === 'linux' ? systemdUnit : launchAgent)({ binary, stateDir: ctx.stateDir })
    const manifestText = `${JSON.stringify({ format: FORMAT, uid: ctx.uid, platform: ctx.platform, unitPath: ctx.unitPath, stateDir: ctx.stateDir, binary, contentHash: digest(unit) }, null, 2)}\n`
    const current = { ...prior }
    let managerTouched = false
    try {
      await replaceFile(ctx.unitPath, prior.unit, unit, ctx.uid, 0o644)
      current.unit = unit
      await replaceFile(ctx.manifestPath, prior.manifestText, manifestText, ctx.uid, 0o600)
      current.manifestText = manifestText
      managerTouched = true
      await activate(ctx, before, prior.unit !== unit)
      return receipt(ctx, prior.unit !== unit, [`Keep the native package installed at ${binary}; moving or deleting it prevents service startup.`])
    } catch (error) {
      error.rollbackErrors = await restore(ctx, before, prior, current, managerTouched)
      throw error
    }
  })
}

async function uninstall(options) {
  const ctx = context(options)
  const state = await fs.lstat(ctx.stateDir).catch(error => { if (error.code === 'ENOENT') return null; throw error })
  if (!state) return receipt(ctx, false)
  if (!state.isDirectory() || state.uid !== ctx.uid || (state.mode & 0o077)) throw fail('UNSAFE_DIRECTORY', 'The Fabric state directory must be owned, private, and not a symlink.')
  return locked(ctx, async () => {
    const prior = await artifacts(ctx)
    if (!prior.unit) return receipt(ctx, false)
    const before = await snapshot(ctx, true)
    const current = { ...prior }
    try {
      if (ctx.platform === 'linux') await command(ctx, ['--user', 'disable', '--now', SYSTEMD_NAME])
      else if (before.loaded) await command(ctx, ['bootout', `gui/${ctx.uid}/${LAUNCHD_NAME}`])
      await replaceFile(ctx.unitPath, prior.unit, null, ctx.uid, 0o644)
      current.unit = null
      await replaceFile(ctx.manifestPath, prior.manifestText, null, ctx.uid, 0o600)
      current.manifestText = null
      if (ctx.platform === 'linux') await command(ctx, ['--user', 'daemon-reload'])
      return receipt(ctx, true)
    } catch (error) {
      error.rollbackErrors = await restore(ctx, before, prior, current)
      throw error
    }
  })
}

module.exports = { install, uninstall }
