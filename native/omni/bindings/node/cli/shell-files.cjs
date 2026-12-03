"use strict";
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const { dirname, join } = require("node:path");
const { createHash, randomUUID } = require("node:crypto");

const fail = (code, message) => Object.assign(new Error(message), { code });
const digest = (value) => createHash("sha256").update(value).digest("hex");

async function directory(path, uid, { create = false, privateMode = false, ancestor = false } = {}) {
  const parent = dirname(path);
  if (parent !== path && !await directory(parent, uid, { create, ancestor: true })) return false;
  let info = await fs.lstat(path).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info && !create) return false;
  if (!info) {
    let created = true;
    await fs.mkdir(path, { mode: 0o700 }).catch((error) => {
      if (error.code !== "EEXIST") throw error;
      created = false;
    });
    info = await fs.lstat(path);
    if (created && info.isDirectory() && info.uid === uid) {
      await fs.chmod(path, 0o700);
      info = await fs.lstat(path);
    }
  }
  // Ancestors may be root-owned (/home or a sticky /tmp); edited directories may not.
  const owner = info.uid === uid || (ancestor && info.uid === 0);
  const writable = (info.mode & (privateMode ? 0o077 : 0o022)) !== 0;
  const stickyAncestor = ancestor && info.uid === 0 && (info.mode & 0o1000) !== 0;
  if (!info.isDirectory() || await fs.realpath(path) !== path || !owner || (writable && !stickyAncestor)) {
    throw fail("UNSAFE_DIRECTORY", "Refusing unsafe or symlinked directory " + path + "; use an owned directory with safe permissions.");
  }
  return true;
}

async function snapshot(path, uid, { privateMode = false, maxBytes = 2 * 1024 * 1024 } = {}) {
  let handle;
  try { handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
  catch (error) {
    if (error.code === "ENOENT") return null;
    if (error.code === "ELOOP") throw fail("UNSAFE_FILE", "Refusing symlink " + path + "; existing files were preserved.");
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.uid !== uid || info.nlink !== 1 || (info.mode & (privateMode ? 0o077 : 0o022)) !== 0) {
      throw fail("UNSAFE_FILE", "Refusing non-owned, shared or writable startup artifact " + path + ".");
    }
    if ((info.mode & 0o7000) !== 0) throw fail("UNSAFE_FILE", "Refusing special permission bits on " + path + "; review and remove those bits explicitly before changing shell integration.");
    if (info.size > maxBytes) throw fail("FILE_LIMIT", path + " exceeds the bounded startup-file limit.");
    const buffer = Buffer.alloc(maxBytes + 1);
    let bytes = 0;
    while (bytes < buffer.length) {
      const result = await handle.read(buffer, bytes, buffer.length - bytes, null);
      if (result.bytesRead === 0) break;
      bytes += result.bytesRead;
    }
    if (bytes > maxBytes) throw fail("FILE_LIMIT", path + " grew beyond the startup-file limit.");
    const data = buffer.subarray(0, bytes);
    const current = await fs.lstat(path);
    if (current.dev !== info.dev || current.ino !== info.ino) throw fail("ARTIFACT_CHANGED", path + " changed while being read; retry after reviewing it.");
    return { data, dev: info.dev, ino: info.ino, uid: info.uid, gid: info.gid, mode: info.mode & 0o7777 };
  } finally { await handle.close(); }
}

function same(left, right) {
  return left === null || right === null ? left === right
    : left.dev === right.dev && left.ino === right.ino && left.uid === right.uid && left.gid === right.gid
      && left.mode === right.mode && left.data.equals(right.data);
}

async function replace(path, before, after, uid, mode = 0o600, gid = before?.gid) {
  if (!same(await snapshot(path, uid), before)) throw fail("ARTIFACT_CHANGED", path + " changed concurrently; its current contents were preserved.");
  if (after !== null && !Buffer.isBuffer(after)) after = Buffer.from(after);
  if (after && after.length > 2 * 1024 * 1024) throw fail("FILE_LIMIT", path + " would exceed the startup-file limit; it was preserved.");
  if (before && after && before.data.equals(after)) return before;
  if (!before && after === null) return null;
  if (after === null) { await fs.unlink(path); return null; }
  const temporary = path + "." + randomUUID() + ".tmp";
  const handle = await fs.open(temporary, "wx", 0o600);
  try {
    if (gid !== undefined) {
      try { await handle.chown(uid, gid); }
      catch (error) { throw fail("PRESERVATION_FAILED", "Cannot preserve group " + gid + " on " + path + ": " + error.message + ". The existing file was not replaced."); }
    }
    await handle.chmod(before?.mode ?? mode);
    await handle.writeFile(after);
    if (!same(await snapshot(path, uid), before)) throw fail("ARTIFACT_CHANGED", path + " changed before replacement; its contents were preserved.");
    if (before === null) await fs.link(temporary, path);
    else await fs.rename(temporary, path);
  } finally {
    await handle.close();
    await fs.unlink(temporary).catch((error) => { if (error.code !== "ENOENT") throw error; });
  }
  const current = await snapshot(path, uid);
  if (!current?.data.equals(after)) throw fail("ARTIFACT_CHANGED", path + " changed after replacement; review the startup artifacts.");
  return current;
}

async function apply(changes, uid) {
  const written = [];
  try {
    for (const change of changes) {
      const after = typeof change.after === "function" ? change.after(written) : change.after;
      const current = await replace(change.path, change.before, after, uid, change.mode);
      written.push({ ...change, current });
    }
    return written;
  } catch (error) {
    error.rollbackErrors = [];
    for (const change of written.reverse()) {
      try { await replace(change.path, change.current, change.before?.data ?? null, uid, change.before?.mode, change.before?.gid); }
      catch (rollback) { error.rollbackErrors.push(rollback.message); }
    }
    throw error;
  }
}

async function locked(stateDir, uid, action) {
  const path = join(stateDir, "shell.lock");
  const token = Buffer.from(process.pid + ":" + randomUUID() + "\n");
  const handle = await fs.open(path, "wx", 0o600).catch((error) => {
    if (error.code === "EEXIST") throw fail("SHELL_BUSY", "Shell integration lock exists at " + path + ". Confirm no enable/disable command is running before removing an abandoned lock.");
    throw error;
  });
  let owned;
  try {
    await handle.chmod(0o600);
    await handle.writeFile(token);
    owned = await snapshot(path, uid, { privateMode: true });
    const identity = await handle.stat();
    if (!owned.data.equals(token) || owned.dev !== identity.dev || owned.ino !== identity.ino) {
      owned = null;
      throw fail("SHELL_LOCK_CHANGED", "The shell integration lock changed and was preserved.");
    }
    return await action();
  } finally {
    await handle.close();
    if (!owned || !same(await snapshot(path, uid, { privateMode: true }), owned)) {
      throw fail("SHELL_LOCK_CHANGED", "The shell integration lock changed and was preserved.");
    }
    await fs.unlink(path);
  }
}

module.exports = { directory, snapshot, replace, apply, locked, same, digest, fail };
