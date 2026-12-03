"""Preserve an Actions ZIP losslessly; inspect/extract data without product execution."""
from pathlib import Path, PurePosixPath
from zipfile import ZipFile
import argparse
import hashlib
import json
import lzma
import shutil
import stat


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def preserve(source, destination, extracted, expected_sha, expected_bytes):
    assert source.stat().st_size == expected_bytes, "ZIP byte length differs from GitHub"
    assert digest(source) == expected_sha, "ZIP digest differs from GitHub"
    assert not extracted.exists() or not any(extracted.iterdir()), "Extraction destination must be empty"
    destination.mkdir(parents=True, exist_ok=True)
    extracted.mkdir(parents=True, exist_ok=True)
    inventory = []
    with ZipFile(source) as archive:
        infos = archive.infolist()
        names = [entry.filename for entry in infos]
        assert len(names) == len(set(names)), "Duplicate ZIP paths"
        assert archive.testzip() is None, "ZIP CRC verification failed"
        for entry in infos:
            name = PurePosixPath(entry.filename)
            assert not name.is_absolute() and ".." not in name.parts, "Unsafe ZIP path"
            assert not stat.S_ISLNK(entry.external_attr >> 16), "Symlink ZIP entry"
            if entry.is_dir():
                continue
            target = extracted.joinpath(*name.parts)
            assert target.resolve().is_relative_to(extracted.resolve()), "ZIP path escapes destination"
            data = archive.read(entry)
            assert len(data) == entry.file_size
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            sha = hashlib.sha256(data).hexdigest()
            assert digest(target) == sha
            inventory.append({"path": entry.filename, "bytes": len(data), "sha256": sha,
                              "zipCrc32": f"{entry.CRC:08x}", "zipCompressedBytes": entry.compress_size})
    print(json.dumps({"state": "original-members-extracted-and-verified", "files": len(inventory),
                      "extracted": str(extracted), "zipSha256": expected_sha}), flush=True)
    packed = destination / "r35-performance-original.zip.xz"
    with source.open("rb") as incoming, lzma.open(packed, "wb", preset=6) as outgoing:
        shutil.copyfileobj(incoming, outgoing)
    restored = hashlib.sha256()
    restored_bytes = 0
    with lzma.open(packed, "rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            restored.update(chunk)
            restored_bytes += len(chunk)
    assert restored.hexdigest() == expected_sha and restored_bytes == expected_bytes
    parts = []
    part_size = 8_388_606  # Divisible by three for lossless bounded base64 upload chunks.
    with packed.open("rb") as stream:
        index = 1
        while data := stream.read(part_size):
            part = destination / f"r35-performance-original.zip.xz.part{index:02d}"
            part.write_bytes(data)
            parts.append({"path": part.name, "bytes": len(data), "sha256": digest(part)})
            index += 1
    joined = hashlib.sha256()
    joined_bytes = 0
    for part in parts:
        data = (destination / part["path"]).read_bytes()
        joined.update(data)
        joined_bytes += len(data)
    assert joined.hexdigest() == digest(packed) and joined_bytes == packed.stat().st_size
    result = {
        "schema": "atlas-r35-lossless-original-zip-preservation-v1",
        "source": {"name": source.name, "bytes": expected_bytes, "sha256": expected_sha},
        "zipCrcVerified": True,
        "originalZipBytesRestoredAndVerified": True,
        "fileCount": len(inventory),
        "uncompressedMemberBytes": sum(row["bytes"] for row in inventory),
        "xz": {"name": packed.name, "bytes": packed.stat().st_size, "sha256": digest(packed),
               "parts": parts, "concatenationVerified": True},
        "members": inventory,
        "method": "Concatenate the ordered parts, decompress XZ, and verify the resulting original ZIP digest before extraction.",
        "originalReceiptsModified": False,
        "productTestBuildExecution": False,
    }
    output = destination / "preservation.json"
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    packed.unlink()  # Ordered parts retain the verified compressed bytes; avoid a duplicate deliverable.
    return {"manifest": str(output), "files": len(inventory), "zipBytes": expected_bytes,
            "xzBytes": joined_bytes, "parts": parts, "extracted": str(extracted)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("extracted", type=Path)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--bytes", type=int, required=True)
    args = parser.parse_args()
    print(json.dumps(preserve(args.source, args.destination, args.extracted, args.sha256, args.bytes), indent=2))
