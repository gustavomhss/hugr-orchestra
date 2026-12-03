"""Offline R33 ResourceTiming analysis. Never imports or executes product code.

Every interval is computed within one navigation before aggregation. Quantiles
use the frozen nearest-rank convention; no percentile is subtracted from another.
"""
from pathlib import Path
from collections import Counter
from urllib.parse import urlparse
import hashlib
import json
import math

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "performance-evidence"
OUTPUT = ROOT / "r34-ui-analysis/resource-waits.json"


def digest(value):
    return hashlib.sha256(value).hexdigest()


def one(resources, predicate, label):
    matches = [(index, resource) for index, resource in enumerate(resources) if predicate(resource)]
    assert len(matches) == 1, (label, len(matches))
    return {"resourceIndex": matches[0][0], "resource": matches[0][1]}


def timing_valid(resource):
    fields = [resource[key] for key in ["startTime", "requestStart", "responseStart", "responseEnd"]]
    assert all(isinstance(value, (int, float)) and math.isfinite(value) for value in fields)
    assert 0 <= fields[0] <= fields[1] <= fields[2] <= fields[3], fields
    assert resource["responseStatus"] == 200, resource["name"]


def summary(rows, metrics=None):
    result = {}
    for metric in metrics or rows[0]["pairedMilliseconds"]:
        ordered = sorted(rows, key=lambda row: row["pairedMilliseconds"][metric])
        values = [row["pairedMilliseconds"][metric] for row in ordered]
        ranks = {"p50": math.ceil(len(values) * 0.50), "p95": math.ceil(len(values) * 0.95)}
        result[metric] = {
            "n": len(values), "min": values[0], "max": values[-1], "mean": sum(values) / len(values),
            **{key: values[rank - 1] for key, rank in ranks.items()},
            "nearestRanks": ranks,
            "p95Witness": {key: ordered[ranks["p95"] - 1][key] for key in ["repeatEachIndex", "sampleIndex"]},
        }
    return result


receipts = sorted(EVIDENCE.rglob("atlas-performance-receipt.json"))
assert len(receipts) == 3
inputs = []
rows = []
for path in receipts:
    raw = path.read_bytes()
    receipt = json.loads(raw)
    repeat = receipt["repeatEachIndex"]
    navigations = [sample for sample in receipt["samples"] if sample["operation"] == "indexedFirstUsefulMap"]
    assert len(navigations) == 34
    assert sorted(sample["index"] for sample in navigations) == list(range(34))
    assert receipt["state"] == "collected"
    inputs.append({
        "path": str(path.relative_to(ROOT)), "bytes": len(raw), "sha256": digest(raw),
        "repeatEachIndex": repeat, "navigationCount": len(navigations),
        "sourceBinding": receipt["native"]["binding"],
        "protocol": receipt["protocol"], "protocolSha256": receipt["protocolSha256"],
        "receiptQualificationUnchanged": receipt["qualification"],
    })
    for sample in navigations:
        assert sample["state"] == "observed"
        resources = sample["resources"]
        snapshot = one(resources, lambda value: urlparse(value["name"]).path == "/api/atlas/snapshot", "snapshot")
        workspace = one(resources, lambda value: urlparse(value["name"]).path.startswith("/assets/workspace-") and
                        urlparse(value["name"]).path.endswith(".js"), "workspace JS")
        css = one(resources, lambda value: urlparse(value["name"]).path.startswith("/assets/workspace-") and
                  urlparse(value["name"]).path.endswith(".css"), "workspace CSS")
        fonts = [{"resourceIndex": index, "resource": value} for index, value in enumerate(resources)
                 if urlparse(value["name"]).path.lower().endswith((".ttf", ".otf", ".woff", ".woff2"))]
        scripts = [{"resourceIndex": index, "resource": value} for index, value in enumerate(resources)
                   if value["initiatorType"] == "script"]
        assert fonts and scripts
        for entry in [snapshot, workspace, css, *fonts, *scripts]:
            timing_valid(entry["resource"])
        api = snapshot["resource"]
        js = workspace["resource"]
        style = css["resource"]
        latest_font = max(fonts, key=lambda entry: entry["resource"]["responseEnd"])
        latest_script = max(scripts, key=lambda entry: entry["resource"]["responseEnd"])
        font_end = latest_font["resource"]["responseEnd"]
        script_end = latest_script["resource"]["responseEnd"]
        dom = sample["domReadyObservationMs"]
        bitmap = sample["usefulBitmapReceiptMs"]
        assert dom >= max(api["responseEnd"], js["responseEnd"], style["responseEnd"], font_end, script_end)
        category = (
            "before_snapshot_request" if js["responseEnd"] <= api["requestStart"] else
            "before_snapshot_headers" if js["responseEnd"] <= api["responseStart"] else
            "during_snapshot_body" if js["responseEnd"] <= api["responseEnd"] else
            "after_snapshot_body"
        )
        paired = {
            "snapshotStart": api["startTime"],
            "snapshotRequestQueue": api["requestStart"] - api["startTime"],
            "snapshotRequestToHeaders": api["responseStart"] - api["requestStart"],
            "snapshotBodyTransfer": api["responseEnd"] - api["responseStart"],
            "snapshotFetchDuration": api["responseEnd"] - api["startTime"],
            "workspaceStart": js["startTime"],
            "workspaceRequestQueue": js["requestStart"] - js["startTime"],
            "workspaceRequestToHeaders": js["responseStart"] - js["requestStart"],
            "workspaceBodyTransfer": js["responseEnd"] - js["responseStart"],
            "workspaceFetchDuration": js["responseEnd"] - js["startTime"],
            "workspaceStartMinusSnapshotStart": js["startTime"] - api["startTime"],
            "workspaceRequestMinusSnapshotRequest": js["requestStart"] - api["requestStart"],
            "workspaceHeadersMinusSnapshotHeaders": js["responseStart"] - api["responseStart"],
            "workspaceEndMinusSnapshotEnd": js["responseEnd"] - api["responseEnd"],
            "workspaceAvailableLeadBeforeSnapshotEnd": api["responseEnd"] - js["responseEnd"],
            "workspaceDirectDeliveryTailAfterSnapshotEnd": max(0, js["responseEnd"] - api["responseEnd"]),
            "workspaceCssDirectDeliveryTailAfterSnapshotEnd": max(0, style["responseEnd"] - api["responseEnd"]),
            "anyRecordedScriptDirectDeliveryTailAfterSnapshotEnd": max(0, script_end - api["responseEnd"]),
            "anyRecordedFontDirectDeliveryTailAfterSnapshotEnd": max(0, font_end - api["responseEnd"]),
            "latestFontResponseEnd": font_end,
            "snapshotEndToDomObservation": dom - api["responseEnd"],
            "snapshotEndToUsefulBitmapReceipt": bitmap - api["responseEnd"],
            "workspaceEndToDomObservation": dom - js["responseEnd"],
            "snapshotAndWorkspaceJointReadyToDomObservation": dom - max(api["responseEnd"], js["responseEnd"]),
            "allRecordedScriptsFontsWorkspaceCssAndSnapshotReadyToDomObservation":
                dom - max(api["responseEnd"], script_end, font_end, style["responseEnd"]),
            "workspaceAndSnapshotFetchWindowOverlap":
                max(0, min(js["responseEnd"], api["responseEnd"]) - max(js["startTime"], api["startTime"])),
            "domObservation": dom,
            "usefulBitmapReceipt": bitmap,
        }
        rows.append({
            "repeatEachIndex": repeat, "sampleIndex": sample["index"], "operation": sample["operation"],
            "receiptPath": str(path.relative_to(ROOT)), "timeOrigin": sample["timeOrigin"],
            "resourceCount": len(resources), "scriptResourceCount": len(scripts), "fontResourceCount": len(fonts),
            "workspaceDeliveryPhase": category,
            "matchedResources": {"snapshot": snapshot, "workspaceJs": workspace, "workspaceCss": css,
                                 "fonts": fonts, "latestScript": latest_script},
            "pairedMilliseconds": paired,
        })

assert len(rows) == 102
assert sorted(entry["repeatEachIndex"] for entry in inputs) == [0, 1, 2]
assert len({entry["protocolSha256"] for entry in inputs}) == 1
assert len({entry["sourceBinding"]["revision"] for entry in inputs}) == 1
cohort_metrics = ["workspaceRequestToHeaders", "workspaceBodyTransfer", "workspaceFetchDuration",
                  "workspaceEndMinusSnapshotEnd", "snapshotEndToDomObservation", "domObservation"]
cohorts = {}
for category in sorted({row["workspaceDeliveryPhase"] for row in rows}):
    selected = [row for row in rows if row["workspaceDeliveryPhase"] == category]
    cohorts[category] = {"count": len(selected), "perRepeat": dict(Counter(row["repeatEachIndex"] for row in selected)),
                         "metrics": summary(selected, cohort_metrics)}
tails = ["workspaceDirectDeliveryTailAfterSnapshotEnd", "workspaceCssDirectDeliveryTailAfterSnapshotEnd",
         "anyRecordedScriptDirectDeliveryTailAfterSnapshotEnd", "anyRecordedFontDirectDeliveryTailAfterSnapshotEnd"]
report = {
    "schema": "atlas-r34-r33-paired-resource-waits-v1", "state": "OFFLINE_ANALYSIS_COMPLETE",
    "qualification": "RESOURCE_TIMING_ASSOCIATION_ONLY_NOT_A_CAUSAL_OR_PERFORMANCE_ACCEPTANCE_VERDICT",
    "run": "47106624728", "sourceRevision": inputs[0]["sourceBinding"]["revision"],
    "scriptSha256": digest(Path(__file__).read_bytes()), "inputs": inputs,
    "method": [
        "All 102 indexedFirstUsefulMap rows retained: 34 per repeat, no outlier removal or pooling with other operations.",
        "Resources matched by exact snapshot pathname and unique workspace JS/CSS asset path within each sample.",
        "Every subtraction/max/overlap is calculated within one sample and its own navigation timeOrigin before aggregation.",
        "All percentiles use nearest rank ceil(n*p), one based. For n=102, p95 is rank97. No subtraction of percentiles.",
        "Positive responseStart-requestStart is time awaiting headers as exposed by ResourceTiming; it is not pure server CPU time.",
        "Signed endpoint deltas are retained. max(0,end-snapshotEnd) measures only a direct delivery tail after snapshotEnd.",
        "Phase cohorts are defined by event ordering, not inferred causal categories. Their quantiles are descriptive.",
        "Raw matched ResourceTiming records are preserved under each row with source-resource indices; original receipts were not edited.",
    ],
    "coverage": {"navigations": len(rows), "repeats": 3, "allRowsStateObserved": True,
                 "allSelectedResourceTimingsMonotonic": True, "allSelectedResourceStatuses200": True,
                 "resourceCountDistribution": dict(Counter(row["resourceCount"] for row in rows)),
                 "workspaceDecodedBytes": sorted({row["matchedResources"]["workspaceJs"]["resource"]["decodedBodySize"] for row in rows}),
                 "snapshotDecodedBytes": sorted({row["matchedResources"]["snapshot"]["resource"]["decodedBodySize"] for row in rows})},
    "aggregate": summary(rows),
    "perRepeat": {str(repeat): summary([row for row in rows if row["repeatEachIndex"] == repeat]) for repeat in [0, 1, 2]},
    "deliveryPhaseCohorts": cohorts,
    "directDeliveryTails": {metric: {"positiveRows": sum(row["pairedMilliseconds"][metric] > 0 for row in rows),
                                     "maxMs": max(row["pairedMilliseconds"][metric] for row in rows)} for metric in tails},
    "observations": [
        "Workspace JS delivery ended before snapshot responseEnd in all 102 navigations; the recorded CSS, script and font delivery tails after snapshotEnd are also zero.",
        "Workspace JS delivery ended during the snapshot body transfer in 66 navigations; in 28 it ended before snapshot headers, and in 8 before the snapshot request started.",
        "Consequently the observed snapshotEnd-to-DOM residual cannot be assigned to continued delivery of those recorded bytes after snapshotEnd.",
    ],
    "inferences": [
        "Late workspace delivery could postpone its compile/evaluation/mount work until close to data arrival and leave more work after snapshotEnd. ResourceTiming cannot establish that execution ordering.",
        "Workspace and snapshot header waits often overlap and have similar magnitudes. Shared service/scheduling contention is one possible explanation; these records do not isolate server CPU, connection scheduling, browser main-thread work or another bottleneck.",
        "Cohort differences are association only. Early delivery does not remove the residual, and late delivery is not a counterfactual measurement of its contribution.",
    ],
    "notMeasured": ["Module parse/compile/evaluate completion", "Reactive/model construction CPU time", "Exclusive rendering time",
                    "Server request queue or exclusive CPU time", "Physical paint", "Human acceptance", "Causal speedup"],
    "nextDiagnosticQuestions": [
        "In the current R34 trace, when do workspace compile/evaluation and mount run relative to workspace responseEnd and snapshot responseEnd?",
        "Which current sourcemapped stacks dominate the snapshotEnd-to-DOM interval after unwrap has already been applied?",
        "Do the three current diagnostic repeats preserve the same code/index/catalog corpus? Validate that before interpreting their profiles.",
    ],
    "rows": rows,
}
OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
print(json.dumps({"output": str(OUTPUT), "sha256": digest(OUTPUT.read_bytes()), "navigations": len(rows),
                  "cohorts": {key: value["count"] for key, value in cohorts.items()},
                  "directDeliveryTails": report["directDeliveryTails"],
                  "selectedMetrics": {key: report["aggregate"][key] for key in
                                      ["workspaceRequestToHeaders", "workspaceBodyTransfer", "workspaceAvailableLeadBeforeSnapshotEnd",
                                       "snapshotEndToDomObservation", "snapshotStart"]}}, indent=2))
