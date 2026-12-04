#!/usr/bin/env python3
"""Read-only offline auditor for the R34 navigation diagnostic (Python 3.10+).

Reads a ZIP directly, or an already extracted directory. It never extracts,
executes captured code, imports product modules, or rewrites evidence. The only
write is the requested report outside the input directory. No timing p95 or
performance verdict is calculated.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import struct
import sys
import zipfile
from collections import Counter
from pathlib import Path, PurePosixPath
from urllib.parse import parse_qs, urlparse


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def reject_constant(value: str):
    raise ValueError(f"Non-JSON numeric constant: {value}")


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate JSON object key: {key}")
        result[key] = value
    return result


def loads(data: bytes | str):
    return json.loads(data, object_pairs_hook=unique_object, parse_constant=reject_constant)


def exact_value(left, right) -> bool:
    """Values, types, array order and object property order must all agree."""
    if type(left) is not type(right):
        return False
    if isinstance(left, dict):
        return list(left) == list(right) and all(exact_value(left[k], right[k]) for k in left)
    if isinstance(left, list):
        return len(left) == len(right) and all(exact_value(a, b) for a, b in zip(left, right))
    return left == right


def raw_member(text: str, *keys: str) -> bytes:
    """Return an original JSON substring. No JSON reserialization or normalization."""
    decoder = json.JSONDecoder()
    start, stop = 0, len(text)
    for wanted in keys:
        pos = start
        while text[pos].isspace():
            pos += 1
        if text[pos] != "{":
            raise ValueError(f"Expected JSON object before {wanted!r}")
        pos += 1
        found = False
        while pos < stop:
            while text[pos].isspace() or text[pos] == ",":
                pos += 1
            if text[pos] == "}":
                break
            key, pos = decoder.raw_decode(text, pos)
            while text[pos].isspace():
                pos += 1
            if text[pos] != ":":
                raise ValueError("JSON member colon missing")
            pos += 1
            while text[pos].isspace():
                pos += 1
            value_start = pos
            _, pos = decoder.raw_decode(text, pos)
            if key == wanted:
                start, stop = value_start, pos
                found = True
                break
        if not found:
            raise KeyError(".".join(keys))
    return text[start:stop].encode("utf-8")


def safe_name(name: str) -> bool:
    path = PurePosixPath(name)
    return bool(name) and not path.is_absolute() and ".." not in path.parts and "\\" not in name


class Evidence:
    def __init__(self, source: Path):
        self.source = source.resolve()
        self.zip = zipfile.ZipFile(source) if source.is_file() else None
        self.inventory = {}
        if self.zip:
            infos = [item for item in self.zip.infolist() if not item.is_dir()]
            self.names = sorted(item.filename for item in infos)
            if len(set(self.names)) != len(self.names):
                raise ValueError("Duplicate ZIP member names")
            for item in infos:
                if ((item.external_attr >> 16) & 0o170000) == 0o120000:
                    raise ValueError(f"Symlink ZIP member: {item.filename}")
        else:
            if not source.is_dir():
                raise ValueError(f"Input is neither directory nor ZIP: {source}")
            files = sorted(path for path in source.rglob("*") if path.is_file())
            if any(path.is_symlink() or not path.resolve().is_relative_to(self.source) for path in files):
                raise ValueError("Evidence directory includes symlinked/outside files")
            self.names = [path.relative_to(source).as_posix() for path in files]
        if not all(safe_name(name) for name in self.names):
            raise ValueError("Unsafe evidence member path")

    def read(self, name: str) -> bytes:
        if name not in self.names:
            raise FileNotFoundError(name)
        data = self.zip.read(name) if self.zip else (self.source / name).read_bytes()
        # zipfile verifies each member CRC while reading it to EOF.
        self.inventory[name] = {"path": name, "bytes": len(data), "sha256": sha256(data)}
        return data

    def json(self, name: str):
        return loads(self.read(name))

    def suffix(self, suffix: str) -> str:
        matches = [name for name in self.names if name == suffix or name.endswith("/" + suffix)]
        if len(matches) != 1:
            raise ValueError(f"Expected one {suffix}: {matches}")
        return matches[0]

    def remote_path(self, remote: str) -> str:
        candidates = [name for name in self.names if remote.endswith("/" + name) or name == remote]
        if len(candidates) != 1:
            basename = PurePosixPath(remote).name
            candidates = [name for name in self.names if PurePosixPath(name).name == basename]
        if len(candidates) != 1:
            raise ValueError(f"Ambiguous/missing archived remote path: {remote}")
        return candidates[0]

    def complete_inventory(self):
        for name in self.names:
            if name not in self.inventory:
                self.read(name)
        return [self.inventory[name] for name in self.names]

    def close(self):
        if self.zip:
            self.zip.close()


class Audit:
    def __init__(self):
        self.checks = []
        self.notes = []

    def check(self, name: str, ok: bool, *, observed=None, expected=None):
        row = {"id": name, "result": "PASS" if ok else "FAIL"}
        if observed is not None:
            row["observed"] = observed
        if expected is not None:
            row["expected"] = expected
        self.checks.append(row)
        return ok

    def equal(self, name: str, observed, expected):
        return self.check(name, exact_value(observed, expected), observed=observed, expected=expected)

    def error(self, name: str, error: Exception):
        self.check(name, False, observed=f"{type(error).__name__}: {error}")


def walk_tests(suites):
    for suite in suites:
        for spec in suite.get("specs", []):
            for test in spec.get("tests", []):
                yield spec, test
        yield from walk_tests(suite.get("suites", []))


def result_text(result, channel="stdout"):
    return "".join(chunk.get("text", "") for chunk in result.get(channel, []))


def structured_lines(text, prefix):
    return [loads(line[len(prefix):]) for line in text.splitlines() if line.startswith(prefix)]


def audit_runner(evidence, contract, audit):
    request_path = evidence.suffix("test-ci-evidence/request.json")
    request = evidence.json(request_path)
    audit.equal("runner.request", request.get("request"), contract["request"])
    audit.equal("runner.platform", request.get("platform"), "linux")
    audit.equal("runner.sha", request.get("sha"), contract["snapshot"])
    benchmark = evidence.json(evidence.suffix("test-ci-evidence/benchmark-runtime.json"))
    audit.equal("runner.renderer", benchmark.get("RESEARCH_BENCH_RENDERER"), "current")
    audit.equal("runner.renderer_sha", benchmark.get("RESEARCH_BENCH_REVISION"), contract["snapshot"])
    reports = {}
    for kind in ("selection", "runtime"):
        path = evidence.suffix(f"test-ci-evidence/playwright-{kind}.json")
        raw = evidence.read(path)
        report = loads(raw)
        config = report["config"]
        key = f"runner.{kind}"
        audit.equal(key + ".errors", report.get("errors"), [])
        audit.check(key + ".config", config.get("configFile", "").endswith("/packages/app-shell/e2e/performance/playwright.config.ts"))
        audit.equal(key + ".workers", config.get("workers"), 1)
        audit.equal(key + ".fullyParallel", config.get("fullyParallel"), False)
        audit.equal(key + ".bundle", config.get("metadata", {}).get("bundle"), "production")
        projects = config.get("projects", [])
        audit.equal(key + ".project_count", len(projects), 1)
        for project in projects:
            audit.equal(key + ".repeatEach", project.get("repeatEach"), 3)
            audit.equal(key + ".retries", project.get("retries"), 0)
            audit.equal(key + ".project", project.get("name"), "chromium")
        rows = list(walk_tests(report.get("suites", [])))
        audit.equal(key + ".tests", len(rows), 3)
        for index, (spec, test) in enumerate(rows):
            audit.check(key + f".file.{index}", spec.get("file", "").endswith("atlas/atlas-navigation-profile.spec.ts"), observed=spec.get("file"))
            audit.equal(key + f".expected_status.{index}", test.get("expectedStatus"), "passed")
            if kind == "runtime":
                audit.equal(key + f".test_status.{index}", test.get("status"), "expected")
                results = test.get("results", [])
                audit.equal(key + f".attempts.{index}", len(results), 1)
                for result in results:
                    audit.equal(key + f".status.{index}", result.get("status"), "passed")
                    audit.equal(key + f".retry.{index}", result.get("retry"), 0)
                    audit.equal(key + f".result_errors.{index}", result.get("errors"), [])
        if kind == "runtime":
            for field, expected in (("expected", 3), ("skipped", 0), ("unexpected", 0), ("flaky", 0)):
                audit.equal(key + ".stats." + field, report.get("stats", {}).get(field), expected)
            metadata = config.get("metadata", {})
            audit.equal(key + ".commit", metadata.get("gitCommit", {}).get("hash"), contract["snapshot"])
            audit.equal(key + ".ci_commit", metadata.get("ci", {}).get("commitHash"), contract["snapshot"])
            audit.equal(key + ".run", metadata.get("ci", {}).get("buildHref"), contract["runUrl"])
        reports[kind] = {"path": path, "sha256": sha256(raw), "report": report, "tests": rows}
    return reports


def artifact_payload(evidence, prefix, meta, audit, label):
    name = meta["file"]
    audit.check(label + ".basename", PurePosixPath(name).name == name and name.endswith(".gz"), observed=name)
    audit.equal(label + ".encoding", meta.get("contentEncoding"), "gzip")
    encoded = evidence.read(prefix + "/" + name)
    audit.equal(label + ".encoded_bytes", len(encoded), meta.get("bytes"))
    audit.equal(label + ".encoded_sha256", sha256(encoded), meta.get("sha256"))
    decoded = gzip.decompress(encoded)  # validates all gzip members/CRC, retains decoded bytes unchanged
    audit.equal(label + ".decoded_bytes", len(decoded), meta.get("decodedBytes"))
    audit.equal(label + ".decoded_sha256", sha256(decoded), meta.get("decodedSha256"))
    audit.equal(label + ".decoded_filename", name, meta.get("decodedFile", "") + ".gz")
    return decoded


def audit_execution_sources(contract_path, contract, audit):
    expected = contract["executionBindings"]
    path = contract_path.parent / expected["file"]
    raw = path.read_bytes()
    audit.equal("source.bindings_bytes", len(raw), expected["bytes"])
    audit.equal("source.bindings_sha256", sha256(raw), expected["sha256"])
    binding = loads(raw)
    commits = {item["sha"]: item for item in binding["commits"]}
    source, snapshot = commits[contract["source"]], commits[contract["snapshot"]]
    audit.equal("source.parent", source["parents"], [contract["base"]])
    audit.equal("source.only_change", source["files"], [{"path": contract["harness"]["path"], "status": "added", "gitBlob": contract["harness"]["gitBlob"]}])
    audit.equal("snapshot.parent", snapshot["parents"], [contract["source"]])
    audit.equal("snapshot.tree", snapshot["tree"], contract["snapshotTree"])
    audit.equal("snapshot.only_change", snapshot["files"], [{"path": ".ci-run.json", "status": "added", "gitBlob": contract["executionRequest"]["gitBlob"]}])
    audit.equal("source.run_id", binding["run"]["id"], contract["runId"])
    audit.equal("source.run_head", binding["run"]["head_sha"], contract["snapshot"])
    request_meta = contract["executionRequest"]
    request_bytes = (contract_path.parent / request_meta["localFile"]).read_bytes()
    audit.equal("source.request_bytes", len(request_bytes), request_meta["bytes"])
    audit.equal("source.request_sha256", sha256(request_bytes), request_meta["sha256"])
    blob = hashlib.sha1(b"blob " + str(len(request_bytes)).encode() + b"\0" + request_bytes).hexdigest()
    audit.equal("source.request_git_blob", blob, request_meta["gitBlob"])
    audit.equal("source.request_semantics", loads(request_bytes), contract["request"])
    return {"path": str(path), "sha256": sha256(raw), "metadata": binding,
            "observationScope": "Source/run-head bindings captured before artifact availability; final Actions state is separate."}


def audit_repeat(evidence, path, contract, audit, selection_hash):
    raw = evidence.read(path)
    receipt = loads(raw)
    repeat = receipt.get("repeatIndex")
    label = f"repeat.{repeat}"
    prefix = str(PurePosixPath(path).parent)
    audit.equal(label + ".state", receipt.get("state"), "collected")
    audit.equal(label + ".kind", receipt.get("kind"), "atlas-native-navigation-profile-diagnostic")
    audit.equal(label + ".failures", receipt.get("failures"), [])
    audit.equal(label + ".errors", receipt.get("errors"), [])
    for key, expected in (("sourceRevision", contract["snapshot"]), ("sourceBase", contract["base"]),
                          ("productBase", contract["base"]), ("atlasQualifiedBase", contract["atlasQualifiedBase"]),
                          ("runnerRepeats", 3), ("plannedSamples", 1), ("plannedRunSamples", 3),
                          ("plannedRunNavigations", 3), ("warmups", 0), ("samplingIntervalMicroseconds", 1000)):
        audit.equal(label + "." + key, receipt.get(key), expected)
    audit.equal(label + ".budgets", receipt.get("productBudgetsP95ms"), contract["budgetP95ms"])
    audit.equal(label + ".qualification", receipt.get("qualification"), "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT")
    audit.equal(label + ".selection_binding", receipt.get("runnerSelectionSha256"), selection_hash)
    for field, name in (("protocolSha256", "performance-protocol.json"), ("supplementalProtocolSha256", "native-event-timing-protocol.json")):
        audit.equal(label + "." + field, receipt.get(field), contract["protocols"][name]["sha256"])
    artifacts = receipt.get("artifacts", [])
    by_name = {meta["file"]: meta for meta in artifacts}
    audit.equal(label + ".unique_artifact_names", len(by_name), len(artifacts))
    payloads = {}
    needed = {receipt.get(key, {}).get("file") for key in ("snapshotHTTP", "navigationTrace", "sourceCollection")}
    needed.add(receipt.get("navigationProfile", {}).get("artifact", {}).get("file"))
    for meta in artifacts:
        decoded = artifact_payload(evidence, prefix, meta, audit, label + ".artifact." + meta["file"])
        if meta["file"] in needed:
            payloads[meta["file"]] = decoded
    export = receipt.get("artifactExport", {})
    audit.equal(label + ".export_after_close", export.get("afterNativeCloseAttempt"), True)
    audit.equal(label + ".export_count", export.get("expected"), len(artifacts))
    audit.equal(label + ".exports", export.get("exported"), [meta["file"] for meta in artifacts])
    audit.equal(label + ".staging_removed", export.get("stagingRemoved"), True)
    audit.equal(label + ".raw_code_published", export.get("rawCodeFilesPublished"), 0)
    audit.equal(label + ".staging_outside", receipt.get("artifactStorage", {}).get("stagingOutsideWorkspace"), True)
    own_files = [name[len(prefix) + 1:] for name in evidence.names if name.startswith(prefix + "/") and "/" not in name[len(prefix) + 1:]]
    audit.equal(label + ".gzip_export_set", sorted(name for name in own_files if name.endswith(".gz")), sorted(by_name))
    audit.equal(label + ".raw_script_files", [name for name in own_files if name.startswith("atlas-browser-script-") and not name.endswith(".gz")], [])
    for key in ("snapshotHTTP", "navigationTrace", "sourceCollection"):
        meta = receipt[key]
        audit.check(label + ".artifact_reference." + key, meta.get("file") in by_name and all(meta.get(k) == v for k, v in by_name[meta["file"]].items()))
    cpu_meta = receipt["navigationProfile"]["artifact"]
    audit.equal(label + ".cpu_artifact_reference", cpu_meta, by_name[cpu_meta["file"]])

    native_path = prefix + "/atlas-native-receipt.json"
    native_raw = evidence.read(native_path)
    native = loads(native_raw)
    audit.check(label + ".nested_native_exact", exact_value(receipt.get("native"), native))
    audit.equal(label + ".native_state", native.get("state"), "completed")
    audit.equal(label + ".native_source", native.get("binding", {}).get("revision"), contract["snapshot"])
    audit.equal(label + ".native_tree", native.get("binding", {}).get("tree"), contract["snapshotTree"])
    audit.equal(label + ".native_platform", native.get("runtime", {}).get("platform"), "linux")
    audit.equal(label + ".native_cleanup", native.get("cleanup"), {"originalStorePreserved": True, "trackedSourcesPreserved": True, "onlyGeneratedIndexRemoved": True})
    audit.equal(label + ".original_diff_empty", native.get("originalTrackedDiffSha256"), sha256(b""))
    audit.equal(label + ".index_plan", native.get("indexPlan"), contract["indexPlan"])
    for key, expected in (("state", "ok"), ("ran", True), ("exitCode", 0)):
        audit.equal(label + ".indexing." + key, native.get("indexing", {}).get(key), expected)
    audit.check(label + ".indexed_documents_positive", type(native.get("indexing", {}).get("documents")) is int and native["indexing"]["documents"] > 0)
    exit_record = evidence.json(prefix + "/atlas-native-process-exit.json")
    for key, expected in (("code", 0), ("signal", None), ("stdioCutoff", False), ("revision", contract["snapshot"]), ("repeatEachIndex", repeat)):
        audit.equal(label + ".exit." + key, exit_record.get(key), expected)
    audit.equal(label + ".deadline_files", [name for name in own_files if "deadline" in name], [])
    last = exit_record.get("lastProgressLine", "")
    events = structured_lines(last, "ATLAS_PERFORMANCE_NATIVE_PROGRESS ")
    audit.check(label + ".exit_after_cleanup", len(events) == 1 and events[0].get("phase") == "cleanup-complete" and events[0].get("state") == "completed")
    preparation_path = prefix + "/atlas-native-preparation-receipt.json"
    preparation_raw = evidence.read(preparation_path)
    preparation = loads(preparation_raw)
    audit.equal(label + ".preparation_state", preparation.get("state"), "ready")
    audit.check(label + ".preparation_manifest", exact_value(preparation.get("readManifest"), native.get("readManifest")))
    native_log = evidence.read(prefix + "/atlas-native.log").decode("utf-8", errors="replace")
    progress = structured_lines(native_log, "ATLAS_PERFORMANCE_NATIVE_PROGRESS ")
    prepared_events = [item for item in progress if item.get("phase") == "corpus-audit-complete"]
    audit.check(label + ".preparation_log_binding", len(prepared_events) == 1 and prepared_events[0].get("preparationReceiptSha256") == sha256(preparation_raw))
    cleanup_events = [item for item in progress if item.get("phase") == "cleanup-complete"]
    audit.check(label + ".native_log_cleanup", len(cleanup_events) == 1 and cleanup_events[0].get("state") == "completed")

    ready = receipt["nativeReady"]
    audit.check(label + ".ready_binding", exact_value(ready, native.get("ready")))
    audit.equal(label + ".scopeA", ready.get("scopeA"), contract["scopeA"])
    audit.equal(label + ".scopeB", ready.get("scopeB"), contract["scopeB"])
    audit.equal(label + ".selections", ready.get("selections"), contract["selections"])
    origin = ready["origin"]
    parsed_origin = urlparse(origin)
    audit.check(label + ".native_loopback", parsed_origin.scheme == "http" and parsed_origin.hostname == "127.0.0.1" and parsed_origin.port is not None)
    snapshot_meta = receipt["snapshotHTTP"]
    body = payloads[snapshot_meta["file"]]
    snapshot_text = body.decode("utf-8")
    snapshot = loads(snapshot_text)
    data = snapshot["data"]
    catalog, manifest = data["catalog"], data["readManifest"]
    audit.equal(label + ".snapshot_state", data.get("state"), "ok")
    audit.equal(label + ".snapshot_http", snapshot_meta.get("status"), 200)
    audit.equal(label + ".snapshot_qualification", snapshot_meta.get("qualification"), "NATIVE_BINDING_MATCHED")
    snapshot_url = urlparse(snapshot_meta["url"])
    audit.equal(label + ".snapshot_origin", snapshot_url.scheme + "://" + snapshot_url.netloc, origin)
    audit.equal(label + ".snapshot_path", snapshot_url.path, "/api/atlas/snapshot")
    audit.equal(label + ".snapshot_directory", parse_qs(snapshot_url.query).get("location[directory]"), [ready["directory"]])
    for name, value in (("http_manifest", snapshot_meta.get("manifestId")), ("http_catalog", snapshot_meta.get("catalogManifestId")), ("manifest", manifest.get("manifestId")), ("catalog", catalog.get("manifestId"))):
        audit.equal(label + "." + name + "_binding", value, ready["manifestId"])
    audit.equal(label + ".manifest_source", manifest.get("code", {}).get("revision"), contract["snapshot"])
    audit.equal(label + ".manifest_tree", manifest.get("code", {}).get("tree"), contract["snapshotTree"])
    audit.check(label + ".native_manifest_exact_value", exact_value(manifest, native.get("readManifest")))
    audit.check(label + ".corpus_manifest_exact_value", exact_value(manifest, receipt.get("corpus", {}).get("readManifest")))
    audit.equal(label + ".catalog_nodes", len(catalog["nodes"]), ready.get("catalogObjects"))
    audit.equal(label + ".catalog_edges", len(catalog["edges"]), ready.get("catalogEdges"))
    corpus = receipt["corpus"]
    for key, expected in (("catalogObjects", len(catalog["nodes"])), ("catalogEdges", len(catalog["edges"])), ("indexedDocuments", ready["indexedDocuments"]), ("generatedOutputPathsInCatalog", 0)):
        audit.equal(label + ".corpus." + key, corpus.get(key), expected)
    audit.equal(label + ".documents_binding", ready.get("indexedDocuments"), native["indexing"]["documents"])
    index_entries = [entry for entry in manifest.get("index", {}).get("artifacts", []) if entry.get("path") == ".atlas/index.scip"]
    audit.equal(label + ".manifest_index_count", len(index_entries), 1)
    for entry in index_entries:
        audit.equal(label + ".manifest_index_state", entry.get("state"), "available")
        audit.equal(label + ".manifest_index_bytes", entry.get("bytes"), native.get("indexArtifact", {}).get("bytes"))
    # The manifest artifact digest is domain-bound, not the plain SHA256 in indexArtifact.
    audit.check(label + ".coverage_binding", exact_value(catalog.get("coverage"), corpus.get("coverage")) and exact_value(catalog.get("coverage"), native.get("coverage")))
    contaminating_paths = [node.get("path") for node in catalog["nodes"] if isinstance(node.get("path"), str) and (node["path"].startswith("packages/app-shell/e2e/test-results/") or node["path"].startswith("packages/app-shell/e2e/playwright-report/"))]
    audit.equal(label + ".generated_paths_in_catalog", contaminating_paths, [])
    hashes = {"body": sha256(body)}
    for key, keys in (("readManifest", ("data", "readManifest")), ("catalog", ("data", "catalog")), ("catalogNodes", ("data", "catalog", "nodes")), ("catalogEdges", ("data", "catalog", "edges")), ("catalogCoverage", ("data", "catalog", "coverage")), ("snapshotData", ("data",))):
        hashes[key] = sha256(raw_member(snapshot_text, *keys))
    for key in ("catalog", "catalogNodes", "catalogEdges"):
        audit.equal(label + ".raw_json_hash." + key, hashes[key], corpus.get(key + "Sha256"))
    for key in ("binding", "originalStore", "originalTrackedDiffSha256", "indexPlan", "indexArtifact", "readManifest", "coverage"):
        hashes["native." + key] = sha256(raw_member(native_raw.decode("utf-8"), key))

    observation = receipt["snapshotCapture"]
    audit.equal(label + ".observer_transport", observation.get("transport"), "dedicated-cdp-session-original-browser-response")
    audit.equal(label + ".observer_detached", observation.get("detached"), True)
    audit.equal(label + ".observer_limits", observation.get("limits"), {"maxResourceBufferSize": 64 * 1024 * 1024, "maxTotalBufferSize": 128 * 1024 * 1024})
    observed = observation.get("requests", [])
    audit.equal(label + ".original_get_count", len(observed), 1)
    for request in observed:
        for key, expected in (("url", snapshot_meta["url"]), ("responseUrl", snapshot_meta["url"]), ("method", "GET"), ("status", 200), ("redirected", False), ("fromDiskCache", False), ("fromServiceWorker", False), ("terminal", "finished"), ("bodyBytes", len(body)), ("bodySha256", sha256(body))):
            audit.equal(label + ".observer." + key, request.get(key), expected)
        audit.check(label + ".observer_request_id", bool(request.get("requestId")))
    native_gets = [item for item in native.get("httpRequests", []) if item.get("method") == "GET" and item.get("path") == "/api/atlas/snapshot"]
    audit.equal(label + ".native_snapshot_gets", len(native_gets), 2)
    audit.check(label + ".native_snapshot_statuses", all(item.get("status") == 200 for item in native_gets))

    sample = receipt["navigationSample"]
    expected = {"manifestId": ready["manifestId"], "scope": ready["scopeA"], "card": ready["scopeAChild"], "selection": None}
    audit.equal(label + ".sample_operation", sample.get("operation"), "indexedFirstUsefulMap")
    audit.equal(label + ".sample_index", sample.get("index"), 0)
    audit.equal(label + ".sample_state", sample.get("state"), "observed")
    audit.equal(label + ".sample_expected", sample.get("expected"), expected)
    for when in ("before", "after"):
        view = sample[when]
        for key, value in (("manifestId", ready["manifestId"]), ("scope", ready["scopeA"]), ("selection", None), ("presentation", "map"), ("devicePixelRatio", 1), ("viewport", {"width": 1440, "height": 900}), ("fonts", "loaded"), ("timeOrigin", sample["timeOrigin"])):
            audit.equal(label + f".view.{when}." + key, view.get(key), value)
        audit.check(label + f".view.{when}.native_child", any(card.get("id") == ready["scopeAChild"] and card.get("width", 0) > 0 and card.get("height", 0) > 0 for card in view.get("cards", [])))
    audit.check(label + ".browser_clock_bounds", 0 <= sample["domReadyObservationMs"] <= sample["usefulBitmapReceiptMs"] and sample["domReadyObservationMs"] == sample["before"]["now"] and sample["usefulBitmapReceiptMs"] == sample["after"]["now"])
    bitmap = sample["bitmap"]
    bitmap_path = evidence.remote_path(bitmap["path"])
    bitmap_bytes = evidence.read(bitmap_path)
    audit.equal(label + ".bitmap_bytes", len(bitmap_bytes), bitmap["bytes"])
    audit.equal(label + ".bitmap_hash", sha256(bitmap_bytes), bitmap["sha256"])
    audit.check(label + ".bitmap_png", bitmap_bytes[:8] == b"\x89PNG\r\n\x1a\n")
    audit.equal(label + ".bitmap_dimensions", list(struct.unpack(">II", bitmap_bytes[16:24])), [1440, 900])

    profile = loads(payloads[cpu_meta["file"]])
    nodes, samples, deltas = profile["nodes"], profile.get("samples", []), profile.get("timeDeltas", [])
    ids = {node["id"] for node in nodes}
    audit.equal(label + ".cpu_unique_nodes", len(ids), len(nodes))
    audit.equal(label + ".cpu_sample_count", len(samples), receipt["navigationProfile"].get("sampleCount"))
    audit.equal(label + ".cpu_delta_count", len(deltas), len(samples))
    audit.check(label + ".cpu_samples_nonempty", bool(samples))
    audit.check(label + ".cpu_known_nodes", all(node in ids for node in samples) and all(child in ids for node in nodes for child in node.get("children", [])))
    negative_deltas = sum(value < 0 for value in deltas)
    audit.equal(label + ".cpu_negative_deltas", negative_deltas, receipt["navigationProfile"].get("negativeTimeDeltaCount"))
    trace_meta = receipt["navigationTrace"]
    audit.equal(label + ".trace_complete", trace_meta.get("streamComplete"), True)
    audit.equal(label + ".trace_data_loss", trace_meta.get("dataLossOccurred"), False)
    trace = loads(payloads[trace_meta["file"]])
    trace_events = trace.get("traceEvents", [])
    audit.check(label + ".trace_nonempty", bool(trace_events))
    marks = {event.get("name") for event in trace_events}
    for mark in ("atlas-profile-navigation-init", "atlas-profile-navigation-useful-bitmap-after"):
        audit.check(label + ".trace_mark." + mark, mark in marks)
    sources = loads(payloads[receipt["sourceCollection"]["file"]])
    audit.check(label + ".source_collection_binding", exact_value(sources, receipt.get("sourceArtifacts")))
    source_gaps = []
    for source in sources:
        for key in ("source", "sourceMap"):
            meta = source.get(key)
            if isinstance(meta, dict) and "file" in meta:
                audit.check(label + f".script.{source.get('scriptId')}.{key}", meta["file"] in by_name and all(meta.get(k) == v for k, v in by_name[meta["file"]].items()))
        if source.get("sourceUnavailable") or source.get("sourceMapUnavailable") or (isinstance(source.get("sourceMap"), dict) and source["sourceMap"].get("status", 200) != 200):
            source_gaps.append({key: source.get(key) for key in ("scriptId", "url", "sourceUnavailable", "sourceMapUnavailable", "sourceMap") if key in source})
    resources = sample.get("resources", [])
    snapshot_resources = [entry for entry in resources if urlparse(entry.get("name", "")).path == "/api/atlas/snapshot"]
    audit.equal(label + ".snapshot_resource_count", len(snapshot_resources), 1)
    for resource in snapshot_resources:
        audit.equal(label + ".resource_url", resource.get("name"), snapshot_meta["url"])
        audit.equal(label + ".resource_body_bytes", resource.get("decodedBodySize"), len(body))

    return {
        "repeatIndex": repeat, "receipt": path, "receiptSha256": sha256(raw), "nativeReceipt": native_path,
        "manifestId": ready["manifestId"], "directory": ready["directory"], "origin": origin,
        "browser": receipt.get("browser"), "nativeRuntime": native.get("runtime"),
        "catalogObjects": len(catalog["nodes"]), "catalogEdges": len(catalog["edges"]),
        "indexedDocuments": ready["indexedDocuments"], "trackedFiles": native.get("trackedFiles"),
        "indexedCatalogFiles": native.get("indexedCatalogFiles"), "facts": native.get("facts"),
        "indexArtifact": native.get("indexArtifact"), "readManifest": manifest, "coverage": catalog.get("coverage"),
        "exactHashes": hashes, "artifactCount": len(artifacts), "bitmap": {**bitmap, "archivePath": bitmap_path},
        "cpu": {"nodes": len(nodes), "samples": len(samples), "timeDeltas": len(deltas), "negativeTimeDeltas": negative_deltas, "timingSumsNotCalculated": True},
        "trace": {"events": len(trace_events), "completeEvents": sum(event.get("ph") == "X" for event in trace_events), "streamComplete": trace_meta.get("streamComplete"), "dataLossOccurred": trace_meta.get("dataLossOccurred")},
        "sources": {"records": len(sources), "gaps": source_gaps},
        "diagnosticObservationsOnly": {"domReadyObservationMs": sample.get("domReadyObservationMs"), "usefulBitmapReceiptMs": sample.get("usefulBitmapReceiptMs"), "snapshotResource": snapshot_resources},
        "cleanupEvidence": {"snapshotObserverDetached": observation.get("detached"), "stagingRemoved": export.get("stagingRemoved"), "nativeCleanup": native.get("cleanup"), "nativeExit": exit_record,
                            "mainCdpAndContextClose": "CONTROL_FLOW_EVIDENCE_COLLECTED_WITH_NO_FAILURES; no separate closure booleans were emitted"},
    }


def audit_external_metadata(path, contract, audit):
    if path is None:
        return {"state": "NOT_SUPPLIED", "limitation": "Actions final conclusion/artifact/job cleanup must be checked separately; no inference from local receipts."}
    raw = path.read_bytes()
    meta = loads(raw)
    run = meta["run"]
    for key, expected in (("id", contract["runId"]), ("head_sha", contract["snapshot"]), ("status", "completed"), ("conclusion", "success")):
        audit.equal("external.run." + key, run.get(key), expected)
    jobs = meta.get("jobs", [])
    if isinstance(jobs, dict):
        jobs = jobs.get("jobs", [])
    for role, selected in (("test", [job for job in jobs if job.get("name", "").startswith("test (")]), ("cleanup", [job for job in jobs if job.get("name") == "cleanup"])):
        audit.equal("external.jobs." + role + ".count", len(selected), 1)
        for job in selected:
            audit.equal("external.jobs." + role + ".conclusion", job.get("conclusion"), "success")
    artifact = meta.get("artifact")
    if artifact:
        audit.equal("external.artifact.run", artifact.get("workflow_run", {}).get("id"), contract["runId"])
        audit.equal("external.artifact.source", artifact.get("workflow_run", {}).get("head_sha"), contract["snapshot"])
    return {"state": "SUPPLIED", "path": str(path), "sha256": sha256(raw), "metadata": meta}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Original artifact ZIP or extracted evidence directory")
    parser.add_argument("--contract", type=Path, default=Path(__file__).with_name("contract.json"))
    parser.add_argument("--output", type=Path, required=True, help="Report JSON outside the evidence directory")
    parser.add_argument("--expected-zip-sha256")
    parser.add_argument("--github-metadata", type=Path, help="Optional JSON with raw run, jobs and artifact objects")
    args = parser.parse_args()
    if args.input.is_dir() and args.output.resolve().is_relative_to(args.input.resolve()):
        parser.error("Output must be outside the read-only evidence directory")
    if args.output.resolve() in (args.input.resolve(), args.contract.resolve()):
        parser.error("Output must not replace evidence or the audit contract")
    contract_raw = args.contract.read_bytes()
    contract = loads(contract_raw)
    audit = Audit()
    report = {
        "schema": "atlas-r34-navigation-independent-audit-v1", "runId": contract["runId"],
        "sourceBinding": {key: contract[key] for key in ("source", "snapshot", "snapshotTree", "base", "atlasQualifiedBase", "sourceBinding", "harness")},
        "contract": {"path": str(args.contract), "sha256": sha256(contract_raw)},
        "input": {"path": str(args.input), "kind": "ZIP" if args.input.is_file() else "directory"},
        "qualification": contract["qualification"], "repeats": [], "checks": audit.checks,
        "metadataPolicy": contract["metadataPolicy"], "cleanupEvidencePolicy": contract["cleanupEvidencePolicy"],
        "limits": ["No product or captured code executed; data-only offline audit.", "No p95, budget certification, overhead subtraction, speedup, physical paint, INP, human evaluation or global acceptance.", "Independent visual review of PNGs remains separate.", "Negative CPU deltas are counted and retained, never clamped or summed as physical time."],
    }
    evidence = None
    try:
        report["executionSources"] = audit_execution_sources(args.contract, contract, audit)
        evidence = Evidence(args.input)
        if evidence.zip:
            digest = hashlib.sha256()
            total = 0
            with args.input.open("rb") as stream:
                while chunk := stream.read(1024 * 1024):
                    digest.update(chunk)
                    total += len(chunk)
            report["input"].update(bytes=total, sha256=digest.hexdigest())
            if args.expected_zip_sha256:
                audit.equal("input.zip_sha256", digest.hexdigest(), args.expected_zip_sha256)
        elif args.expected_zip_sha256:
            raise ValueError("--expected-zip-sha256 requires ZIP input")
        runner = audit_runner(evidence, contract, audit)
        report["runner"] = {kind: {"path": item["path"], "sha256": item["sha256"], "stats": item["report"].get("stats"), "config": item["report"].get("config")} for kind, item in runner.items()}
        paths = [name for name in evidence.names if name.endswith("/atlas-browser-navigation-receipt.json")]
        audit.equal("collection.receipt_count", len(paths), 3)
        for path in paths:
            try:
                report["repeats"].append(audit_repeat(evidence, path, contract, audit, runner["selection"]["sha256"]))
            except Exception as error:
                audit.error("collection.repeat_exception." + path, error)
        rows = sorted(report["repeats"], key=lambda row: row["repeatIndex"])
        report["repeats"] = rows
        audit.equal("collection.repeat_indices", [row["repeatIndex"] for row in rows], contract["repeatIndices"])
        comparisons = {}
        if len(rows) == 3:
            for field in ("manifestId", "catalogObjects", "catalogEdges", "indexedDocuments", "trackedFiles", "indexedCatalogFiles", "facts", "browser", "nativeRuntime"):
                values = [row[field] for row in rows]
                equal = all(exact_value(values[0], value) for value in values[1:])
                audit.check("cross_repeat." + field, equal, observed=values)
                comparisons[field] = {"equal": equal, "values": values}
            for field in rows[0]["exactHashes"]:
                values = [row["exactHashes"][field] for row in rows]
                equal = len(set(values)) == 1
                comparisons[field] = {"equal": equal, "sha256ByRepeat": values, "method": "Original complete JSON substring bytes, or entire original body; no reserialization"}
                # Full body/data equality is reported additionally, not used to normalize volatile fields.
                if field not in ("body", "snapshotData"):
                    audit.check("cross_repeat.exact." + field, equal, observed=values)
            report["crossRepeat"] = comparisons
        runtime_bound = []
        by_repeat = {row["repeatIndex"]: row for row in rows}
        for index, (_, test) in enumerate(runner["runtime"]["tests"]):
            for result in test.get("results", []):
                attachments = [item for item in result.get("attachments", []) if item.get("name") == "atlas-browser-navigation-receipt"]
                audit.equal(f"runtime_binding.{index}.receipt_attachment_count", len(attachments), 1)
                for attachment in attachments:
                    attached_path = evidence.remote_path(attachment["path"])
                    attached = evidence.read(attached_path)
                    receipt = loads(attached)
                    repeat = receipt["repeatIndex"]
                    runtime_bound.append(repeat)
                    audit.check(f"runtime_binding.{index}.repeat_present", repeat in by_repeat)
                    if repeat in by_repeat:
                        audit.equal(f"runtime_binding.{index}.receipt_exact_bytes", sha256(attached), by_repeat[repeat]["receiptSha256"])
                    exits = structured_lines(result_text(result), "ATLAS_PERFORMANCE_NATIVE_EXIT ")
                    audit.check(f"runtime_binding.{index}.exit_stdout", len(exits) == 1 and exits[0].get("revision") == contract["snapshot"] and exits[0].get("repeatEachIndex") == repeat and exits[0].get("code") == 0 and exits[0].get("signal") is None)
        audit.equal("runtime_binding.repeat_indices", sorted(runtime_bound), contract["repeatIndices"])
        report["external"] = audit_external_metadata(args.github_metadata, contract, audit)
        inventory = evidence.complete_inventory()
        report["inventory"] = {"files": len(inventory), "bytes": sum(item["bytes"] for item in inventory), "members": inventory, "zipCrc": "ALL_MEMBERS_READ_TO_EOF" if evidence.zip else "NOT_APPLICABLE_DIRECTORY"}
    except Exception as error:
        audit.error("audit.exception", error)
    finally:
        if evidence:
            evidence.close()
    counts = Counter(check["result"] for check in audit.checks)
    report["summary"] = {"checks": len(audit.checks), "passed": counts["PASS"], "failed": counts["FAIL"], "dataAudit": "PASS" if counts["FAIL"] == 0 else "FAIL_OR_INCOMPLETE", "performanceVerdict": "NOT_EVALUATED_DIAGNOSTIC_ONLY", "visualReview": "SEPARATE"}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    encoded = (json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()
    args.output.write_bytes(encoded)
    print(json.dumps({"output": str(args.output), "bytes": len(encoded), "sha256": sha256(encoded), **report["summary"]}))
    return 0 if counts["FAIL"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
