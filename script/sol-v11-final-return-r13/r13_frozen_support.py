"""Explicit loaders for unchanged, separately qualified offline primitives."""
import ast
import hashlib
from pathlib import Path
import types

HERE = Path(__file__).resolve().parent
PINS = {
    "index_stat_epoch_r13.py": "7b9a9481b409bd84f97a239eaaf1a067e082bf3a7cf7e8d2c3b6081df122e454",
    "validate_final_return_v11.py": "88ba00a2224510a1562009690f9c58564c665ddfbbf698defae71b4722e9bd03",
    "test_final_return_v11.py": "c36b17acb4088368c5afe6a0f1c3c8d20e1f3efa93d65d306eb9d7f8c363282d",
    "original-contract.json": "b49280c75703cbf61596cdbd299712ccd0716f5956491a7a7eb60bf087b4ab0b",
    "qualified_credential_r12.py": "89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55",
    "credential_cold_remote_r13.py": "f6798c550c8d6cdc1f5751eba1654d70092f1893cf8c03ace7e2f213ad588af3",
    "transport_contract_r13.py": "5cb7951cf20603f9b766e02082e654f99b8ee85d8694d4a0fa2dba3b4d376d6b",
    "restore_helper_r13.py": "5a9735da4d7bb74108d8cdb070a6a1739e8050929a6523b07bbbbed1df47fff2",
    "native_recovery_contract_r13.py": "1926983315adc13ab57f560c82601070de4b440d935a2a3d2c2d43b0e19983f3",
}
V11_HOST = {"runID": 46870857460, "jobID": 143434617692, "attempt": 2}
DELTA_HOST = {"runID": 46811122274, "jobID": 143221740085, "attempt": 1}


def checked_sources(directory=None):
    directory = HERE / "qualified" if directory is None else Path(directory)
    sources = {}
    for name, expected in PINS.items():
        path = directory / name
        if not path.is_absolute() or path.resolve(strict=True) != path:
            raise ValueError("Qualified source must have a physical absolute path")
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError("Qualified source bytes changed: " + name)
        sources[name] = raw
    return directory, sources


def module_from(raw, path, name, injected=None):
    module = types.ModuleType(name)
    module.__file__ = str(path)
    if injected:
        module.__dict__.update(injected)
    exec(compile(raw, str(path), "exec"), module.__dict__)
    return module


def load(directory=None):
    directory, sources = checked_sources(directory)
    def one(name, label):
        return module_from(sources[name], directory / name, label)
    base = one("validate_final_return_v11.py", "r13_base_return")
    credential = one("qualified_credential_r12.py", "r13_offline_credential")
    transport = one("transport_contract_r13.py", "r13_offline_transport")
    restoration = one("restore_helper_r13.py", "r13_offline_restoration")
    recovery = one("native_recovery_contract_r13.py", "r13_offline_recovery")
    index_epoch = one("index_stat_epoch_r13.py", "r13_offline_index_epoch")
    source = sources["credential_cold_remote_r13.py"].decode()
    for statement in ("import qualified_credential_r12 as q\n", "import transport_contract_r13 as t\n"):
        if source.count(statement) != 1:
            raise ValueError("Qualified COLD dependency import adaptation is not unique")
        source = source.replace(statement, "", 1)
    cold = module_from(source, directory / "credential_cold_remote_r13.py", "r13_offline_cold",
                       {"q": credential, "t": transport})
    return types.SimpleNamespace(base=base, credential=credential, transport=transport,
                                 restoration=restoration, recovery=recovery, cold=cold, index_epoch=index_epoch,
                                 raw=sources, directory=directory)


def function_text(raw, name):
    source = raw.decode()
    tree = ast.parse(source)
    found = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == name]
    if len(found) != 1:
        raise ValueError("Expected exactly one unchanged base function")
    return ast.get_source_segment(source, found[0]) + "\n"


def authority_checker(support, operator_sha):
    """Only three function-local substitutions; historical qualifier globals stay intact."""
    if not support.base.digest(operator_sha):
        raise ValueError("Actual qualified r13 handoff operator source is required")
    source = function_text(support.raw["validate_final_return_v11.py"], "check_v11_authority")
    changes = (
        ("owner.get('scriptSHA256') == OWNER_REPLY_SOURCE_SHA",
         "owner.get('scriptSHA256') == _r13_handoff_source"),
        ("dispatch.get('operatorSourceSHA256') == FIRST_TASK_SOURCE_SHA",
         "dispatch.get('operatorSourceSHA256') == _r13_handoff_source"),
        ("state.get(k) == host[v]", "state.get(k) == _r13_v11_source_host[v]"),
    )
    for old, new in changes:
        if source.count(old) != 1:
            raise ValueError("Qualified authority attribution adaptation is not unique")
        source = source.replace(old, new, 1)
    namespace = dict(support.base.__dict__)
    namespace.update(_r13_handoff_source=operator_sha, _r13_v11_source_host=V11_HOST)
    exec(compile(source, "<r13-explicit-authority-attribution>", "exec"), namespace)
    return namespace["check_v11_authority"]


def completed_cold_evidence(support, binding, mapping, restored, hashes, raw_files, source_manifest_sha):
    """Validate retained immutable proof with the frozen checker; never measure a live host.

    Its file reader is confined to these three already hash-checked evidence bytes.
    No process, database, provider, clock-based expiry gate or native method is called.
    """
    cold, q = support.cold, support.credential
    expected = {
        cold.GATE_FILE: raw_files["gate"],
        cold.OUT / "cold-inspection-readback-r13.json": raw_files["inspection"],
        cold.OUT / "cold-rehydration-readback-r13.json": raw_files["rehydration"],
    }
    opened = []
    original_reader = q.regular
    def retained(path, private=False, limit=1024 * 1024 * 1024):
        if path not in expected or not private:
            raise ValueError("Offline COLD checker requested an undeclared evidence file")
        raw = expected[path]
        if not isinstance(raw, bytes) or len(raw) > limit:
            raise ValueError("Retained COLD evidence exceeds the qualified reader bound")
        opened.append(path)
        return raw, None
    q.regular = retained
    try:
        result = cold.completed_evidence(binding, mapping, restored,
                                          source_manifest_sha=source_manifest_sha, hashes=hashes)
    except q.Refused as error:
        raise ValueError("Retained COLD proof refused: " + str(error)) from None
    finally:
        q.regular = original_reader
    if len(opened) != 3 or set(opened) != set(expected):
        raise ValueError("Offline COLD evidence file roster differs")
    return result
