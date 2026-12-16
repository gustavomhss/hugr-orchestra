"use strict";

// The platform ID stays stable in build artifacts and receipts.
function nativePackageName(id) {
  return id === "win32-x64-msvc" ? "@gmhs/hugr-fabric-win32-x64-msvc" : `hugr-fabric-${id}`;
}

function npmTarballName(name, version) {
  return `${name.replace(/^@/, "").replace("/", "-")}-${version}.tgz`;
}

module.exports = { nativePackageName, npmTarballName };
