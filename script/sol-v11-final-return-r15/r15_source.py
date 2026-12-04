"""Verified source loading for the offline R15 final return adapter."""
import builtins
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import types

SCHEMA = "sol-native-final-return-source-r15"
ENTRY = "validate_final_return_r15.py"
HISTORICAL_FINAL = "0d904286c5bb60c3d0d3668a24a3df984ce46390c641a43498ce7902b3281e25"
HISTORICAL_TAIL = "6396c53180cb95ba0a26b377f8730894525af8efaaddd5f20d24222769811911"
C2_MANIFEST = "ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b"
CONFIG = {
    "nativeBridge": ("sol-native-recovery-bridge-source-r15", "native_bridge_r15.py"),
    "restorer": ("sol-native-restorer-source-r15", "driver_r15.py"),
    "credentials": ("sol-native-credentials-source-r15", "credential_cold_r15.py"),
    "credentialRenewal": ("sol-credential-renew-source-r15", "credential_renew_r15.py"),
    "getterC2": ("sol-c2-typeerror-source-r15", "typeerror_getter_r15.py"),
    "nativeR6": ("sol-native-c2-round-validation-envelope-source-r14-r6", "native_c2_round_r14.py"),
    "historicalHandoff": ("sol-v11-handoff-r13-source-package", "handoff_r13.py"),
    "handoffR14": ("sol-native-handoff-source-r14", "handoff_r14.py"),
    "legacyRestorer": ("sol-v11-transport-restore-source-r13", "driver_r13.py"),
    "historicalFinal": ("sol-v11-final-return-r13-source-package", "validate_final_return_r13.py"),
    "tail": ("sol-native-tail-source-r15", "tail_r15.py"),
    "c2": ("sol-c2-supplement-source-r14", "c2_supplement_r14.py"),
    "historicalTail": ("sol-v11-tail-r13-source-package", "tail_r13.py"),
}
FROZEN = {
    "nativeR6": "348a3889409d8828c43f2e8bedf3818f7416791adfae9b0edf5a6930baadc972",
    "historicalHandoff": "5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be",
    "handoffR14": "0872cf97567541edf7949dcd5c2db8287b31ef2ada2467b7e8737937b8760b97",
    "legacyRestorer": "14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab",
    "historicalFinal": HISTORICAL_FINAL, "historicalTail": HISTORICAL_TAIL, "c2": C2_MANIFEST,
}


def need(ok, message):
    if not ok:
        raise ValueError("Final R15 source: " + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def read(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "physical source path required")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1
             and before.st_uid == os.getuid() and 0 <= before.st_size <= 64 * 1024 * 1024,
             "bounded regular owner source required")
        raw = stream.read(64 * 1024 * 1024 + 1)
        after = os.fstat(stream.fileno())
    fields = ("st_dev", "st_ino", "st_mode", "st_nlink", "st_uid", "st_size", "st_mtime_ns", "st_ctime_ns")
    need(len(raw) == before.st_size and all(getattr(before, k) == getattr(after, k)
         == getattr(path.lstat(), k) for k in fields), "source changed during read")
    return raw


def verified(directory, expected, schema, entry):
    directory = Path(directory)
    need(directory.is_absolute() and directory.resolve(strict=True) == directory
         and re.fullmatch("[a-f0-9]{64}", expected or ""), "actual source directory and manifest pin required")
    raw = read(directory / "source-manifest.json")
    need(sha(raw) == expected, "source manifest changed")
    manifest = json.loads(raw)
    legacy = schema == "sol-v11-transport-restore-source-r13"
    if legacy:
        need(expected == FROZEN["legacyRestorer"] and manifest.get("schema") == schema
             and manifest.get("revision") == 2 and manifest.get("expectedTestCount") == 42
             and entry == "driver_r13.py", "Exact historical restorer format required")
    else:
        need(manifest.get("schema") == schema and manifest.get("entrypoint") == entry
             and type(manifest.get("testCount")) is int and manifest["testCount"] > 0,
             "source schema, entrypoint or actual test contract differs")
    files = {}
    for row in manifest["files"]:
        name = row["file" if legacy else "path"]
        path = PurePosixPath(name)
        need(isinstance(name, str) and not path.is_absolute() and str(path) == name
             and all(x not in ("", ".", "..") for x in name.split("/"))
             and name not in files and name != "source-manifest.json",
             "unsafe or duplicate source member")
        content = read(directory / name)
        need(type(row["bytes"]) is int and len(content) == row["bytes"] and sha(content) == row["sha256"],
             "source member changed: " + name)
        files[name] = content
    need(entry in files, "source entrypoint absent")
    return {"directory": directory, "manifest": manifest, "manifestRaw": raw,
            "manifestSHA256": expected, "files": files}


def module(name, raw, path, dependencies=None):
    """Bind peer imports to verified isolated buffers without modifying old module globals."""
    value = types.ModuleType(name)
    value.__file__ = str(path)
    imports = dict(dependencies or {})
    original = builtins.__import__
    def importing(target, globals=None, locals=None, fromlist=(), level=0):
        if level == 0 and target in imports:
            return imports[target]
        return original(target, globals, locals, fromlist, level)
    value.__dict__["__builtins__"] = dict(vars(builtins), __import__=importing)
    exec(compile(raw, str(path), "exec"), value.__dict__)
    return value


def load_package(directory, expected, paths, dependencies):
    """Read verified source packages only. No live guard, database or operation is called."""
    own = verified(directory, expected, SCHEMA, ENTRY)
    config = dict(CONFIG)
    if "controlAddendum" in dependencies:
        config["controlAddendum"] = ("sol-control-addendum-source-r15", "coercion_addendum_r15.py")
    need(set(paths) == set(dependencies) == set(config), "Exact explicit dependency directories and pins required")
    need(all(dependencies[name] == value for name, value in FROZEN.items()),
         "Preserved source generations changed")
    need(own["manifest"]["externalDependencies"] == dependencies,
         "Actual dependency graph differs from the separately qualified final package")
    ext = {name: verified(paths[name], dependencies[name], *config[name]) for name in sorted(config)}
    native = ext["nativeBridge"]
    np = native["manifest"]["dependencies"]
    need(np == {name: dependencies[name] for name in
         ("nativeR6", "historicalHandoff", "handoffR14", "restorer", "credentials", "legacyRestorer")},
         "Native bridge dependency graph differs")
    need(native["manifest"].get("credentialRenewalManifestSHA256") == dependencies["credentialRenewal"]
         and native["manifest"].get("additiveC2ManifestSHA256") == dependencies["getterC2"],
         "Native bridge renewal and additive C2 pins must match Final's qualified dependencies")
    old = ext["historicalFinal"]
    old_entry = module("retained_final_r5_entry", old["files"]["validate_final_return_r13.py"],
                       old["directory"] / "validate_final_return_r13.py")
    historical = old_entry.load_package(HISTORICAL_FINAL, old["directory"])
    native_entry = module("qualified_native_bridge_for_final_r15", native["files"]["native_bridge_r15.py"],
                           native["directory"] / "native_bridge_r15.py")
    env = native_entry.bootstrap(native["directory"], native["manifestSHA256"],
        restorer_directory=paths["restorer"], credentials_directory=paths["credentials"],
        native_directory=paths["nativeR6"], historical_handoff_directory=paths["historicalHandoff"],
        handoff_directory=paths["handoffR14"], legacy_directory=paths["legacyRestorer"])
    if "controlAddendum" in ext:
        need(native["manifest"].get("controlAddendumSourceManifestSHA256") == ext["controlAddendum"]["manifestSHA256"],
             "native control source pin differs")
        native_entry.configure_control(env, ext["controlAddendum"]["directory"], paths["c2"], paths["getterC2"])
        need(callable(env.get("checkControlAddendumProof")), "qualified native control checker missing")
    handoff = module("qualified_handoff_for_final_r15", native["files"]["handoff_bridge_r15.py"],
                      native["directory"] / "handoff_bridge_r15.py", {"bridge_common_r15": env["common"]})
    bridge = handoff.bootstrap_handoff(env, native["manifestSHA256"])
    cp = ext["c2"]; cf = cp["files"]; cd = cp["directory"]
    cq = module("qualified_r15_c2_qualification", cf["qualification_r14.py"], cd / "qualification_r14.py")
    cs = module("qualified_r15_c2_support", cf["c2_supplement_r14.py"], cd / "c2_supplement_r14.py")
    cg = module("qualified_r15_c2_gate", cf["candidate_gate_r14.py"], cd / "candidate_gate_r14.py",
                {"qualification_r14": cq})
    tc = module("qualified_r15_tail_c2", ext["tail"]["files"]["tail_c2_r14.py"],
                ext["tail"]["directory"] / "tail_c2_r14.py")
    tail = ext["tail"]; tf = tail["files"]; td = tail["directory"]
    te = module("qualified_tail_entry_for_final_r15", tf["tail_r15.py"], td / "tail_r15.py")
    ta = module("qualified_tail_adapter_for_final_r15", tf["tail_adapter_r15.py"], td / "tail_adapter_r15.py")
    owner_reference = module("qualified_tail_owner_reference_for_final_r15", tf["tail_owner_reference.py"],
                             td / "tail_owner_reference.py")
    getter = ext["getterC2"]; gd = getter["directory"]
    gr = module("qualified_getter_entry_for_final_r15", getter["files"]["typeerror_getter_r15.py"],
                gd / "typeerror_getter_r15.py")
    ga = module("qualified_tail_getter_adapter_for_final_r15", tf["additive_tail.py"],
                td / "additive_tail.py")
    context = gr.load_source(gd, getter["manifestSHA256"], cd)
    tail_dependencies = {"nativeSourceManifestSHA256": native["manifestSHA256"],
        "historicalTailManifestSHA256": HISTORICAL_TAIL, "c2SourceManifestSHA256": C2_MANIFEST,
        "getterSourceManifestSHA256": getter["manifestSHA256"]}
    control = None
    if "controlAddendum" in ext:
        addition = ext["controlAddendum"]
        need(native["manifest"].get("controlAddendumSourceManifestSHA256") == addition["manifestSHA256"],
             "native and Final control source pins differ")
        tail_dependencies["controlSourceManifestSHA256"] = addition["manifestSHA256"]
        control_entry = module("qualified_control_addendum_for_final_r15", addition["files"]["coercion_addendum_r15.py"],
                               addition["directory"] / "coercion_addendum_r15.py")
        control_context = control_entry.load_source(addition["directory"], addition["manifestSHA256"], cd, gd)
        need(control_context["files"] == addition["files"], "complete control source roster differs")
        control = {"entry": control_entry, "context": control_context}
    need(context["files"] == getter["files"] and te.GETTER_MANIFEST == getter["manifestSHA256"]
         and ("controlAddendum" in ext or te.NATIVE_MANIFEST == native["manifestSHA256"])
         and tail["manifest"]["externalDependencies"] == tail_dependencies,
         "Tail current, historical and additive C2 composition differs")
    renewal = ext["credentialRenewal"]
    renew_evidence = module("qualified_credential_renewal_for_final_r15", renewal["files"]["renewal_evidence.py"],
                            renewal["directory"] / "renewal_evidence.py")
    tail_package = {"nativeEnv": env, "nativePin": native["manifestSHA256"], "handoffModule": handoff, "nativeFiles": native["files"],
        "adapter": ta, "ownerReference": owner_reference, "tailFiles": ext["historicalTail"]["files"],
        "tailDirectory": ext["historicalTail"]["directory"], "c2": tc,
        "c2Package": {"context": cp, "support": cs, "gate": cg, "qualifier": cq},
        "getter": {"context": context, "entry": gr, "adapter": ga}, "control": control}
    modules = {name: module("final_r15_" + name, own["files"][name + ".py"],
                           Path(directory) / (name + ".py")) for name in
               ("r15_history_evidence", "r15_transport_evidence", "r15_authority_evidence",
                "r15_tail_evidence", "r15_evidence")}
    if control is not None:
        modules["control_addendum_evidence"] = module("final_control_addendum_evidence",
            own["files"]["control_addendum_evidence.py"], Path(directory) / "control_addendum_evidence.py")
    return types.SimpleNamespace(sourceDirectory=Path(directory), sourceManifestSHA256=expected,
        sourceManifest=own["manifest"], sourceManifestRaw=own["manifestRaw"], sourceBuffers=own["files"],
        historical=historical, oldEntry=old_entry, external=ext, nativeEntry=native_entry,
        nativeEnv=env, handoff=handoff, handoffBridge=bridge,
        handoffAuthority=bridge["authority"], handoffSource=bridge["source"],
        handoffPrep=bridge["prep"], handoffModules=bridge["modules"], handoffFiles=bridge["files"],
        renewalEvidence=renew_evidence, c2Support=cs, c2Gate=cg, c2Qualifier=cq, tailC2=tc,
        tailEntry=te, tailPackage=tail_package, **modules)
