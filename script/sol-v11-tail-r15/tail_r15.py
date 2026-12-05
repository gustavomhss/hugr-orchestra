#!/usr/bin/env python3
"""TailR15: current restored-host authority, actual C2, signed C and same-Task continuation."""
import argparse
import ast
import base64
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys
import types

sys.dont_write_bytecode = True
LINUX_ROOT = Path("/home/runner/work/_temp/sol-native-recovery")
ROOT = LINUX_ROOT
TAIL_MANIFEST = "6396c53180cb95ba0a26b377f8730894525af8efaaddd5f20d24222769811911"
TAIL_ENTRY = "15a55b5efbcf0be6a803c280c1905096b7ecb76690211ad04fbecb43f2f978c5"
C2_MANIFEST = "ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b"
NATIVE_MANIFEST = "aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5"
GETTER_MANIFEST = "d65770b50b2975067a2a8d4a634a70e5a96a47b0d4163d70534cc67016ba1c82"
SCHEMA = "sol-native-tail-source-r15"
MAC_BINDING_ENV = "ORCHESTRA_SOL_MAC_BINDING"
MAC_BINDING_SHA_ENV = "ORCHESTRA_SOL_MAC_BINDING_SHA256"

def configure_root(root):
    global ROOT, GETTER_DIRECTORY, CONTROL_DIRECTORY, SOURCE_DIRECTORY
    global CONTROL_TAIL_DIRECTORY, CONTROL_NATIVE_DIRECTORY, OWNER_REFERENCE_DIRECTORY
    ROOT = root
    GETTER_DIRECTORY = ROOT / "operator/c2-typeerror-source-r15"
    CONTROL_DIRECTORY = ROOT / "operator/control-addendum-source-r15"
    SOURCE_DIRECTORY = ROOT / "operator/tail-source-r15"
    CONTROL_TAIL_DIRECTORY = ROOT / "operator/tail-control-source-r15"
    CONTROL_NATIVE_DIRECTORY = ROOT / "operator/native-control-source-r15"
    OWNER_REFERENCE_DIRECTORY = ROOT / "operator/tail-owner-sources-r15"

configure_root(LINUX_ROOT)

def need(value, message):
    if not value:
        raise ValueError("TailR15: " + message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def mac_request(environ=None):
    environ = os.environ if environ is None else environ
    path, pin = environ.get(MAC_BINDING_ENV), environ.get(MAC_BINDING_SHA_ENV)
    if path is None and pin is None:
        return None
    need(sys.platform == "darwin" and path is not None and pin is not None
         and re.fullmatch("[a-f0-9]{64}", pin) is not None,
         "Mac binding path/hash must be paired and used on Darwin")
    file = Path(path)
    need(file.is_absolute() and file.resolve(strict=True) == file, "canonical owner Mac binding required")
    raw = file.read_bytes()
    need(sha(raw) == pin, "owner Mac binding digest differs")
    value = json.loads(raw)
    host = value.get("executionHost", {})
    root = Path(host.get("profileRoot", ""))
    need(value.get("schema") == "sol-mac-binding-r15-v1" and root.is_absolute()
         and str(root) == host.get("profileRoot"), "qualified Mac profile root missing")
    return {"path": file, "sha256": pin, "profileRoot": root}

def load(name, raw, path):
    module = types.ModuleType(name)
    module.__file__ = str(path)
    sys.modules[name] = module
    exec(compile(raw, str(path), "exec"), module.__dict__)
    return module

def bootstrap(source_dir, expected, historical_dir, native_bridge_dir, c2_dir, *,
              restorer_directory, credentials_directory, native_directory,
              historical_handoff_directory, handoff_directory, legacy_directory, getter_directory=None, control_directory=None,
              offline_control_evidence=None):
    if getter_directory is None:
        getter_directory = c2_dir.with_name("sol-c2-typeerror-r15")
    # Authenticate the historical file reader before calling it; no historical main is invoked.
    entry_path = historical_dir / "tail_r13.py"
    need(entry_path.is_absolute() and entry_path.resolve(strict=True) == entry_path,
         "physical historical source required")
    raw = entry_path.read_bytes()
    need(sha(raw) == TAIL_ENTRY, "historical loader source differs")
    base = load("qualified_tail_r13_loader", raw, entry_path)
    tail_files, tail_manifest = base.verified_package(historical_dir, TAIL_MANIFEST, "sol-v11-tail-r13-source-package")
    need(tail_manifest["testCount"] == 34 and tail_files["tail_r13.py"] == raw,
         "historical Tail source identity differs")
    files, manifest = base.verified_package(source_dir, expected, SCHEMA)
    need(manifest["entrypoint"] == "tail_r15.py", "wrong current entrypoint")
    dependencies = manifest["externalDependencies"]
    required_dependencies = {"historicalTailManifestSHA256", "c2SourceManifestSHA256",
                             "nativeSourceManifestSHA256", "getterSourceManifestSHA256"}
    need(set(dependencies) in (required_dependencies, required_dependencies | {"controlSourceManifestSHA256"})
         and dependencies["getterSourceManifestSHA256"] == GETTER_MANIFEST
         and dependencies["historicalTailManifestSHA256"] == TAIL_MANIFEST
         and dependencies["c2SourceManifestSHA256"] == C2_MANIFEST,
         "complete qualified dependency pins differ")
    native_pin = dependencies["nativeSourceManifestSHA256"]
    addition = "controlSourceManifestSHA256" in dependencies
    need(isinstance(native_pin, str) and re.fullmatch("[0-9a-f]{64}", native_pin)
         and (native_pin != NATIVE_MANIFEST if addition else native_pin == NATIVE_MANIFEST),
         "actual native generation must match the qualified dependency graph")
    nf, nm = base.verified_package(native_bridge_dir, native_pin, "sol-native-recovery-bridge-source-r15")
    need(nm["entrypoint"] == "native_bridge_r15.py" and type(nm.get("testCount")) is int
         and (nm["testCount"] > 0 if addition else nm["testCount"] == 70),
         "current native/Handoff source identity differs")
    if addition:
        need(nm.get("controlAddendumSourceManifestSHA256") == dependencies["controlSourceManifestSHA256"],
             "native and Tail control source pins differ")
    native_entry = load("qualified_native_r15_entry", nf["native_bridge_r15.py"],
                        native_bridge_dir / "native_bridge_r15.py")
    mac_host = None
    if "mac_host_r15.py" in nf:
        mac_host = load("mac_host_r15", nf["mac_host_r15.py"], native_bridge_dir / "mac_host_r15.py")
    env = native_entry.bootstrap(native_bridge_dir, native_pin,
        restorer_directory=restorer_directory, credentials_directory=credentials_directory,
        native_directory=native_directory, historical_handoff_directory=historical_handoff_directory,
        handoff_directory=handoff_directory, legacy_directory=legacy_directory)
    need(env["files"] == nf, "current native bootstrap roster differs")
    handoff_module = load("qualified_tail_handoff_r15", nf["handoff_bridge_r15.py"],
                          native_bridge_dir / "handoff_bridge_r15.py")
    cf, cm = base.verified_package(c2_dir, C2_MANIFEST, "sol-c2-supplement-source-r14")
    need(cm["testCount"] == 12 and cm["entrypoint"] == "c2_supplement_r14.py",
         "C2 source identity differs")
    qualifier = load("qualification_r14", cf["qualification_r14.py"], c2_dir / "qualification_r14.py")
    support = load("c2_supplement_r14", cf["c2_supplement_r14.py"], c2_dir / "c2_supplement_r14.py")
    gate = load("candidate_gate_r14", cf["candidate_gate_r14.py"], c2_dir / "candidate_gate_r14.py")
    c2_context = support.load_source(c2_dir, C2_MANIFEST)
    need(c2_context["files"] == cf, "complete C2 source roster differs")
    need(sha(files["tail_c2_r14.py"]) == "167db7306614472930058607259dc0f042d332da0b77c7629a8cec9c80cc759d",
         "C2 integration bytes changed")
    c2 = load("tail_c2_r14", files["tail_c2_r14.py"], source_dir / "tail_c2_r14.py")
    owner_reference = load("qualified_tail_owner_reference", files["tail_owner_reference.py"],
                           source_dir / "tail_owner_reference.py")
    adapter = load("tail_adapter_r15", files["tail_adapter_r15.py"], source_dir / "tail_adapter_r15.py")
    gf, gm = base.verified_package(getter_directory, GETTER_MANIFEST, "sol-c2-typeerror-source-r15")
    need(gm["testCount"] == 6 and gm["entrypoint"] == "typeerror_getter_r15.py", "getter source qualification differs")
    getter_entry = load("qualified_tail_typeerror_getter", gf[gm["entrypoint"]], getter_directory / gm["entrypoint"])
    getter_context = getter_entry.load_source(getter_directory, GETTER_MANIFEST, c2_dir)
    need(getter_context["files"] == gf, "complete getter source roster differs")
    getter_adapter = load("tail_additive_getter", files["additive_tail.py"], source_dir / "additive_tail.py")
    control = None
    if "controlSourceManifestSHA256" in dependencies:
        control_pin = dependencies["controlSourceManifestSHA256"]
        need(isinstance(control_pin, str) and re.fullmatch("[0-9a-f]{64}", control_pin), "exact control source pin required")
        need(control_directory is not None, "qualified control source directory required")
        af, am = base.verified_package(control_directory, control_pin, "sol-control-addendum-source-r15")
        need(am["entrypoint"] == "coercion_addendum_r15.py", "control entrypoint differs")
        ae = load("qualified_tail_control_addendum", af[am["entrypoint"]], control_directory / am["entrypoint"])
        ac = ae.load_source(control_directory, control_pin, c2_dir, getter_directory)
        need(ac["files"] == af, "complete control source roster differs")
        control = {"entry": ae, "context": ac}
        native_entry.configure_control(env, control_directory, c2_dir, getter_directory,
                                       require_installed=sys.platform.startswith("linux") and source_dir == CONTROL_TAIL_DIRECTORY)
        need(callable(env.get("checkControlAddendumProof")), "qualified native control checker missing")
        if offline_control_evidence is not None:
            install_offline_control_resolvers(env, base, offline_control_evidence)
    else:
        need(offline_control_evidence is None, "offline evidence requires qualified control source")
    template = handoff_module.bootstrap_handoff(env, native_pin)
    return {"files": files, "manifest": manifest, "base": base, "tailFiles": tail_files,
            "tailDirectory": historical_dir, "nativeDirectory": native_bridge_dir,
            "nativeFiles": nf, "nativeEntry": native_entry, "nativeEnv": env, "nativePin": native_pin,
            "handoffModule": handoff_module, "handoffTemplate": template,
            "macHost": mac_host,
            "dependencies": dependencies, "c2": c2, "adapter": adapter, "ownerReference": owner_reference,
            "getter": {"entry": getter_entry, "context": getter_context, "adapter": getter_adapter},
            "control": control,
            "c2Package": {"context": c2_context, "support": support, "gate": gate, "qualifier": qualifier}}

def install_offline_control_resolvers(env, base, evidence):
    """Bind local indexed snapshots to the exact original Linux proof descriptors."""
    need(type(evidence) is dict and set(evidence) == {"baseline", "publicInstall"},
         "both offline control evidence inputs required")
    paths = {"baseline": "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/owner-baseline.json",
             "publicInstall": "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/public-install-receipt.json"}
    def make_resolver(name):
        local, pin = evidence[name]
        need(isinstance(local, Path) and local.is_absolute() and local.resolve(strict=True) == local
             and isinstance(pin, str) and re.fullmatch("[a-f0-9]{64}", pin), "exact offline evidence path and pin required")
        initial = base.regular(local, limit=128 * 1024 * 1024)
        need(0 < len(initial) <= 128 * 1024 * 1024 and sha(initial) == pin, "offline control evidence digest differs")
        def resolve(descriptor):
            need(type(descriptor) is dict and set(descriptor) == {"path", "sha256", "bytes"}
                 and descriptor["path"] == paths[name] and descriptor["sha256"] == pin
                 and type(descriptor["bytes"]) is int and descriptor["bytes"] == len(initial),
                 "offline evidence does not match original native descriptor")
            current = base.regular(local, limit=128 * 1024 * 1024)
            need(current == initial and sha(current) == pin, "offline control evidence changed")
            return current
        return resolve
    env["readControlBaseline"] = make_resolver("baseline")
    env["readControlPublicInstall"] = make_resolver("publicInstall")

def checked_mac_binding(package, request):
    if request is None:
        return None
    module = package.get("macHost")
    need(module is not None and callable(getattr(module, "read_binding", None))
         and callable(getattr(module, "observe", None)), "qualified Mac host source is required")
    binding = module.read_binding(request["path"], request["sha256"])
    host = binding["executionHost"]
    need(host["profileRoot"] == str(ROOT) and host["runtimeRoot"] == str(ROOT / "runtime")
         and binding["database"] == str(ROOT / "orchestra.sqlite"), "Mac binding profile differs")
    snapshot = module.observe(binding)
    module.check_snapshot(snapshot, binding)
    return {"module": module, "binding": binding, "snapshot": snapshot, "sha256": request["sha256"]}


def bridge(package, authority_bundle, context, *, owner_resolver=None, mac=None):
    handoff = package["handoffModule"].tail_bridge(package["nativeEnv"], package["nativePin"],
                                                  authority_bundle, context)
    required = {"files", "source", "modules", "prep", "runtime", "guard", "io", "env",
                "report_readback", "activeReviewPath", "currentSourceDirectory", "operatorSHA256"}
    need(required <= set(handoff), "complete current Handoff bridge required")
    facade, guard_proof = package["adapter"].post_task_guard(handoff, package["handoffModule"],
        package["nativeFiles"]["handoff_bridge_r15.py"], host_mode="mac-local" if mac else "actions-linux",
        mac_host=package.get("macHost") if mac else None, mac_binding=mac["binding"] if mac else None)
    handoff = dict(handoff, guard=facade)
    library = package["adapter"].compose(package["tailFiles"], package["tailDirectory"], handoff,
        package["nativePin"], handoff["operatorSHA256"], package["c2"], package["c2Package"], package["getter"],
        owner_reference=package["ownerReference"], owner_resolver=owner_resolver, control=package["control"],
        profile_root=ROOT if mac else None)
    library["composition"]["guard"] = guard_proof
    return handoff, library

def basic_handoff(package):
    return package["handoffTemplate"]

def bind_authority_campaign(authority_bundle, env):
    # The native contract closes over this original environment. Handoff may
    # perform its independent reconstruction using a copy.
    b = env["common"]
    authority = b.parsed(b.unpack(authority_bundle["authority"]))
    need(authority.get("schema") == b.AUTHORITY_SCHEMA
         and authority.get("sourceManifestSHA256") == env["manifestSHA256"],
         "exact current native authority is required for campaign initialization")
    raw = b.unpack(authority["sources"]["campaign"])
    campaign = env["prepare"].campaign(raw, env)
    need(campaign["descriptor"] == authority["campaign"], "authority campaign differs from qualified raw evidence")
    env["campaign"] = campaign


def authority_context(package, authority_bundle, *, live=False):
    env = package["nativeEnv"]
    bind_authority_campaign(authority_bundle, env)
    handoff = package["handoffModule"]
    method = handoff.live_context if live else handoff.context_for_bundle
    return method(authority_bundle, env, package["nativePin"])


@contextlib.contextmanager
def runtime_path(package, authority_bundle, phase, mac=None):
    """Select the existing Serve binary from current credential/process proof; no restart."""
    env = package["nativeEnv"]
    bound = package["handoffModule"].reconstruct(authority_bundle, env, package["nativePin"])
    if mac is not None:
        before = mac["module"].observe(mac["binding"])
        need(before["executionHost"] == mac["binding"]["executionHost"]
             and before["parentHead"] >= mac["snapshot"]["parentHead"], "Mac runtime binding or history regressed")
        try:
            yield {"executionHost": before["executionHost"], "observation": before,
                   "bindingSHA256": mac["sha256"], "existingProcessOnly": True}
        finally:
            after = mac["module"].observe(mac["binding"])
            need(after["executionHost"] == before["executionHost"]
                 and after["parentHead"] >= before["parentHead"], "Mac runtime changed during Tail operation")
        return
    renewal = bound["state"].get("credentialRenewal")
    current, credential = env["guard"].current_credential(bound["campaign"], env,
        require_valid=phase in ("code-admit", "continuation-admit"), renewal=renewal)
    descriptor = current["nativeBinary"]; observed = current["process"]; binary = Path(descriptor["path"])
    need(binary.is_absolute() and binary.resolve(strict=True) == binary and binary.name == "bun"
         and os.access(binary, os.X_OK) and descriptor["sha256"] == observed["executableSHA256"],
         "current qualified Serve Bun required")
    previous = os.environ.get("PATH")
    try:
        os.environ["PATH"] = str(binary.parent) + (":" + previous if previous else "")
        selected = shutil.which("bun")
        need(selected is not None and Path(selected).resolve(strict=True) == binary,
             "candidate tools resolve a different Bun executable")
        yield {"process": observed, "nativeBinary": descriptor, "coldGateSHA256": credential["gateSHA256"],
               "existingProcessOnly": True}
        after, after_credential = env["guard"].current_credential(bound["campaign"], env,
            require_valid=False, renewal=renewal)
        need(after["process"] == observed and after["nativeBinary"] == descriptor
             and after_credential["gateSHA256"] == credential["gateSHA256"]
             and after_credential.get("renewal") == credential.get("renewal"),
             "current native process, COLD gate or renewal changed during Tail operation")
    finally:
        if previous is None:
            os.environ.pop("PATH", None)
        else:
            os.environ["PATH"] = previous


PRIVATE_EVIDENCE_LIMIT = 128 * 1024 * 1024
PRIVATE_FRAME_LIMIT = 192 * 1024 * 1024

def private_bound(base, path, expected):
    """Only current private owner/prepared/result inputs use the larger bound."""
    need(isinstance(expected, str) and re.fullmatch("[a-f0-9]{64}", expected),
         "Explicit current private evidence digest required")
    raw = base.regular(path, limit=PRIVATE_EVIDENCE_LIMIT)
    need(sha(raw) == expected, "Current private evidence bytes differ")
    return raw

def make_owner_resolver(package, path=None, *, live=False, raw=None):
    reference = package["ownerReference"]
    base = package["base"]
    retained = None
    retained_reference = None

    def resolve(link):
        nonlocal retained, retained_reference
        reference.checked(link)
        if retained is not None:
            need(link == retained_reference, "operation introduced a second owner preparation")
            return retained
        if live:
            retained = reference.installed(OWNER_REFERENCE_DIRECTORY, link, base.regular)
        elif raw is not None:
            retained = reference.resolved(link, raw)
        else:
            need(path is not None, "--owner-reference-file is required for this compact preparation")
            retained = reference.resolved(link, private_bound(base, path, link["sha256"]))
        retained_reference = dict(link)
        return retained

    return resolve


def prepared_authority(prepared, reference, resolve_owner):
    if reference.compact(prepared):
        _, owner = resolve_owner(prepared["links"]["ownerPreparation"])
        return owner["r15Authority"]
    return prepared["r15Authority"]


def read_private_frame(base, files, stream, expected):
    """Isolate the original exact framing predicate; increase only its byte bounds."""
    function = adapted_function(base, files, "read_frame", [
        ("stream.readline(48 * 1024 * 1024 + 1)", "stream.readline(_r14_frame_limit + 1)"),
        ("len(raw) <= 48 * 1024 * 1024", "len(raw) <= _r14_frame_limit"),
        ("len(packet_raw) <= 32 * 1024 * 1024", "len(packet_raw) <= _r14_evidence_limit"),
    ], {"_r14_frame_limit": PRIVATE_FRAME_LIMIT, "_r14_evidence_limit": PRIVATE_EVIDENCE_LIMIT})
    return function(stream, expected)

def adapted_function(base, files, name, changes, namespace, *, renames=()):
    text = files["tail_r13.py"].decode()
    nodes = [node for node in ast.parse(text).body if isinstance(node, ast.FunctionDef) and node.name == name]
    need(len(nodes) == 1, "exact historical helper definition required")
    node = nodes[0]
    source = "\n".join(text.splitlines()[node.lineno - 1:node.end_lineno]) + "\n"
    for old, new in changes:
        need(source.count(old) == 1, "historical helper adaptation anchor differs")
        source = source.replace(old, new)
    for old, new in renames:
        need(old in source, "explicit current helper rename is absent")
        source = source.replace(old, new)
    isolated = {**vars(base), **namespace}
    exec(compile(source, "<current-tail-" + name + ">", "exec"), isolated)
    return isolated[name]

DEPENDENCY_DIRECTORIES = {
    "restorer": "transport-r15", "credentials": "credentials-source-r15",
    "native": "native-c2-round-source-r14-r6", "historical_handoff": "handoff-source-r13",
    "handoff": "handoff-source-r14-r5", "legacy": "restore-primitives-r13",
}

def global_arguments(args):
    values = ["--source-dir", str(args.source_dir), "--source-manifest-sha256", args.source_manifest_sha256,
              "--historical-tail-source-dir", str(args.historical_tail_source_dir),
              "--native-bridge-source-dir", str(args.native_bridge_source_dir),
              "--c2-source-dir", str(args.c2_source_dir), "--getter-source-dir", str(args.getter_source_dir),
              "--control-source-dir", str(args.control_source_dir)]
    for name in DEPENDENCY_DIRECTORIES:
        values.extend(["--" + name.replace("_", "-") + "-directory", str(getattr(args, name + "_directory"))])
    return values

def roster_paths(manifest):
    """The one historical R2 manifest uses its original file/expectedTestCount contract."""
    legacy = manifest.get("schema") == "sol-v11-transport-restore-source-r13"
    if legacy:
        need(manifest.get("revision") == 2 and manifest.get("expectedTestCount") == 42
             and len(manifest["files"]) == 9, "historical restorer contract differs")
    field = "file" if legacy else "path"
    rows = manifest["files"]
    need(type(rows) is list and all(type(row) is dict and type(row.get(field)) is str for row in rows),
         "explicit source member path contract required")
    paths = [row[field] for row in rows]
    need(len(set(paths)) == len(paths), "duplicate qualified source path")
    return paths

def canonical_sources(args, package, mac=None):
    expected_tail = CONTROL_TAIL_DIRECTORY if package["control"] is not None else SOURCE_DIRECTORY
    expected_native = CONTROL_NATIVE_DIRECTORY if package["control"] is not None else ROOT / "operator/native-round-source-r15"
    platform_ok = sys.platform.startswith("linux") if mac is None else sys.platform == "darwin"
    if mac is not None:
        expected_tail = CONTROL_TAIL_DIRECTORY
        expected_native = CONTROL_NATIVE_DIRECTORY
        need(package.get("macHost") is not None and mac["executionHost"]["profileRoot"] == str(ROOT)
             and mac["executionHost"]["runtimeRoot"] == str(ROOT / "runtime"),
             "qualified Mac host source binding differs")
    need(platform_ok and args.source_dir == expected_tail
         and args.historical_tail_source_dir == ROOT / "operator/tail-source-r13"
         and args.native_bridge_source_dir == expected_native
         and args.c2_source_dir == ROOT / "operator/c2-supplement-source-r14"
         and args.getter_source_dir == GETTER_DIRECTORY
         and all(getattr(args, key + "_directory") == ROOT / "operator" / value
                 for key, value in DEPENDENCY_DIRECTORIES.items()),
         "actual canonical installed source directories required")
    if package["control"] is not None:
        need(args.control_source_dir == CONTROL_DIRECTORY, "actual control source directory required")
    if package["control"] is not None:
        expected = {"source-manifest.json", *roster_paths(package["manifest"])}
        actual = set()
        for directory, dirs, names in os.walk(args.source_dir, followlinks=False):
            need(all(not (Path(directory) / name).is_symlink() for name in dirs + names),
                 "installed control Tail cannot contain symlinks")
            actual.update(str((Path(directory) / name).relative_to(args.source_dir)) for name in names)
        need(actual == expected, "complete installed control Tail source roster required")
    env = package["nativeEnv"]
    packages = [(args.source_dir, package["manifest"]), (args.historical_tail_source_dir,
        json.loads(package["base"].regular(args.historical_tail_source_dir / "source-manifest.json"))),
        (args.c2_source_dir, json.loads(package["c2Package"]["context"]["manifestRaw"])),
        (args.getter_source_dir, package["getter"]["context"]["manifest"]),
        (args.native_bridge_source_dir, env["manifest"])]
    if package["control"] is not None:
        packages.append((args.control_source_dir, package["control"]["context"]["manifest"]))
    packages.extend((env["directories"][key], value[1]) for key, value in env["external"].items())
    for directory, manifest in packages:
        for path in [directory / "source-manifest.json", *[directory / relative for relative in roster_paths(manifest)]]:
            need(stat.S_IMODE(path.lstat().st_mode) == 0o400, "installed qualified source must be readonly")

def parser():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--source-dir", type=Path, default=Path(__file__).resolve().parent)
    cli.add_argument("--source-manifest-sha256", required=True)
    cli.add_argument("--historical-tail-source-dir", type=Path, default=ROOT / "operator/tail-source-r13")
    native_default = CONTROL_NATIVE_DIRECTORY if os.environ.get(MAC_BINDING_ENV) else ROOT / "operator/native-round-source-r15"
    cli.add_argument("--native-bridge-source-dir", type=Path, default=native_default)
    for name, path in DEPENDENCY_DIRECTORIES.items():
        cli.add_argument("--" + name.replace("_", "-") + "-directory", type=Path, default=ROOT / "operator" / path)
    cli.add_argument("--c2-source-dir", type=Path, default=ROOT / "operator/c2-supplement-source-r14")
    cli.add_argument("--getter-source-dir", type=Path, default=GETTER_DIRECTORY)
    cli.add_argument("--control-source-dir", type=Path, default=CONTROL_DIRECTORY)
    for name in ("baseline", "public-install"):
        cli.add_argument("--control-" + name + "-file", type=Path)
        cli.add_argument("--control-" + name + "-sha256")
    cli.add_argument("--owner-reference-file", type=Path, help="Exact private owner preparation for offline replay")
    sub = cli.add_subparsers(dest="command", required=True)
    for name in ("prepare-candidate", "prepare-code", "prepare-continuation"):
        item = sub.add_parser(name)
        item.add_argument("--out", required=True, type=Path)
        if name == "prepare-candidate":
            item.add_argument("--inline-owner-preparation", action="store_true",
                help="Keep the legacy inline representation when it fits the artifact and frame limits")
            for field in ("owner-preparation", "first-dispatch", "held", "c2-qualification"):
                item.add_argument("--" + field, required=True, type=Path)
                item.add_argument("--" + field + "-sha256", required=True)
            item.add_argument("--getter-qualification-proof", type=Path)
            item.add_argument("--getter-qualification-proof-sha256")
            item.add_argument("--control-qualification-proof", type=Path)
            item.add_argument("--control-qualification-proof-sha256")
        else:
            item.add_argument("--prior-preparation", required=True, type=Path)
            item.add_argument("--prior-preparation-sha256", required=True)
            field = "publication-result" if name == "prepare-code" else "code-observation-result"
            item.add_argument("--" + field, required=True, type=Path)
            item.add_argument("--" + field + "-sha256", required=True)
    item = sub.add_parser("packet")
    item.add_argument("--phase", required=True)
    item.add_argument("--preparation", required=True, type=Path)
    item.add_argument("--preparation-sha256", required=True)
    item.add_argument("--expected-seq", type=int)
    for name in ("official-run", "official-job", "official-attempt"):
        item.add_argument("--" + name, type=int)
    item.add_argument("--out", required=True, type=Path)
    for command in ("run", "custody"):
        item = sub.add_parser(command)
        item.add_argument("--packet-sha256", required=True)
    for command in ("capture", "sign-c"):
        item = sub.add_parser(command)
        item.add_argument("--preparation", required=True, type=Path)
        item.add_argument("--preparation-sha256", required=True)
        field = "response" if command == "capture" else "request"
        item.add_argument("--" + field, required=True, type=Path)
        item.add_argument("--" + field + "-sha256", required=True)
        item.add_argument("--out", required=True, type=Path)
    return cli

def main():
    request = mac_request()
    if request is not None:
        configure_root(request["profileRoot"])
    args = parser().parse_args()
    offline_values = (args.control_baseline_file, args.control_baseline_sha256,
                      args.control_public_install_file, args.control_public_install_sha256)
    need(not any(value is not None for value in offline_values) or all(value is not None for value in offline_values),
         "all four offline control evidence flags must be supplied together")
    offline = None
    if all(value is not None for value in offline_values):
        need(sys.platform == "darwin" and args.command in ("sign-c", "capture"),
             "offline control evidence is restricted to Darwin sign-c/capture")
        offline = {"baseline": (args.control_baseline_file, args.control_baseline_sha256),
                   "publicInstall": (args.control_public_install_file, args.control_public_install_sha256)}
    package = bootstrap(args.source_dir, args.source_manifest_sha256, args.historical_tail_source_dir,
        args.native_bridge_source_dir, args.c2_source_dir, getter_directory=args.getter_source_dir,
        control_directory=args.control_source_dir, offline_control_evidence=offline,
        **{name + "_directory": getattr(args, name + "_directory") for name in DEPENDENCY_DIRECTORIES})
    mac = checked_mac_binding(package, request)
    base, files = package["base"], package["tailFiles"]
    operator_sha = sha(package["files"]["tail_r15.py"])
    need(sha(base.regular(Path(__file__).resolve())) == operator_sha, "actual TailR15 entry differs")
    basic = basic_handoff(package)
    if args.command == "custody":
        expected_tail = CONTROL_TAIL_DIRECTORY if package["control"] is not None else SOURCE_DIRECTORY
        need(sys.platform.startswith("linux") and args.source_dir == expected_tail,
             "candidate custody requires the actual Linux installation")
        custody = ROOT / "runtime/docs/handoffs/sol-native-review/with-hosted-custody.sh"
        need(sha(base.regular(custody)) == "43189047799fe57c744a6eeb5cdc0d43a535e0807128f5f71215d07fc7675c0f"
             and not (ROOT / "hosted-review-receipts/.workflow-custody.lock").exists(),
             "existing custody helper/availability differs")
        command = ["/bin/bash", "bash", str(custody), str(ROOT / "hosted-review-receipts"),
                   "/home/runner/work/hugr-orchestra/hugr-orchestra", "--", sys.executable, str(Path(__file__).resolve()),
                   *global_arguments(args), "run", "--packet-sha256", args.packet_sha256]
        os.execv(command[0], command[1:])
        raise AssertionError("execv returned")
    reference = package["ownerReference"]
    if args.command == "run":
        need(args.owner_reference_file is None, "live operations use only the installed owner source")
        canonical_sources(args, package, mac["binding"] if mac else None)
        packet, token = read_private_frame(base, files, sys.stdin.buffer, args.packet_sha256)
        raw = base64.b64decode(packet["preparation"]["base64"], validate=True)
        need(sha(raw) == packet["preparation"]["sha256"], "exact prepared bytes required")
        prepared = json.loads(raw)
        resolve_owner = make_owner_resolver(package, live=True)
        authority = prepared_authority(prepared, reference, resolve_owner)
        context = authority_context(package, authority, live=True)
        handoff, library = bridge(package, authority, context, owner_resolver=resolve_owner, mac=mac)
        with runtime_path(package, authority, packet["phase"], mac=mac) as process:
            result = library["runtime"].execute(packet, context, None, handoff, library["modules"], files,
                args.source_manifest_sha256, operator_sha, owner_token=token,
                signing_stream=sys.stdin, output_stream=sys.stdout)
        result["r15Composition"] = library["composition"]
        result["qualifiedRuntimeProcess"] = process
        print(json.dumps(result, ensure_ascii=False, allow_nan=False))
        if not result["operatorAccepted"] or result["observation"].get("state") in ("attempted", "response-uncertain"):
            raise SystemExit("Retain the actual result; a refusal or uncertain operation never permits automatic retry")
        return
    if args.command == "prepare-candidate":
        need(args.owner_reference_file is None, "candidate preparation already names the exact owner source")
        owner_raw = private_bound(base, args.owner_preparation, args.owner_preparation_sha256)
        owner_ref = reference.descriptor(owner_raw)
        resolve_owner = make_owner_resolver(package, raw=owner_raw)
        _, owner = resolve_owner(owner_ref)
        authority = owner["r15Authority"]
        prepared = None
    else:
        path = args.prior_preparation if args.command in ("prepare-code", "prepare-continuation") else args.preparation
        expected = args.prior_preparation_sha256 if args.command in ("prepare-code", "prepare-continuation") else args.preparation_sha256
        prepared_raw = private_bound(base, path, expected)
        prepared = json.loads(prepared_raw)
        resolve_owner = make_owner_resolver(package, args.owner_reference_file)
        if args.command != "packet":
            authority = prepared_authority(prepared, reference, resolve_owner)
    # A packet is a pure framing operation. Its full prepared evidence is validated on every execution.
    if args.command == "packet":
        reference.compact(prepared)
        context = None
        phases = ("c-attest", "c-supplement", "c-gates", "c-official", "c-official-readback", "c-publish",
                  "code-admit", "code-observe", "continuation-admit", "continuation-observe")
        need(args.phase in phases, "explicit current tail phase required")
        value = {"schema": "sol-native-tail-operation-r15", "phase": args.phase,
                 "preparation": {"sha256": sha(prepared_raw), "base64": base64.b64encode(prepared_raw).decode()}}
        if args.phase in ("code-observe", "continuation-observe"):
            need(args.expected_seq is None, "moving observation cannot fix a parent head")
        else:
            baseline = package["nativeEnv"]["common"].BASELINE
            need(type(args.expected_seq) is int and args.expected_seq > baseline, "actual later parent head required")
            value["expectedSequence"] = args.expected_seq
        official = (args.official_run, args.official_job, args.official_attempt)
        if args.phase == "c-official-readback":
            need(all(type(item) is int and item > 0 for item in official), "actual official run/job/attempt required")
            value["official"] = dict(zip(("runID", "jobID", "attempt"), official))
        else:
            need(all(item is None for item in official), "official identity only belongs to readback")
        name = args.phase + "-packet.private.json"
        encoded = package["c2Package"]["support"].encoded
    else:
        context = authority_context(package, authority)
        handoff, library = bridge(package, authority, context, owner_resolver=resolve_owner)
        prep, modules, source, runtime = (library[key] for key in ("prep", "modules", "source", "runtime"))
        if prepared is not None:
            prep.validate(prepared, context, handoff, modules, files, args.source_manifest_sha256, operator_sha)
        if args.command in ("capture", "sign-c"):
            if args.command == "sign-c":
                function = adapted_function(base, files, "sign_c", [
                    ("__import__('tail_prepare_r13').unpack", "prep.unpack")], {"prep": prep})
                result = function(args, prepared, handoff, modules, files, context, source)
            else:
                function = adapted_function(base, files, "capture", [
                    ("sol-v11-tail-r13-operation-result", "sol-native-tail-operation-result-r15"),
                    ("__import__('tail_runtime_r13').completion_links", "runtime.completion_links"),
                    ("names = {'c-attest':'candidate-diagnostic-attestation.json',",
                     "names = {'c-supplement':'candidate-c2-supplement-readback.json', 'c-attest':'candidate-diagnostic-attestation.json',"),
                ], {"runtime": runtime, "bound": lambda path, digest: private_bound(base, path, digest)},
                    renames=(("r13Provenance", "r15Provenance"), ("-r13-provenance.json", "-r15-provenance.json")))
                response = json.loads(private_bound(base, args.response, args.response_sha256))
                reference.check_operation(prepared["links"]["ownerPreparation"], response)
                getter_required = prepared["getterSourceQualification"] is not None
                if response["phase"] == "c-publish":
                    original_raw, _ = prep.unpack(prepared["links"], "heldObservation")
                    qualification_raw, _ = prep.unpack(prepared["links"], "c2Qualification")
                    publication = response["observation"]["result"]
                    original = response["r14C2Publication"]
                    control_required = prepared.get("controlSourceQualification") is not None
                    c2_package, getter, control = package["c2Package"], package["getter"], package["control"]
                    if control_required:
                        c2_package, getter, control = getter["adapter"].bind_control_contexts(
                            control, getter, c2_package, prepared["controlSourceQualification"])
                    package["c2"].check_publication(original, publication, original_raw, qualification_raw,
                        c2_package["support"], c2_package["gate"])
                    need(("getterAddendumPublication" in response) == getter_required,
                         "Getter publication evidence must match the accepted work card")
                    if getter_required:
                        getter_raw, _ = prep.unpack(prepared["links"], "getterQualification")
                        getter["adapter"].check_publication(response["getterAddendumPublication"], publication,
                            original_raw, getter_raw, original, getter["context"], getter["entry"], package["c2"])
                    control_required = prepared.get("controlSourceQualification") is not None
                    need(("controlAddendumPublication" in response) == control_required,
                         "Control publication must match native addendum")
                    if control_required:
                        control_raw, _ = prep.unpack(prepared["links"], "controlQualification")
                        package["getter"]["adapter"].check_control_publication(
                            response["controlAddendumPublication"], publication, original_raw, control_raw, original,
                            response["getterAddendumPublication"], getter_raw, control, package["c2"])
                result = function(args, prepared, context, handoff, modules, files,
                                  args.source_manifest_sha256, operator_sha, prep)
                if response["phase"] == "c-publish":
                    handoff["io"].output(args.out, "candidate-c2-publication-readback.json",
                                         prep.encoded(response["r14C2Publication"]))
                    if getter_required:
                        handoff["io"].output(args.out, "candidate-typeerror-publication-readback.json",
                                             prep.encoded(response["getterAddendumPublication"]))
                    if control_required:
                        handoff["io"].output(args.out, "candidate-coercion-publication-readback.json",
                                             prep.encoded(response["controlAddendumPublication"]))
            print(json.dumps(result, ensure_ascii=False, allow_nan=False))
            return
        kind = args.command.removeprefix("prepare-")
        if kind == "candidate":
            links = {key: prep.descriptor(base.bound(path, digest)) for key, path, digest in (
                ("firstDispatch", args.first_dispatch, args.first_dispatch_sha256),
                ("heldObservation", args.held, args.held_sha256),
                ("c2Qualification", args.c2_qualification, args.c2_qualification_sha256))}
            links = {"ownerPreparation": prep.descriptor(owner_raw) if args.inline_owner_preparation else owner_ref,
                     **links}
            getter_path, getter_pin = args.getter_qualification_proof, args.getter_qualification_proof_sha256
            need((getter_path is None) == (getter_pin is None), "Paired getter qualification path and digest required")
            if getter_path is not None:
                links["getterQualification"] = prep.descriptor(base.bound(getter_path, getter_pin))
            control_path, control_pin = args.control_qualification_proof, args.control_qualification_proof_sha256
            need((control_path is None) == (control_pin is None), "Paired control qualification path and digest required")
            if control_path is not None:
                links["controlQualification"] = prep.descriptor(base.bound(control_path, control_pin))
        else:
            need(prepared["kind"] == ("candidate" if kind == "code" else "code"), "previous phase differs")
            links = dict(prepared["links"])
            if kind == "code":
                links["publicationResult"] = prep.descriptor(private_bound(base, args.publication_result, args.publication_result_sha256))
            else:
                links["codeObservationResult"] = prep.descriptor(private_bound(base, args.code_observation_result, args.code_observation_result_sha256))
        value = prep.build(kind, links, context, handoff, modules, files, args.source_manifest_sha256, operator_sha)
        name = "prepared-" + kind + "-r15.json"
        encoded = prep.encoded
    args.out.mkdir(mode=0o700, exist_ok=True)
    raw = encoded(value)
    need(len(raw) <= PRIVATE_EVIDENCE_LIMIT, "Tail preparation or packet exceeds the private evidence limit")
    basic["io"].output(args.out, name, raw)
    print(json.dumps({"phase": args.command, "path": str(args.out / name), "bytes": len(raw), "sha256": sha(raw),
                      "nativeInputSubmitted": False, "nativeVerdictCreated": False}))

if __name__ == "__main__":
    main()
