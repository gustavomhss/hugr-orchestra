#!/usr/bin/env python3
"""Package explicitly selected public evidence bytes; do not execute source code."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path


def digest(value):
    return hashlib.sha256(value).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("spec")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    spec = json.loads(Path(args.spec).read_text())
    out_root = Path(args.output)
    summaries = []
    for unit in spec["units"]:
        out = out_root / unit["directory"]
        out.mkdir(parents=True, exist_ok=False)
        (out / "blocks").mkdir()
        request = unit["request"]
        (out / "request.md").write_text(request)
        packet = bytearray(("# gene11-continuation / " + unit["id"] +
            "\n\nPREPARED_NOT_FROZEN_NOT_DISPATCHED. Preparation-time state only.\n\n" + request + "\n").encode())
        sections = []
        for section in unit["sections"]:
            source = Path(section["source_path"]).read_bytes()
            if len(source) != section["source_bytes"] or digest(source) != section["source_sha256"]:
                raise ValueError("Source identity mismatch: " + section["id"])
            a, b = section.get("source_span", [0, len(source)])
            if not (0 <= a <= b <= len(source)):
                raise ValueError("Invalid source span")
            literal = source[a:b]
            literal.decode("utf-8")
            provenance = {k: v for k, v in section.items() if k != "id"}
            descriptor = {"id": section["id"], "bytes": len(literal), "sha256": digest(literal), "provenance": provenance}
            packet.extend(("\nBEGIN_LITERAL " + section["id"] + "\n" +
                json.dumps(descriptor, ensure_ascii=False, separators=(",", ":")) + "\n\n").encode())
            start = len(packet)
            packet.extend(literal)
            end = len(packet)
            packet.extend(("\nEND_LITERAL " + section["id"] + "\n").encode())
            sections.append({**descriptor, "packet_literal_span": [start, end]})
        packet.extend(b"\nEND_PREPARED_PACKET. Not a delivery FIM.\n")
        packet = bytes(packet)
        if len(packet) > 90000:
            raise ValueError("Finite packet exceeds 90000 bytes: " + unit["id"])
        (out / "packet.md").write_bytes(packet)
        blocks = []
        start = 0
        while start < len(packet):
            end = min(start + 22000, len(packet))
            if end < len(packet):
                newline = packet.rfind(b"\n", start + 16000, end)
                if newline >= 0:
                    end = newline + 1
                while True:
                    try:
                        packet[start:end].decode("utf-8")
                        break
                    except UnicodeDecodeError:
                        end -= 1
            data = packet[start:end]
            number = len(blocks) + 1
            path = f"blocks/block-{number:03}.md"
            (out / path).write_bytes(data)
            blocks.append({"number": number, "path": path, "packet_span": [start, end], "bytes": len(data), "sha256": digest(data)})
            start = end
        if b"".join((out / block["path"]).read_bytes() for block in blocks) != packet:
            raise ValueError("Block reconstruction mismatch")
        manifest = {
            "schema": "genesis.finite-public-evidence-unit/v1", "execution_id": "gene11-continuation",
            "unit_id": unit["id"], "state": "PREPARED_NOT_FROZEN_NOT_DISPATCHED",
            "candidate_id": spec["candidate_id"], "recorded_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "source_archive": spec["source_archive"], "packet_bytes": len(packet), "packet_sha256": digest(packet),
            "sections": sections, "blocks": blocks, "literal_identity_and_reconstruction": "PASS",
            "product_or_evidence_code_executed": False, "criterion_cell_decisions": 0, "new_runtime_operations": 0,
        }
        (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
        summaries.append({"directory": unit["directory"], "id": unit["id"], "bytes": len(packet), "sha256": digest(packet), "sections": len(sections), "blocks": len(blocks)})
    print(json.dumps(summaries, ensure_ascii=False))


if __name__ == "__main__":
    main()
