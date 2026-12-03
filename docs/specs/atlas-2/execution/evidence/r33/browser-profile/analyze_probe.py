"""Offline artifact analysis only. No application, benchmark, or test invocation."""
from pathlib import Path
from collections import Counter, defaultdict
from itertools import combinations
import hashlib
import json

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "repeat0"
RECEIPT = json.loads((DATA / "atlas-browser-profile-receipt.json").read_text())
SOURCES = json.loads((DATA / "atlas-browser-profile-scripts.json").read_text())
SOURCE_BY_ID = {str(s["scriptId"]): s for s in SOURCES}
ALL_SCRIPTS = {str(s["scriptId"]): s for s in RECEIPT["scripts"]}
PROBE_HASH = "2aed9e3bb10b94537c7ba1930f07a90388a04c2aa18164582c69beb0eddf5855"
HASHES = {
    "semantic_probe": PROBE_HASH,
    "playwright_snapshotter": SOURCE_BY_ID["8"]["hash"],
    "playwright_injected_helper": SOURCE_BY_ID["40"]["hash"],
    "bitmap_receipt_reader": SOURCE_BY_ID["157"]["hash"],
}
IDS = {name: {sid for sid, s in ALL_SCRIPTS.items() if s["hash"] == digest}
       for name, digest in HASHES.items()}
IDS["product_bundle"] = {sid for sid, s in ALL_SCRIPTS.items() if "/assets/" in s.get("url", "")}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def merge(intervals):
    result = []
    for start, end in sorted(intervals):
        if end <= start:
            continue
        if result and start <= result[-1][1]:
            result[-1][1] = max(result[-1][1], end)
        else:
            result.append([start, end])
    return result


def duration(intervals):
    return sum(end - start for start, end in merge(intervals))


def intersect(a, b):
    return merge([(max(s, x), min(e, y)) for s, e in merge(a) for x, y in merge(b)
                  if max(s, x) < min(e, y)])


def interval(e):
    return e["ts"], e["ts"] + e["dur"]


def callback_kind(e):
    d = e.get("args", {}).get("data", {})
    fn = d.get("functionName")
    return ("mutation_observer" if not fn and d.get("lineNumber") == 134
            else "performance_observer" if fn == "observer" else fn or "anonymous")


def stats(events):
    values = [e["dur"] for e in events]
    return {
        "count": len(events), "sum_duration_us": sum(values),
        "union_duration_us": duration([interval(e) for e in events]),
        "min_duration_us": min(values) if values else None,
        "max_duration_us": max(values) if values else None,
        "sum_thread_duration_us": sum(e.get("tdur", 0) for e in events),
    }


def cpu_profile(path):
    p = json.loads(path.read_text())
    nodes = {n["id"]: n for n in p["nodes"]}
    parents = {child: n["id"] for n in p["nodes"] for child in n.get("children", [])}
    counts = Counter()
    overlaps = Counter()
    leaves = Counter()
    native_reads = defaultdict(Counter)
    raw_weighted = Counter()
    negative_samples = []
    for i, (nid, delta) in enumerate(zip(p["samples"], p["timeDeltas"])):
        chain = []
        current = nid
        while current is not None:
            chain.append(nodes[current]["callFrame"])
            current = parents.get(current)
        leaf = chain[0]
        leaves[leaf["functionName"]] += 1
        categories = {name for name, ids in IDS.items()
                      if any(str(f.get("scriptId")) in ids for f in chain)}
        for f in chain:
            if str(f.get("scriptId")) in IDS["semantic_probe"]:
                fn = f["functionName"]
                category = ("mutation_observer" if not fn and f.get("lineNumber") == 133
                            else "performance_observer" if fn == "observer" else fn or "anonymous")
                categories.add("probe:" + category)
        for c in categories:
            counts[c] += 1
            raw_weighted[c] += delta
        for a, b in combinations(sorted(categories), 2):
            overlaps[a + " & " + b] += 1
        if leaf["functionName"] in {"getBoundingClientRect", "getComputedStyle", "get scrollTop", "get scrollLeft", "get clientWidth", "get clientHeight", "get offsetWidth", "get offsetHeight"}:
            native_reads[leaf["functionName"]]["all"] += 1
            for c in categories:
                native_reads[leaf["functionName"]][c] += 1
        if delta < 0:
            negative_samples.append({"index": i, "nodeId": nid, "delta_us": delta,
                                     "leaf": leaf, "categories": sorted(categories)})
    return {
        "file": path.name, "sha256": sha(path), "samples": len(p["samples"]),
        "time_deltas_count": len(p["timeDeltas"]),
        "missing_node_references": sum(nid not in nodes for nid in p["samples"]),
        "start_time_us": p["startTime"], "end_time_us": p["endTime"],
        "profile_window_us": p["endTime"] - p["startTime"],
        "first_delta_us": p["timeDeltas"][0],
        "signed_delta_sum_us": sum(p["timeDeltas"]),
        "negative_delta_count": len(negative_samples),
        "negative_delta_sum_us": sum(x["delta_us"] for x in negative_samples),
        "minimum_delta_us": min(p["timeDeltas"]),
        "negative_deltas": negative_samples,
        "inclusive_sample_counts": dict(counts),
        "inclusive_category_overlap_counts": dict(overlaps),
        "native_dom_read_leaf_sample_counts": {k: dict(v) for k, v in native_reads.items()},
        "unattributed_special_leaf_counts": {k: leaves[k] for k in ["(root)", "(program)", "(idle)", "(garbage collector)"]},
        "raw_signed_delta_by_inclusive_category_us_NOT_A_DURATION": dict(raw_weighted),
    }


def aggregate_cpu(profiles):
    fields = ["inclusive_sample_counts", "inclusive_category_overlap_counts", "unattributed_special_leaf_counts"]
    result = {"profiles": len(profiles), "samples": sum(p["samples"] for p in profiles),
              "negative_delta_count": sum(p["negative_delta_count"] for p in profiles),
              "negative_delta_sum_us": sum(p["negative_delta_sum_us"] for p in profiles),
              "first_delta_sum_us": sum(p["first_delta_us"] for p in profiles),
              "signed_delta_sum_us": sum(p["signed_delta_sum_us"] for p in profiles)}
    for field in fields:
        c = Counter()
        for p in profiles:
            c.update(p[field])
        result[field] = dict(c)
    native = defaultdict(Counter)
    for p in profiles:
        for fn, counts in p["native_dom_read_leaf_sample_counts"].items():
            native[fn].update(counts)
    result["native_dom_read_leaf_sample_counts"] = {k: dict(v) for k, v in native.items()}
    return result


def layout_analysis(events, callback_events, windows=None):
    layout = [e for e in events if e.get("ph") == "X" and e.get("name") in ["Layout", "UpdateLayoutTree"]]
    if windows is not None:
        layout = [e for e in layout if any(s <= e["ts"] and e["ts"] + e["dur"] <= f for s, f in windows)]
    by_category = defaultdict(list)
    under_callbacks = []
    details = []
    for e in layout:
        args = e.get("args", {})
        stack = args.get("beginData", {}).get("stackTrace", args.get("data", {}).get("stackTrace", []))
        cats = {name for name, ids in IDS.items() if any(str(f.get("scriptId")) in ids for f in stack)}
        if not cats:
            cats = {"no_matching_source_stack"}
        for c in cats:
            by_category[e["name"] + ":" + c].append(e)
        contained = [c for c in callback_events if c["pid"] == e["pid"] and c["tid"] == e["tid"]
                     and c["ts"] <= e["ts"] and e["ts"] + e["dur"] <= c["ts"] + c["dur"]]
        if contained:
            under_callbacks.append(e)
        details.append({"name": e["name"], "ts_us": e["ts"], "duration_us": e["dur"],
                        "stack_categories": sorted(cats), "probe_callback_containment": bool(contained),
                        "stack": stack})
    return {"count": len(layout), "by_stack_category": {k: stats(v) for k, v in by_category.items()},
            "events_contained_in_probe_callbacks": stats(under_callbacks), "events": details}


def trace_analysis(path):
    all_events = json.loads(path.read_text())["traceEvents"]
    calls = [e for e in all_events if e.get("name") == "FunctionCall" and e.get("ph") == "X"]
    probe = [e for e in calls if str(e.get("args", {}).get("data", {}).get("scriptId")) in IDS["semantic_probe"]]
    clicks = sorted([e for e in all_events if e.get("name") == "EventDispatch"
                     and e.get("args", {}).get("data", {}).get("type") == "click"], key=lambda e: e["ts"])
    windows = [interval(e) for e in clicks]
    callback_types = sorted({callback_kind(e) for e in probe})
    by_kind = {}
    for kind in callback_types:
        matching = [e for e in probe if callback_kind(e) == kind]
        by_kind[kind] = stats(matching)
        by_kind[kind]["union_duration_inside_click_dispatch_us"] = duration(intersect([interval(e) for e in matching], windows))
    rows = []
    for i, click in enumerate(clicks):
        capture = [e for e in probe if callback_kind(e) == "capture" and click["ts"] <= e["ts"] < click["ts"] + click["dur"]]
        assert len(capture) == 1
        sid = capture[0]["args"]["data"]["scriptId"]
        related = [e for e in probe if e["args"]["data"]["scriptId"] == sid]
        receipt = RECEIPT["samples"][i]
        evt = receipt["eventTiming"]["entries"][0]
        nav = next(x["value"] for x in RECEIPT["profiles"][i]["metricsAfter"]["metrics"] if x["name"] == "NavigationStart")
        rows.append({"index": i, "probe_script_id": sid, "click_ts_us": click["ts"],
                     "click_dispatch_us": click["dur"],
                     "event_timing_processing_ms": evt["processingEnd"] - evt["processingStart"],
                     "clock_mapping_start_difference_us": click["ts"] - (nav * 1e6 + evt["processingStart"] * 1000),
                     "clock_mapping_end_difference_us": click["ts"] + click["dur"] - (nav * 1e6 + evt["processingEnd"] * 1000),
                     "probe_full_callback_stats": stats(related),
                     "probe_callback_union_inside_click_us": duration(intersect([interval(e) for e in related], [interval(click)])),
                     "probe_callbacks_by_kind": {k: stats([e for e in related if callback_kind(e) == k]) for k in callback_types}})
    return {"file": path.name, "sha256": sha(path), "click_dispatch": stats(clicks),
            "probe_callbacks": stats(probe), "probe_callbacks_by_kind": by_kind,
            "probe_callback_union_inside_click_dispatch_us": duration(intersect([interval(e) for e in probe], windows)),
            "per_selection": rows,
            "layout_all_trace": layout_analysis(all_events, probe),
            "layout_inside_click_dispatch": layout_analysis(all_events, probe, windows),
            "probe_callback_events": [{"scriptId": e["args"]["data"]["scriptId"], "kind": callback_kind(e),
                                       "ts_us": e["ts"], "duration_us": e["dur"], "thread_duration_us": e.get("tdur")}
                                      for e in probe]}


verified = []
refs = [p["artifact"] for p in RECEIPT["profiles"]] + [RECEIPT[k] for k in ["trace", "navigationTrace", "sourceCollection", "snapshotHTTP"]] + [RECEIPT["navigationProfile"]["artifact"]]
for artifact in refs:
    path = DATA / artifact["file"]
    assert path.stat().st_size == artifact["bytes"] and sha(path) == artifact["sha256"], path
    verified.append(artifact)
for source in SOURCES:
    for key in ["source", "sourceMap"]:
        artifact = source.get(key)
        if isinstance(artifact, dict) and artifact.get("file"):
            path = DATA / artifact["file"]
            assert path.stat().st_size == artifact["bytes"] and sha(path) == artifact["sha256"], path
            verified.append(artifact)
profiles = [cpu_profile(DATA / p["artifact"]["file"]) for p in RECEIPT["profiles"]]
navigation = cpu_profile(DATA / RECEIPT["navigationProfile"]["artifact"]["file"])
selection_trace = trace_analysis(DATA / RECEIPT["trace"]["file"])
result = {
    "schema": "atlas-r32-probe-cost-offline-v1", "qualification": "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT",
    "input": {"run_id": "47031238748", "archive_sha256": "38fe56213de2619da9f2c6a9e36ce609020c2ad51b4e2397c703ccd688909f11",
              "repeat_index": RECEIPT["repeatIndex"], "excluded_repeat_indices": [1, 2],
              "selection_count": len(profiles), "navigation_count": 1,
              "source_revision_from_receipt": RECEIPT["sourceRevision"], "source_base_from_receipt": RECEIPT["sourceBase"],
              "product_base_from_receipt": RECEIPT["productBase"], "snapshot": RECEIPT["snapshotHTTP"],
              "protocol_sha256": RECEIPT["protocolSha256"], "supplemental_protocol_sha256": RECEIPT["supplementalProtocolSha256"],
              "trace_data_loss_occurred": RECEIPT["trace"]["dataLossOccurred"], "verified_artifact_count": len(verified)},
    "method": [
        "Only repeatIndex=0. Twelve selection profiles and one separately reported navigation profile. No cross-repeat pooling.",
        "Probe scripts matched by the SHA-256 of their captured source, not by empty URL or function name alone.",
        "Trace FunctionCall complete-event durations count full callbacks inclusively; union avoids nested interval double counting.",
        "Click EventDispatch is a trace-native denominator. EventTiming clocks checked using the post-navigation CDP NavigationStart.",
        "Geometry/read is contained in bubble, MutationObserver, and finish; never add those inclusive CPU categories together.",
        "All CPU profiles have negative timeDeltas. Raw signed sums preserved only for audit; not treated as physical CPU durations, not clamped or normalized.",
        "CPU counts are statistical observations over entire profiler windows, including idle, automation, and final receipt collection. Counts are not milliseconds or percentages of click latency.",
        "Direct FunctionCall entries do not expose every synchronous JS helper invocation. Probe setup/final read are represented by CPU samples but not assigned exact callback wall duration.",
        "Layout/style events attributed using captured stack sources plus interval containment; absence of events inside callbacks does not mean DOM reads are free.",
        "No counterfactual overhead subtraction from benchmark/INP/p95. No budget, protocol, acceptance, or product mutation."
    ],
    "source_groups": {k: {"hash": HASHES.get(k), "script_ids": sorted(v, key=int)} for k, v in IDS.items()},
    "selection_trace": selection_trace,
    "selection_cpu_aggregate": aggregate_cpu(profiles), "selection_cpu_profiles": profiles,
    "navigation_cpu": navigation,
    "navigation_trace_layout": layout_analysis(json.loads((DATA / RECEIPT["navigationTrace"]["file"]).read_text())["traceEvents"], []),
    "receipt_processing_total_ms": sum(s["eventTiming"]["entries"][0]["processingEnd"] - s["eventTiming"]["entries"][0]["processingStart"] for s in RECEIPT["samples"]),
    "limitations_from_receipt": RECEIPT["limitations"], "differences_from_benchmark": RECEIPT["differencesFromBenchmark"],
}
out = ROOT / "probe-cost-analysis.json"
out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")
print(json.dumps({"output": str(out), "verified_artifacts": len(verified), "trace_probe": selection_trace["probe_callbacks"],
                  "click_dispatch": selection_trace["click_dispatch"], "probe_inside_dispatch_us": selection_trace["probe_callback_union_inside_click_dispatch_us"],
                  "cpu_selection": result["selection_cpu_aggregate"],
                  "cpu_navigation": {k: navigation[k] for k in ["samples", "negative_delta_count", "inclusive_sample_counts", "native_dom_read_leaf_sample_counts"]},
                  "layout_inside_click": {k: v for k, v in selection_trace["layout_inside_click_dispatch"].items() if k != "events"}}, indent=2))
