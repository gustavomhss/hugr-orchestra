"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync, realpathSync, statSync, writeFileSync } = require("node:fs");
const { isAbsolute, join, relative, resolve, sep } = require("node:path");
const { gzipSync, gunzipSync } = require("node:zlib");

const [recipe, original, output, ...extra] = process.argv.slice(2);
assert(recipe && original && output && extra.length === 0,
  "usage: restore-locked-tarballs.cjs <recipe.json> <original tarballs directory> <existing output directory>");

const fabricRoot = realpathSync(resolve(__dirname, ".."));
const originalRoot = realpathSync(original);
const outputRoot = realpathSync(output);
assert(statSync(outputRoot).isDirectory(), "output must be an existing directory");

function readWithin(root, path) {
  const file = realpathSync(join(root, path));
  const fromRoot = relative(root, file);
  assert(fromRoot && !isAbsolute(fromRoot) && fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`),
    `file escapes its input directory: ${path}`);
  return readFileSync(file);
}

function verify(bytes, expected, label) {
  assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, label);
}

function restoreSegment(segment, originalTar) {
  const kinds = ["copy", "sourceFile", "zero", "base64"];
  assert.equal(kinds.filter((key) => Object.hasOwn(segment, key)).length, 1, "invalid reconstruction segment");
  if (segment.copy) {
    assert(Array.isArray(segment.copy) && segment.copy.length === 2, "invalid copy segment");
    const [start, length] = segment.copy;
    assert(Number.isSafeInteger(start) && Number.isSafeInteger(length)
      && start >= 0 && length > 0 && start <= originalTar.length - length, "copy range exceeds the original tar");
    return originalTar.subarray(start, start + length);
  }
  if (Object.hasOwn(segment, "sourceFile")) {
    const prefix = "native/omni/";
    assert(segment.sourceFile.startsWith(prefix), "recipe source file must belong to the Fabric subtree");
    const path = segment.sourceFile.slice(prefix.length);
    assert(path.split("/").every((part) => /^[\w.-]+$/.test(part) && part !== "." && part !== ".."),
      `invalid recipe source file: ${segment.sourceFile}`);
    const bytes = readWithin(fabricRoot, path);
    verify(bytes, segment.sha256, `wrong candidate bytes: ${segment.sourceFile}`);
    return bytes;
  }
  if (Object.hasOwn(segment, "zero")) {
    assert(Number.isSafeInteger(segment.zero) && segment.zero > 0, "invalid zero segment length");
    return Buffer.alloc(segment.zero);
  }
  const bytes = Buffer.from(segment.base64, "base64");
  assert.equal(bytes.toString("base64"), segment.base64, "invalid base64 segment");
  return bytes;
}

const plan = JSON.parse(readFileSync(recipe, "utf8"));
for (const entry of plan.packages) {
  const tarballName = /^[a-z0-9][a-z0-9.-]*\.tgz$/;
  assert(tarballName.test(entry.original) && tarballName.test(entry.filename), "invalid recipe tarball filename");
  const archive = readWithin(originalRoot, entry.original);
  verify(archive, entry.originalSha256, `wrong input archive: ${entry.original}`);
  const originalTar = gunzipSync(archive);
  const tar = Buffer.concat(entry.segments.map((segment) => restoreSegment(segment, originalTar)));
  verify(tar, entry.tarSha256, `wrong reconstructed tar: ${entry.filename}`);
  assert(/^1f8b0800[0-9a-f]{12}$/.test(entry.gzipHeader), "invalid gzip header");
  const compressed = gzipSync(tar, { level: 9 });
  Buffer.from(entry.gzipHeader, "hex").copy(compressed);
  verify(compressed, entry.sha256, `wrong compressed tarball: ${entry.filename}`);
  writeFileSync(join(outputRoot, entry.filename), compressed, { flag: "wx" });
  console.log(`${entry.sha256}  ${entry.filename}`);
}
