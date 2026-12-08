#!/usr/bin/env python3
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import pathlib
import shutil
import subprocess
import tarfile
import zipfile
from typing import Any

EXPECTED = {
    "archive_sha256": "85167f57e8c723fa9ac6ed07d98fd6681341613be840534477385adcb89759c8",
    "package_sha256": "9356cefcb4a1db413e67869a855fd082536476fb18ff7784dde39f051e9b407b",
    "candidate_id": "e59490a968311b5ec8dbc4236e9b5f54d013b8f738ca9808f8daa667c001ff10",
    "prepared_sha256": "4043f34cef29c2480d6586c352470b1c8e740d0863dca035da7ef410e45373a3",
    "prepared_bytes": 348951,
    "manifest": "96f735525c18d4d77f43af003cd9f9bbbc2766f3ee78b147bf2fecd422e9cdd2",
}
EXPECTED_ROOT = pathlib.Path("/workspace/scratch/7b5d6430f420/genesis-s2/runtime-work/source-root")
PREFIX = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh"
PACKAGE = f"{PREFIX}/s2/native-package.json"


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def write_json(path: pathlib.Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def safe_extract(archive_path: pathlib.Path, destination: pathlib.Path) -> None:
    with zipfile.ZipFile(archive_path) as archive:
        destination_real = destination.resolve()
        for member in archive.infolist():
            name = pathlib.PurePosixPath(member.filename)
            if name.is_absolute() or ".." in name.parts:
                raise RuntimeError(f"unsafe-archive-member:{member.filename}")
            mode = (member.external_attr >> 16) & 0o170000
            if mode == 0o120000:
                raise RuntimeError(f"archive-symlink:{member.filename}")
            target = (destination / pathlib.Path(*name.parts)).resolve()
            if target != destination_real and destination_real not in target.parents:
                raise RuntimeError(f"archive-escape:{member.filename}")
        archive.extractall(destination)


def decode_custody(activation: pathlib.Path, root: pathlib.Path, out: pathlib.Path) -> dict[str, Any]:
    index = json.loads((activation / "donor-binding-custody.json").read_text(encoding="utf-8"))
    chunks: list[bytes] = []
    part_receipts: list[dict[str, Any]] = []
    for number in range(1, 7):
        source = activation / f"donor-binding-part-{number:02d}.json"
        record = json.loads(source.read_text(encoding="utf-8"))
        raw = base64.b64decode(record["data"], validate=True)
        observed = {"path": source.name, "bytes": len(raw), "sha256": digest(raw)}
        if observed["bytes"] != record["bytes"] or observed["sha256"] != record["sha256"]:
            raise RuntimeError(f"custody-part-mismatch:{source.name}")
        chunks.append(raw)
        part_receipts.append(observed)

    compressed = b"".join(chunks)
    if digest(compressed) != index["compressed_sha256"]:
        raise RuntimeError("custody-compressed-mismatch")
    decoded = gzip.decompress(compressed)
    if digest(decoded) != index["decoded_sha256"]:
        raise RuntimeError("custody-decoded-mismatch")
    payload = json.loads(decoded)
    if not isinstance(payload, dict):
        raise RuntimeError("custody-payload-not-map")

    member_receipts: list[dict[str, Any]] = []
    members_dir = out / "custody/members"
    for name, encoded in sorted(payload.items()):
        if not isinstance(name, str) or not isinstance(encoded, str):
            raise RuntimeError("custody-member-shape")
        relative = pathlib.PurePosixPath(name)
        if relative.is_absolute() or ".." in relative.parts:
            raise RuntimeError(f"custody-member-path:{name}")
        raw = base64.b64decode(encoded, validate=True)
        expected = index["members"].get(name)
        if not isinstance(expected, dict) or len(raw) != expected["bytes"] or digest(raw) != expected["sha256"]:
            raise RuntimeError(f"custody-member-mismatch:{name}")
        for base in (members_dir, root):
            target = base.joinpath(*relative.parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
        member_receipts.append({"path": name, "bytes": len(raw), "sha256": digest(raw)})

    approval_path = members_dir / "s2/root-donor-binding/approval.json"
    approval = json.loads(approval_path.read_text(encoding="utf-8"))
    receipt = {
        "parts": part_receipts,
        "compressed_bytes": len(compressed),
        "compressed_sha256": digest(compressed),
        "decoded_bytes": len(decoded),
        "decoded_sha256": digest(decoded),
        "members": member_receipts,
        "candidate_id": approval.get("candidate_id"),
        "contract": approval.get("contract"),
    }
    write_json(out / "custody-receipt.json", receipt)
    return approval


def run(command: list[str], cwd: pathlib.Path, stdout_path: pathlib.Path, stderr_path: pathlib.Path) -> int:
    result = subprocess.run(command, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    stdout_path.write_bytes(result.stdout)
    stderr_path.write_bytes(result.stderr)
    return result.returncode


def parse_json_output(path: pathlib.Path) -> Any:
    text = path.read_text(encoding="utf-8").strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        for line in reversed(text.splitlines()):
            try:
                return json.loads(line)
            except json.JSONDecodeError:
                continue
    return None


def cas_inventory(root: pathlib.Path, out: pathlib.Path) -> dict[str, Any]:
    atlas = root / ".atlas"
    cas_root = atlas / "cas"
    files = sorted(path for path in cas_root.glob("*/*") if path.is_file()) if cas_root.is_dir() else []
    inventory = {
        "cas_files": len(files),
        "cas_bytes": sum(path.stat().st_size for path in files),
        "paths": [
            {
                "path": path.relative_to(atlas).as_posix(),
                "bytes": path.stat().st_size,
                "sha256": digest(path.read_bytes()),
            }
            for path in files
        ],
    }
    write_json(out / "cas-inventory.json", inventory)
    if atlas.is_dir():
        with tarfile.open(out / "s2-recovered-atlas.tar.gz", "w:gz") as archive:
            archive.add(atlas, arcname=".atlas", recursive=True)
    return inventory


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", type=pathlib.Path, required=True)
    parser.add_argument("--activation", type=pathlib.Path, required=True)
    parser.add_argument("--atlas-runtime", type=pathlib.Path, required=True)
    parser.add_argument("--out", type=pathlib.Path, required=True)
    args = parser.parse_args()

    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    archive = args.archive.resolve()
    activation = args.activation.resolve()
    atlas_runtime = args.atlas_runtime.resolve()
    root = EXPECTED_ROOT

    infrastructure = {
        "archive_exists": archive.is_file(),
        "activation_exists": activation.is_dir(),
        "atlas_runtime_exists": atlas_runtime.is_dir(),
    }
    if not all(infrastructure.values()):
        write_json(out / "final-gate.json", {
            "schema": "atlas-genesis-s2-final-replay/v2",
            "verdict": "INFRA_FAILURE",
            "infrastructure": infrastructure,
        })
        return 2

    archive_raw = archive.read_bytes()
    infrastructure["archive_digest_exact"] = digest(archive_raw) == EXPECTED["archive_sha256"]
    if not infrastructure["archive_digest_exact"]:
        write_json(out / "final-gate.json", {
            "schema": "atlas-genesis-s2-final-replay/v2",
            "verdict": "INFRA_FAILURE",
            "infrastructure": infrastructure,
        })
        return 2

    parent = root.parents[2]
    shutil.rmtree(parent, ignore_errors=True)
    parent.mkdir(parents=True, exist_ok=True)
    safe_extract(archive, parent)
    package_path = root / PACKAGE
    infrastructure.update({
        "root_exact": root.resolve() == EXPECTED_ROOT,
        "package_exists": package_path.is_file(),
        "package_digest_exact": package_path.is_file() and digest(package_path.read_bytes()) == EXPECTED["package_sha256"],
        "oversized_app_session_present": (root / f"{PREFIX}/s2/inputs/app-session-tree.json").is_file(),
        "oversized_design_tui_present": (root / f"{PREFIX}/s2/inputs/design-tui-tree.json").is_file(),
    })
    if not all(infrastructure.values()):
        write_json(out / "final-gate.json", {
            "schema": "atlas-genesis-s2-final-replay/v2",
            "verdict": "INFRA_FAILURE",
            "infrastructure": infrastructure,
        })
        return 2

    if (root / ".atlas").is_dir():
        shutil.copytree(root / ".atlas", out / "historical-partial-atlas")
    shutil.rmtree(root / ".atlas", ignore_errors=True)
    shutil.rmtree(root / ".git", ignore_errors=True)

    approval = decode_custody(activation, root, out)
    first_entries = approval["decisions"][0]["entries"]
    second_entries = approval["decisions"][1]["entries"]
    expected_entries = {
        row["key"]: {"inputs": row["inputs"], "result": row["result"]}
        for row in first_entries
    }
    infrastructure.update({
        "approval_candidate_exact": approval.get("candidate_id") == EXPECTED["candidate_id"],
        "two_decisions": len(approval.get("decisions", [])) == 2,
        "decision_entries_agree": first_entries == second_entries,
        "expected_entry_count": len(expected_entries) == 13,
    })

    preflight_out = out / "workspace-preflight.stdout.txt"
    preflight_err = out / "workspace-preflight.stderr.txt"
    preflight_rc = run(
        ["bun", "-e", "await import('@atlas/knowledge'); await import('@atlas/kernel'); console.log('ATLAS_WORKSPACE_OK')"],
        atlas_runtime,
        preflight_out,
        preflight_err,
    )
    infrastructure["atlas_workspace_resolves"] = preflight_rc == 0 and "ATLAS_WORKSPACE_OK" in preflight_out.read_text(encoding="utf-8", errors="replace")
    write_json(out / "infrastructure.json", infrastructure)
    if not all(infrastructure.values()):
        final = {
            "schema": "atlas-genesis-s2-final-replay/v2",
            "verdict": "INFRA_FAILURE",
            "infrastructure": infrastructure,
            "no_more_historical_search": False,
        }
        write_json(out / "final-gate.json", final)
        print("ATLAS_GENESIS_S2_FINAL_GATE=" + json.dumps(final, sort_keys=True))
        return 2

    prepare_stdout = out / "prepare.stdout.json"
    prepare_stderr = out / "prepare.stderr.txt"
    prepared_path = out / "prepared.json"
    prepare_rc = run(
        ["bun", "scripts/genesis-native.ts", "prepare", str(root), PACKAGE, str(prepared_path)],
        atlas_runtime,
        prepare_stdout,
        prepare_stderr,
    )
    (out / "prepare.exit-code").write_text(f"{prepare_rc}\n", encoding="utf-8")

    prepare_checks: dict[str, bool] = {
        "prepare_exit_zero": prepare_rc == 0,
        "prepared_exists": prepared_path.is_file(),
    }
    observed: dict[str, Any] = {}
    if prepared_path.is_file():
        raw = prepared_path.read_bytes()
        prepared = json.loads(raw)
        candidate = prepared["candidate"]
        entries = {
            row["key"]: {"inputs": row["inputs_id"], "result": row["artifact"]["result"]}
            for row in candidate["entries"]
        }
        observed = {
            "candidate_id": prepared["candidate_id"],
            "prepared_sha256": digest(raw),
            "prepared_bytes": len(raw),
            "repo_root": candidate["repo_root"],
            "observed_head": candidate["observed_head"],
            "transport_sha256": candidate["transport"]["sha256"],
            "contract": candidate["contract"],
            "entry_count": len(entries),
            "entries": entries,
        }
        prepare_checks.update({
            "candidate_id_exact": prepared["candidate_id"] == EXPECTED["candidate_id"],
            "prepared_sha256_exact": digest(raw) == EXPECTED["prepared_sha256"],
            "prepared_bytes_exact": len(raw) == EXPECTED["prepared_bytes"],
            "repo_root_exact": candidate["repo_root"] == str(root),
            "observed_head_exact": candidate["observed_head"] is None,
            "transport_exact": candidate["transport"]["sha256"] == EXPECTED["package_sha256"],
            "contract_exact": candidate["contract"] == approval["contract"],
            "entries_exact": entries == expected_entries,
            "entry_count_exact": len(entries) == 13,
        })
    prepare_verdict = "RECOVERED_EXACTLY" if all(prepare_checks.values()) else "HOLD_NON_PORTABLE"
    prepare_gate = {
        "schema": "atlas-genesis-s2-replay-gate/v2",
        "verdict": prepare_verdict,
        "checks": prepare_checks,
        "observed": observed,
        "stderr": prepare_stderr.read_text(encoding="utf-8", errors="replace")[-8000:],
    }
    write_json(out / "prepare-gate.json", prepare_gate)
    print("ATLAS_GENESIS_S2_PREPARE_GATE=" + json.dumps(prepare_gate, sort_keys=True))

    publish_checks: dict[str, bool] = {"prepare_recovered_exactly": prepare_verdict == "RECOVERED_EXACTLY"}
    publication = None
    publish_rc = 125
    publish_stdout = out / "publish.stdout.json"
    publish_stderr = out / "publish.stderr.txt"
    if prepare_verdict == "RECOVERED_EXACTLY":
        publish_rc = run(
            ["bun", "scripts/genesis-native.ts", "publish", str(root), str(prepared_path), "s2/root-donor-binding/approval.json"],
            atlas_runtime,
            publish_stdout,
            publish_stderr,
        )
        publication = parse_json_output(publish_stdout)
    else:
        publish_stderr.write_text("publish-not-run: prepare gate held\n", encoding="utf-8")
    (out / "publish.exit-code").write_text(f"{publish_rc}\n", encoding="utf-8")

    publish_checks.update({
        "publish_exit_zero": publish_rc == 0,
        "publish_output_exists": publish_stdout.is_file(),
        "publish_json": isinstance(publication, dict),
    })
    if isinstance(publication, dict):
        publish_checks.update({
            "publication_kind": publication.get("kind") == "publication-attempt",
            "candidate_id_exact": publication.get("candidate_id") == EXPECTED["candidate_id"],
            "ownership_manifest_exact": publication.get("ownership") == EXPECTED["manifest"],
            "emitted": publication.get("emission", {}).get("ok") is True
            and publication.get("emission", {}).get("data", {}).get("emitted") is True,
        })

    inventory = cas_inventory(root, out)
    verdict = "RECOVERED_EXACTLY" if all(prepare_checks.values()) and all(publish_checks.values()) else "HOLD_NON_PORTABLE"
    final = {
        "schema": "atlas-genesis-s2-final-replay/v2",
        "verdict": verdict,
        "infrastructure": infrastructure,
        "prepare": prepare_gate,
        "publish_checks": publish_checks,
        "publication": publication,
        "publish_stderr": publish_stderr.read_text(encoding="utf-8", errors="replace")[-8000:],
        "cas": inventory,
        "no_more_historical_search": verdict == "HOLD_NON_PORTABLE",
        "next": "PACKAGE_AND_CONTINUE_RECOVERY" if verdict == "RECOVERED_EXACTLY" else "GOVERNED_REBUILD",
    }
    write_json(out / "final-gate.json", final)
    summary = {
        "verdict": verdict,
        "candidate_id": observed.get("candidate_id"),
        "prepared_sha256": observed.get("prepared_sha256"),
        "ownership": publication.get("ownership") if isinstance(publication, dict) else None,
        "cas_files": inventory["cas_files"],
        "cas_bytes": inventory["cas_bytes"],
        "failed_prepare_checks": [key for key, value in prepare_checks.items() if not value],
        "failed_publish_checks": [key for key, value in publish_checks.items() if not value],
        "next": final["next"],
    }
    print("ATLAS_GENESIS_S2_FINAL_GATE=" + json.dumps(summary, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
