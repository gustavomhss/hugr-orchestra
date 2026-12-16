"""Build an offline platform wheel from an already built runtime and supervisor."""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import stat
import sys
import sysconfig
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CATALOG = ROOT.parents[1] / "abi" / "catalog"


def project() -> bytes:
    """Emit concrete Python declarations during packaging, never in a consumer."""
    def read(name):
        return json.loads((CATALOG / f"{name}.json").read_text(encoding="utf-8"))

    api, types, layouts, values = map(read, ["api", "types", "layouts", "values"])
    if types["incomplete"] or api["abi"] != [1, 0] or api["calling_convention"] != "C":
        raise ValueError("Expected a complete Fabric ABI 1.0 catalog")
    records = {"ApiInfoV1": api["negotiation"]["fixed"]}
    for section in ("fixed", "prefix"):
        for source in (types, layouts):
            records.update(source[section])
    for alias, source in types["shared"].items():
        records[alias] = records[source]
    scalar = {f"uint{n}_t": f"c.c_uint{n}" for n in (8, 16, 32, 64)}
    scalar.update(size_t="c.c_size_t")
    for alias, target in types["scalars"].items():
        scalar[alias] = scalar[target]
    for target, aliases in types["references"].items():
        scalar.update({alias: scalar[target] for alias in aliases})

    def ctype(t):
        if isinstance(t, dict):
            (mode, target), = t.items()
            if mode not in ("const", "mut"):
                raise ValueError(f"Unsupported pointer mode {mode}")
            return "c.c_void_p" if target == "void" else f"c.POINTER({ctype(target)})"
        if t in scalar:
            return scalar[t]
        if t not in records:
            raise ValueError(f"Unresolved reference {t}")
        return t

    out = ['"""Generated Fabric 1.0 ctypes declarations."""', 'import ctypes as c']
    out.extend(f"class {name}(c.Structure): pass" for name in records)
    pending = dict(records)
    while pending:
        before = len(pending)
        for name, fields in tuple(pending.items()):
            if any(isinstance(t, str) and t in pending for _, t in fields):
                continue
            args = ", ".join(f"({key!r},{ctype(t)})" for key, t in fields)
            out.append(f"{name}._fields_ = [{args}]")
            del pending[name]
        if len(pending) == before:
            raise ValueError("Recursive by-value ABI records")
    out.append("class Api(c.Structure):\n    _fields_ = [")
    slots = sorted(api["slots"])
    if [slot[0] for slot in slots] != list(range(1, 45)):
        raise ValueError("Missing or duplicate mandatory ABI slots")
    total = 0
    for _, name, spec in slots:
        if "direct" in spec:
            args = spec["direct"]
        else:
            args = api["submit"]["first"] + spec["submit"] + api["submit"]["last"]
        total += len(args)
        signature = ", ".join([ctype(api["returns"])] + [ctype(t) for _, t in args])
        out.append(f"        ({name!r},c.CFUNCTYPE({signature})),")
    if total != 217:
        raise ValueError("ABI parameter inventory drift")
    out.append("    ]")
    out.extend([f"values = {values['values']!r}", f"flags = {values['flags']!r}",
                f"kind = { {name: v['id'] for name, v in values['KIND'].items()}!r}",
                f"subject = { {name: v['id'] for name, v in values['SUBJECT'].items()}!r}",
                f"row = { {name: v['id'] for name, v in values['ROW'].items()}!r}",
                f"symbol = {api['negotiation']['symbol']!r}"])
    return ("\n".join(out) + "\n").encode()


def layout(version: str) -> tuple[str, str, str, str]:
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:\.dev[0-9]+)?", version):
        raise ValueError("Invalid development version")
    platform = sysconfig.get_platform().replace("-", "_").replace(".", "_")
    tag = f"py3-none-{platform}"
    stem = f"hugr_fabric-{version}"
    lib = {"win32": "fabric_runtime_abi.dll", "darwin": "libfabric_runtime_abi.dylib",
           "linux": "libfabric_runtime_abi.so"}[sys.platform]
    supervisor = "hugr-fabric-supervisor" + (".exe" if sys.platform == "win32" else "")
    return stem, tag, lib, supervisor


def build(profile: Path, output: Path, version: str) -> Path:
    stem, tag, lib, supervisor = layout(version)
    output.mkdir(exist_ok=True, parents=True)
    wheel = output / f"{stem}-{tag}.whl"
    files = {f"hugr_fabric/{p.name}": p.read_bytes()
             for p in (ROOT / "hugr_fabric").iterdir() if p.suffix in {".py", ".pyi"} or p.name == "py.typed"}
    files["hugr_fabric/_abi.py"] = project()
    for name in (lib, supervisor):
        files[f"hugr_fabric/_native/{name}"] = (profile / name).read_bytes()
    hashes = {name: hashlib.sha256(files[f"hugr_fabric/_native/{name}"]).hexdigest()
              for name in (lib, supervisor)}
    files["hugr_fabric/_abi.py"] += f"native_hashes = {hashes!r}\n".encode()
    info = f"{stem}.dist-info"
    files[f"{info}/METADATA"] = (
        f"Metadata-Version: 2.1\nName: hugr-fabric\nVersion: {version}\n"
        "Requires-Python: >=3.10\nSummary: HuGR Fabric runtime bindings\n\n").encode()
    files[f"{info}/WHEEL"] = (
        f"Wheel-Version: 1.0\nGenerator: hugr-fabric\nRoot-Is-Purelib: false\nTag: {tag}\n").encode()
    records = []
    for path, data in sorted(files.items()):
        digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode()
        records.append(f"{path},sha256={digest},{len(data)}")
    files[f"{info}/RECORD"] = ("\n".join(records + [f"{info}/RECORD,,", ""])).encode()
    with zipfile.ZipFile(wheel, "x") as archive:
        for path, data in sorted(files.items()):
            entry = zipfile.ZipInfo(path)
            entry.create_system = 3
            mode = 0o755 if path.endswith("/" + supervisor) else 0o644
            entry.external_attr = (stat.S_IFREG | mode) << 16
            archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
    return wheel


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--version", default="0.1.0.dev0")
    options = parser.parse_args()
    print(build(options.profile, options.output, options.version))
