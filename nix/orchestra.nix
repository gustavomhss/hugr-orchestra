{
  lib,
  stdenv,
  callPackage,
  bun ? callPackage ./bun.nix { },
  nodejs,
  sysctl,
  makeBinaryWrapper,
  models-dev,
  ripgrep,
  installShellFiles,
  versionCheckHook,
  writableTmpDirAsHomeHook,
  patchelf,
  python3,
  apple-sdk,
  darwin,
  xcbuild,
  cctools,
  node_modules ? callPackage ./node_modules.nix { inherit bun; },
  omni ? callPackage ./omni.nix { inherit nodejs; },
}:
let
  target = lib.removePrefix "bun-" bun.compileTarget;
  # packages/script/src/omni.ts maps each CLI target to hugr-fabric's platform id.
  omniId = {
    "linux-x64-baseline" = "linux-x64-gnu";
    "linux-arm64" = "linux-arm64-gnu";
    "darwin-x64-baseline" = "darwin-x64";
    "darwin-arm64" = "darwin-arm64";
  }.${target};
in
assert lib.assertMsg (stdenv.buildPlatform.system == stdenv.hostPlatform.system)
  "Orchestra CLI artifacts require a matching native build platform";
stdenv.mkDerivation (finalAttrs: {
  pname = "orchestra";
  inherit (node_modules) version src;
  inherit node_modules omni;

  nativeBuildInputs = [
    bun
    nodejs
    installShellFiles
    makeBinaryWrapper
    python3
    writableTmpDirAsHomeHook
  ] ++ lib.optionals stdenv.hostPlatform.isLinux [ patchelf ]
    # gyp on Darwin needs xcodebuild/xcrun for the tree-sitter bindings build.ts compiles.
    ++ lib.optionals stdenv.hostPlatform.isDarwin [ apple-sdk darwin.sigtool xcbuild cctools ];

  # stdenv supplies the native C/C++ compiler (Bun FFI cc, node-gyp); apple-sdk supplies headers and
  # libSystem stubs for Bun FFI cc's variadic-openat shim on both Darwin CPUs.
  buildInputs = lib.optionals stdenv.hostPlatform.isDarwin [ apple-sdk ];

  configurePhase = ''
    runHook preConfigure
    cp -R ${finalAttrs.node_modules}/. .
    test -d node_modules
    for directory in node_modules packages/*/node_modules packages/*/*/node_modules apps/*/node_modules modules/*/node_modules modules/*/*/node_modules tooling/*/node_modules; do
      test -d "$directory" || continue
      chmod -R u+w "$directory"
      patchShebangs "$directory"
    done
    export BUN_INSTALL_CACHE_DIR=$(mktemp -d)
    # Same host-binding repair as the desktop: the CLI bundles tree-sitter bindings beside its binary.
    python3 -B ${./scripts/repair-host-prebuilds.py} "$PWD" '${stdenv.hostPlatform.system}' ${nodejs} \
      "$(echo "$PWD"/node_modules/.bun/node-gyp@*/node_modules/node-gyp/bin/node-gyp.js)"
    runHook postConfigure
  '';

  env = {
    MODELS_DEV_API_JSON = "${models-dev}/dist/_api.json";
    ORCHESTRA_DISABLE_MODELS_FETCH = "1";
    ORCHESTRA_VERSION = finalAttrs.version;
    ORCHESTRA_CHANNEL = "prod";
    # rg comes from nixpkgs on the wrappers' PATH (below and in desktop.nix); the sandbox cannot fetch the pinned
    # archive, so build.ts and the desktop staging bundle none (packages/core/src/ripgrep/bundle.ts).
    RIPGREP_BUNDLED = "false";
    # build.ts (resolveTreeSitter) compiles missing or mislabeled tree-sitter bindings with the
    # lockfile node-gyp; these Node headers keep it from downloading any.
    npm_config_nodedir = "${nodejs}";
  } // lib.optionalAttrs stdenv.hostPlatform.isDarwin {
    ORCHESTRA_ARTIFACT_DARWIN_SDK = apple-sdk.sdkroot;
    SDKROOT = apple-sdk.sdkroot;
    LIBRARY_PATH = "${apple-sdk.sdkroot}/usr/lib";
  };

  buildPhase = ''
    runHook preBuild
  '' + lib.optionalString stdenv.hostPlatform.isLinux ''
    # Bun 1.3.14 grows the first writable PT_LOAD. Nix's loader metadata must
    # remain read-only so the payload grows its real .bun segment, not PHDR/.interp.
    python3 ${./scripts/prepare-bun-template.py} ${bun}/bin/bun \
      "$BUN_INSTALL_CACHE_DIR/native-bun-template" '${stdenv.hostPlatform.system}'
    test "$("$BUN_INSTALL_CACHE_DIR/native-bun-template" --version)" = '${bun.version}'
    ln -s "$BUN_INSTALL_CACHE_DIR/native-bun-template" apps/cli/bun-${target}-v${bun.version}
  '' + lib.optionalString stdenv.hostPlatform.isDarwin ''
    ln -s ${bun}/bin/bun apps/cli/bun-${target}-v${bun.version}
  '' + ''
    # A --target build requires OMNI_ARTIFACTS laid out as <dir>/<omni id>/{addon,supervisor}.
    omniArtifacts="$(mktemp -d)"
    ln -s ${finalAttrs.omni} "$omniArtifacts/${omniId}"
    export OMNI_ARTIFACTS="$omniArtifacts"
    # Bun 1.3.14's automatic Nix-host detection can miss relocated ELF metadata.
    # Preserve the selected Nix compiler's interpreter, then verify emitted paths below.
    ${lib.optionalString stdenv.hostPlatform.isLinux "BUN_DEBUG_FORCE_NIX_HOST=1 "}${if stdenv.hostPlatform.isLinux then "\"$BUN_INSTALL_CACHE_DIR/native-bun-template\"" else "bun"} --bun apps/cli/script/build.ts --target ${target} --skip-install
    bun --bun apps/cli/script/schema.ts schema.json
  '' + lib.optionalString stdenv.hostPlatform.isLinux ''
    # Bun's Nix-host path can preserve its loader metadata. Rewriting compiled
    # sections aborts in patchelf; require the emitted native paths before publication.
    cli="apps/cli/dist/cli-${target}/bin/orchestra"
    interpreter="$(cat "$NIX_CC/nix-support/dynamic-linker")"
    # A successful empty RPATH is valid when the native compiler also has none.
    # Query failures must never masquerade as two matching empty values.
    rpath="$(patchelf --print-rpath ${bun}/bin/bun)" || {
      printf 'NIX_DISTRIBUTION_FAILURE:COMPILER_RPATH_READ_FAILED\n' >&2
      exit 1
    }
    compilerInterpreter="$(patchelf --print-interpreter ${bun}/bin/bun)"
    for cli in "$cli" "apps/cli/dist/cli-${target}/bin/orchestra-genesis"; do
      cliInterpreter="$(patchelf --print-interpreter "$cli")"
      cliRpath="$(patchelf --print-rpath "$cli")" || {
        printf 'NIX_DISTRIBUTION_FAILURE:CLI_RPATH_READ_FAILED\n' >&2
        exit 1
      }
      compilerNeeded="$(patchelf --print-needed ${bun}/bin/bun)" || {
        printf 'NIX_DISTRIBUTION_FAILURE:COMPILER_NEEDED_READ_FAILED\n' >&2
        exit 1
      }
      cliNeeded="$(patchelf --print-needed "$cli")" || {
        printf 'NIX_DISTRIBUTION_FAILURE:CLI_NEEDED_READ_FAILED\n' >&2
        exit 1
      }
      printf 'CLI_NATIVE_LOADER:expected=%s compiler=%s emitted=%s compilerRpath=%s emittedRpath=%s\n' \
        "$interpreter" "$compilerInterpreter" "$cliInterpreter" "$rpath" "$cliRpath"
      [[ -n "$interpreter" &&
        "$compilerInterpreter" == "$interpreter" &&
        "$cliInterpreter" == "$interpreter" &&
        "$cliRpath" == "$rpath" && "$cliNeeded" == "$compilerNeeded" ]] || {
        printf 'NIX_DISTRIBUTION_FAILURE:CLI_NATIVE_LOADER_MISMATCH\n' >&2
        exit 1
      }
    done
  '' + lib.optionalString stdenv.hostPlatform.isDarwin ''
    codesign --force --sign - apps/cli/dist/cli-${target}/bin/orchestra
    codesign --force --sign - apps/cli/dist/cli-${target}/bin/orchestra-genesis
  '' + ''
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    mkdir -p $out/share/orchestra $out/bin
    # The leaf must be fresh: the reviewed producer admits/publishes it itself.
    bun --bun apps/cli/script/export-artifacts.ts \
      --dist apps/cli/dist --out "$out/share/orchestra/cli" \
      --version "${finalAttrs.version}" --target ${target}
    bun --bun apps/cli/script/attach-genesis-artifacts.ts \
      --dist apps/cli/dist --out "$out/share/orchestra/cli" \
      --version "${finalAttrs.version}"
    # Omni is on by default: core/src/omni.ts resolves both files next to
    # realpath(process.execPath), the real leaf below, never the bin/ wrapper.
    install -Dm755 apps/cli/dist/cli-${target}/bin/orchestra-genesis "$out/share/orchestra/cli/orchestra-genesis"
    install -Dm755 ${finalAttrs.omni}/hugr-fabric-supervisor "$out/share/orchestra/cli/hugr-fabric-supervisor"
    install -Dm755 ${finalAttrs.omni}/hugr_fabric.node "$out/share/orchestra/cli/hugr_fabric.node"
    # maestro-arsenal loads tree-sitter/ beside the same real leaf. The desktop stages a producer
    # directory's bundle from tree-sitter-<target>/ (apps/desktop/scripts/cli-staging.ts).
    cp -R apps/cli/dist/cli-${target}/bin/tree-sitter "$out/share/orchestra/cli/tree-sitter"
    cp -R apps/cli/dist/cli-${target}/bin/tree-sitter "$out/share/orchestra/cli/tree-sitter-${target}"
    install -Dm644 schema.json $out/share/orchestra/schema.json
    makeWrapper "$out/share/orchestra/cli/orchestra-${target}" $out/bin/orchestra \
      --prefix PATH : ${lib.makeBinPath ([ ripgrep ] ++ lib.optional stdenv.hostPlatform.isDarwin sysctl)}
    runHook postInstall
  '';

  # No mutation of published executables: consumers verify their exact digests.
  dontStrip = true;
  dontPatchELF = true;

  postInstall = lib.optionalString (stdenv.buildPlatform.canExecute stdenv.hostPlatform) ''
    $out/bin/orchestra --completions bash > orchestra.bash
    $out/bin/orchestra --completions zsh > _orchestra
    test -s orchestra.bash
    test -s _orchestra
    installShellCompletion --cmd orchestra \
      --bash orchestra.bash --zsh _orchestra
  '';

  nativeInstallCheckInputs = [ versionCheckHook writableTmpDirAsHomeHook ];
  doInstallCheck = true;
  versionCheckKeepEnvironment = [ "HOME" "ORCHESTRA_DISABLE_MODELS_FETCH" ];
  versionCheckProgramArg = "--version";
  postInstallCheck = ''
    bun --bun apps/cli/script/schema.ts schema-installcheck.json
    cmp schema-installcheck.json $out/share/orchestra/schema.json
    cmp ${finalAttrs.omni}/hugr_fabric.node $out/share/orchestra/cli/hugr_fabric.node
    cmp ${finalAttrs.omni}/hugr-fabric-supervisor $out/share/orchestra/cli/hugr-fabric-supervisor
    diff -r apps/cli/dist/cli-${target}/bin/tree-sitter $out/share/orchestra/cli/tree-sitter
    diff -r apps/cli/dist/cli-${target}/bin/tree-sitter $out/share/orchestra/cli/tree-sitter-${target}
    bun --bun --eval '
      const { cliTreeSitterTarget, verifyCliArtifact } = await import("./apps/desktop/src/main/cli-artifacts.ts")
      const { verifyGenesisArtifact } = await import("./packages/script/src/cli-artifact-integrity.ts")
      const { requireTreeSitterBundle } = await import("./packages/script/src/tree-sitter-prebuilds.ts")
      const artifact = await verifyCliArtifact(process.env.out + "/share/orchestra/cli", "${target}")
      if (artifact.version !== "${finalAttrs.version}") throw new Error("NIX_CLI_ARTIFACT_VERSION_MISMATCH")
      await verifyGenesisArtifact(process.env.out + "/share/orchestra/cli", "${target}", "${finalAttrs.version}")
      for (const name of ["tree-sitter", "tree-sitter-${target}"])
        requireTreeSitterBundle(process.env.out + "/share/orchestra/cli/" + name, cliTreeSitterTarget("${target}"))
    '
  '';

  passthru = {
    jsonschema = "${finalAttrs.finalPackage}/share/orchestra/schema.json";
    cliArtifacts = "${finalAttrs.finalPackage}/share/orchestra/cli";
    cliTarget = target;
    inherit bun omni;
    env = finalAttrs.env;
    validationStatus = "UNVALIDATED: native builds and dependency measurements pending";
  };

  meta = {
    description = "Orchestra coding agent CLI";
    homepage = "https://github.com/gustavomhss/hugr-orchestra";
    license = lib.licenses.mit;
    mainProgram = "orchestra";
    inherit (node_modules.meta) platforms;
  };
})
