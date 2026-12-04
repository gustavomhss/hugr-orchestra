"""Preserve every original ZIP member losslessly; inspect data only, never run product code."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import tarfile
import zipfile


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--zip", required=True, type=Path)
    parser.add_argument("--artifact-metadata", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--extract", type=Path)
    args = parser.parse_args()
    metadata = json.loads(args.artifact_metadata.read_bytes())
    original = args.zip.read_bytes()
    assert len(original) == metadata["size_in_bytes"]
    assert "sha256:" + sha(original) == metadata["digest"]
    assert metadata["workflow_run"]["id"] == 47120442714
    assert metadata["workflow_run"]["head_sha"] == "da05126944a4f4a6cd1f19eebe0f24e20a2d37a0"
    args.output.mkdir(parents=True, exist_ok=True)
    name = "r34-navigation-originals.tar.xz"
    archive_path = args.output / name
    files = []
    with zipfile.ZipFile(args.zip) as archive:
        assert archive.testzip() is None
        members = [entry for entry in archive.infolist() if not entry.is_dir()]
        assert len({entry.filename for entry in members}) == len(members)
        with tarfile.open(archive_path, "w:xz", preset=9) as preserved:
            for entry in sorted(members, key=lambda item: item.filename):
                path = PurePosixPath(entry.filename)
                assert not path.is_absolute() and ".." not in path.parts
                data = archive.read(entry)
                info = tarfile.TarInfo(entry.filename)
                info.size = len(data)
                info.mode = 0o644
                info.mtime = 0
                preserved.addfile(info, io.BytesIO(data))
                files.append({"path": entry.filename, "bytes": len(data), "sha256": sha(data)})
                if args.extract:
                    target = args.extract.joinpath(*path.parts)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if target.exists():
                        assert target.read_bytes() == data
                    else:
                        target.write_bytes(data)
        with tarfile.open(archive_path, "r:xz") as preserved:
            restored = preserved.getmembers()
            assert [entry.name for entry in restored] == [entry["path"] for entry in files]
            for entry, expected in zip(restored, files, strict=True):
                source = preserved.extractfile(entry)
                assert source is not None
                data = source.read()
                assert data == archive.read(entry.name)
                assert len(data) == expected["bytes"] and sha(data) == expected["sha256"]
    packed = archive_path.read_bytes()
    parts = []
    # Each part's base64 representation fits the GitHub MCP request limit.
    part_size = 8_388_606
    if len(packed) > part_size:
        for index, start in enumerate(range(0, len(packed), part_size), 1):
            data = packed[start:start + part_size]
            part_name = name + f".part{index:02d}"
            (args.output / part_name).write_bytes(data)
            parts.append({"path": part_name, "bytes": len(data), "sha256": sha(data)})
        assert b"".join((args.output / part["path"]).read_bytes() for part in parts) == packed
    result = {
        "schema": "atlas-r34-navigation-original-preservation-v1",
        "runId": 47120442714,
        "artifactId": metadata["id"],
        "source": "02525d3cfdf4d4b6a7ebd1ab46160cf9a13f4c7d",
        "snapshot": "da05126944a4f4a6cd1f19eebe0f24e20a2d37a0",
        "productBase": "1dd9750e2698020ba2c7b4c49f14a02303f8d4a0",
        "sourceZipBytes": len(original),
        "sourceZipSha256": sha(original),
        "githubDigestMatched": True,
        "zipCRC": "PASS",
        "archive": name,
        "archiveBytes": len(packed),
        "archiveSha256": sha(packed),
        "parts": parts,
        "scope": "Every original member of the GitHub Actions ZIP, unchanged bytes and relative path; no exclusions or deduplication. Tar header metadata normalized for deterministic packaging.",
        "restoration": "Concatenate ordered parts if present; unpack xz-compressed tar. Every restored member was compared byte-for-byte with the original ZIP member.",
        "qualification": "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT",
        "memberCount": len(files),
        "memberBytes": sum(entry["bytes"] for entry in files),
        "files": files,
        "analysisScriptSha256": sha(Path(__file__).read_bytes()),
    }
    (args.output / "preservation.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({key: result[key] for key in ("artifactId", "sourceZipBytes", "sourceZipSha256", "archiveBytes", "archiveSha256", "memberCount", "memberBytes", "parts")}))


if __name__ == "__main__":
    main()
