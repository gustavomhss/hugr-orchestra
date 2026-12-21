"""Reduce the preserved R35 selection timings without executing or modifying the benchmark."""

import hashlib
import json
import lzma
import math
import tempfile
import zipfile
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def distribution(values):
    ranked = sorted(values)
    return {
        "n": len(ranked),
        "minMs": round(ranked[0], 3),
        "p50Ms": round(ranked[math.ceil(0.50 * len(ranked)) - 1], 3),
        "p95Ms": round(ranked[math.ceil(0.95 * len(ranked)) - 1], 3),
        "maxMs": round(ranked[-1], 3),
    }


def main():
    evidence = Path(__file__).resolve().parents[2]
    protocol = json.loads((evidence / "performance-protocol.json").read_bytes())
    preservation_root = evidence / "r35/performance"
    preserved = json.loads((preservation_root / "preservation.json").read_bytes())
    parts = preserved["xz"]["parts"]
    require(len(parts) == 1, "Expected the one preserved R35 XZ part")
    part = (preservation_root / parts[0]["path"]).read_bytes()
    require(len(part) == parts[0]["bytes"] and digest(part) == parts[0]["sha256"], "XZ identity mismatch")
    original = preserved["source"]
    receipt_hashes = {
        member["path"]: member["sha256"]
        for member in preserved["members"]
        if member["path"].endswith("/atlas-performance-receipt.json")
    }
    with tempfile.TemporaryFile() as restored, lzma.open(preservation_root / parts[0]["path"]) as compressed:
        sha = hashlib.sha256()
        while chunk := compressed.read(1024 * 1024):
            sha.update(chunk)
            restored.write(chunk)
        require(restored.tell() == original["bytes"] and sha.hexdigest() == original["sha256"], "ZIP identity mismatch")
        with zipfile.ZipFile(restored) as archive:
            receipts = {}
            for path, expected in receipt_hashes.items():
                raw = archive.read(path)
                require(digest(raw) == expected, f"Receipt identity mismatch for {path}")
                receipt = json.loads(raw)
                repeat = receipt["repeatEachIndex"]
                require(receipt["state"] == "collected" and repeat not in receipts, "Incomplete or duplicated repeat")
                receipts[repeat] = receipt
    require(sorted(receipts) == list(range(protocol["profile"]["runnerRepeats"])), "Repeat population mismatch")
    per_repeat = protocol["sampling"]["samplesPerOperationPerRepeat"]
    selection_rows = []
    for repeat, receipt in sorted(receipts.items()):
        selections = [row for row in receipt["samples"] if row["operation"] == "localSelection"]
        require(sorted(row["index"] for row in selections) == list(range(per_repeat)), f"Sample population mismatch in repeat {repeat}")
        for row in selections:
            timing = row["eventTiming"]
            require(row["state"] == "observed" and timing["state"] == "EVENT_AND_SYNCHRONOUS_SEMANTICS_BOUND",
                    "Sample without observed bitmap and bound event")
            click = row["input"]["eventTimeStamp"]
            require(timing["captured"]["timeStamp"] == click and timing["timeOrigin"] == row["timeOrigin"] == row["input"]["timeOrigin"],
                    "Click or browser clock mismatch")
            matched = [event for event in timing["entries"] if event["startTime"] == click]
            require(len(matched) == 1, "Expected one original click event")
            event = matched[0]
            dom = row["domReadyObservationMs"]
            bitmap = row["usefulBitmapReceiptMs"]
            dispatch_end = event["processingEnd"] - click
            require(0 <= event["processingStart"] - click <= dispatch_end <= dom <= bitmap, "Invalid browser timing sequence")
            selection_rows.append({
                "queue": event["processingStart"] - click,
                "dispatch": event["processingEnd"] - event["processingStart"],
                "dispatchEndToDomObservation": dom - dispatch_end,
                "domObservationToBitmapReceipt": bitmap - dom,
                "domObservation": dom,
                "bitmapReceipt": bitmap,
                "eventTimingLower": timing["durationIntervalMs"]["lower"],
                "eventTimingUpper": timing["durationIntervalMs"]["upper"],
            })
    target = protocol["operations"]["localSelection"]["budgetP95ms"]
    result = {
        "kind": "historical-r35-selection-intervals",
        "protocol": protocol["id"],
        "originalZipSha256": original["sha256"],
        "receiptSha256s": sorted(receipt_hashes.values()),
        "selectionTargetMs": target,
        "sampleCount": len(selection_rows),
        "percentile": "nearest rank; compute intervals per row before sorting",
        "intervals": {name: distribution([row[name] for row in selection_rows]) for name in selection_rows[0]},
        "domToBitmapIntervalsAboveTarget": sum(row["domObservationToBitmapReceipt"] > target for row in selection_rows),
    }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
