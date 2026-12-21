"""Verify an extracted hosted Atlas benchmark and calculate nearest-rank p95 from raw rows."""
import hashlib
import json
import math
import pathlib
import struct
import sys

root = pathlib.Path(sys.argv[1])
snapshot = sys.argv[2]
limits = {"indexedFirstUsefulMap": 2000, "cachedScope": 500, "localSelection": 100}
finished = sorted(root.rglob("atlas-performance-receipt.json"))
assert len(finished) == 3
rows = {op: [] for op in limits}
repeats = []
image_classes = {}
for file in finished:
    receipt = json.loads(file.read_text())
    assert receipt["state"] == "collected" and not receipt["errors"] and receipt["error"] is None
    assert receipt["runnerRepeats"] == 3 and len(receipt["samples"]) == 102
    index = receipt["repeatEachIndex"]
    assert index not in {record["index"] for record in repeats}
    ready = receipt["native"]["ready"]
    index_file = receipt["native"]["indexArtifact"]
    manifest = receipt["native"]["readManifest"]
    assert manifest["code"]["revision"] == snapshot and manifest["manifestId"] == ready["manifestId"]
    repeats.append({
        "index": index, "receiptSha256": hashlib.sha256(file.read_bytes()).hexdigest(),
        "manifestId": ready["manifestId"], "nodes": ready["catalogObjects"], "edges": ready["catalogEdges"],
        "indexedDocuments": ready["indexedDocuments"], "indexBytes": index_file["bytes"], "indexSha256": index_file["sha256"],
        "consistency": manifest["consistency"]["state"],
    })
    for op in limits:
        selected = [row for row in receipt["samples"] if row["operation"] == op]
        assert sorted(row["index"] for row in selected) == list(range(34))
        for row in selected:
            assert row["state"] == "observed" and row["usefulBitmapReceiptMs"] >= row["domReadyObservationMs"] >= 0
            bitmap = file.parent / pathlib.Path(row["bitmap"]["path"]).name
            data = bitmap.read_bytes()
            sha = hashlib.sha256(data).hexdigest()
            assert len(data) == row["bitmap"]["bytes"] and sha == row["bitmap"]["sha256"]
            assert data[:8] == b"\x89PNG\r\n\x1a\n" and struct.unpack(">II", data[16:24]) == (1440, 900)
            category = image_classes.setdefault(sha, {"repeats": set(), "operations": set(), "path": str(bitmap.relative_to(root)), "n": 0})
            category["n"] += 1
            category["repeats"].add(index)
            category["operations"].add(op)
            rows[op].append(row)
assert sorted(record["index"] for record in repeats) == [0, 1, 2]
assert len({(r["manifestId"], r["indexSha256"]) for r in repeats}) == 1

def percentile(values, fraction):
    return sorted(values)[math.ceil(len(values) * fraction) - 1]

operations = {}
for op, entries in rows.items():
    bitmap = [row["usefulBitmapReceiptMs"] for row in entries]
    dom = [row["domReadyObservationMs"] for row in entries]
    assert len(bitmap) == 102
    record = {
        "observations": len(bitmap), "targetMs": limits[op], "bitmapP95Ms": percentile(bitmap, 0.95),
        "domP95Ms": percentile(dom, 0.95),
        "meetsNumericBitmapTarget": percentile(bitmap, 0.95) <= limits[op],
        "minimumBitmapMs": min(bitmap),
    }
    if op != "indexedFirstUsefulMap":
        intervals = [row["eventTiming"].get("durationIntervalMs") for row in entries]
        valid = [i for i in intervals if i is not None]
        record["eventTimingIntervalsObserved"] = len(valid)
        record["eventTimingP95Ms"] = {edge: percentile([v[edge] for v in valid], 0.95) for edge in ("lower", "upper")} if len(valid) == len(bitmap) else None
    operations[op] = record

for evidence in image_classes.values():
    evidence["repeats"] = sorted(evidence["repeats"])
    evidence["operations"] = sorted(evidence["operations"])
print(json.dumps({"snapshot": snapshot, "repeats": repeats, "operations": operations, "bitmapClasses": image_classes,
                  "qualification": "NUMERIC_ONLY_PENDING_VISUAL_REVIEW"}, indent=2))
