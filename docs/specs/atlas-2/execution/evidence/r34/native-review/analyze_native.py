"""Read existing R33 artifacts and produce the R34 native no-patch review; no product execution."""
import argparse
import collections
import gzip
import hashlib
import json
from pathlib import Path

SURFACE = "/modules/atlas/boundary/src/generated/surface.js"
SERVER = "/packages/server/src/atlas-snapshot-response.ts"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot-receipt", type=Path, required=True)
    parser.add_argument("--benchmark-review", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    binding_path = Path(__file__).with_name("source-bindings.json")
    binding_bytes = binding_path.read_bytes()
    binding = json.loads(binding_bytes)
    originals = {Path(x["path"]).name: x for x in binding["durableEvidence"]}
    receipt_bytes = args.snapshot_receipt.read_bytes()
    receipt = json.loads(receipt_bytes)
    assert blob(receipt_bytes) == originals["atlas-snapshot-diagnostic-receipt.json"]["gitBlob"]
    benchmark_bytes = args.benchmark_review.read_bytes()
    benchmark = json.loads(benchmark_bytes)
    assert blob(benchmark_bytes) == originals["review.json"]["gitBlob"]
    assert benchmark["snapshot"] == "fd09a085ed49ef77597b3d1c33173d2858f7190b"
    assert benchmark["population"]["observed"] == 306
    assert benchmark["checks"]["failed"] == []
    assert all(x["identical"] for x in binding["files"])
    total = 0
    groups = collections.Counter()
    digest_callers = collections.Counter()
    digest_parts = {}
    equality_self = collections.Counter()
    eligibility_self = collections.Counter()
    sha_chains = collections.Counter()
    profiles = []
    for entry in receipt["profiles"]:
        path = args.snapshot_receipt.parent / entry["file"]
        compressed = path.read_bytes()
        raw = gzip.decompress(compressed)
        assert sha(compressed) == entry["compressedSha256"]
        assert sha(raw) == entry["sha256"]
        assert blob(compressed) == originals[path.name]["gitBlob"]
        profile = json.loads(raw)
        assert profile["sourceRevision"] == "3c49bfd0ffa27e88153e605279a42db67be55ac1"
        traces = profile["profile"]["stackTraces"]["traces"]
        profiles.append({"sequence": profile["sequence"], "file": path.name,
                         "gzipSha256": sha(compressed), "rawSha256": sha(raw),
                         "gitBlob": blob(compressed), "stacks": len(traces),
                         "handlerElapsedMs": profile["handlerElapsedMs"]})
        for trace in traces:
            total += 1
            frames = trace["frames"]
            names = [x["name"] for x in frames]
            surface = {x["name"] for x in frames if x.get("sourceURL", "").endswith(SURFACE)}
            server = {x["name"] for x in frames if x.get("sourceURL", "").endswith(SERVER)}
            if "capturedSnapshot" in surface:
                groups["nativeCapturedSnapshot"] += 1
            elif "sameData" in server:
                groups["fullInputEquality"] += 1
            elif server.intersection({"plainData", "eligibleInput"}):
                groups["inputEligibility"] += 1
            else:
                groups["other"] += 1
            if "sameData" in server:
                equality_self[names[0]] += 1
            elif server.intersection({"plainData", "eligibleInput"}):
                eligibility_self[names[0]] += 1
            if "readDigest" in surface:
                index = next(i for i, x in enumerate(frames)
                             if x["name"] == "readDigest" and x.get("sourceURL", "").endswith(SURFACE))
                caller = frames[index + 1]["name"] if index + 1 < len(frames) else "(root)"
                digest_callers[caller] += 1
                part = ("tuples" if "tuples" in surface else "canonicalization"
                        if surface.intersection({"canonicalForm", "serialize"}) else "kernelHash"
                        if surface.intersection({"hash", "hashC", "BLAKE3", "compress", "b2Compress"})
                        else "other")
                digest_parts.setdefault(caller, collections.Counter())[part] += 1
            if "readCatalogIndex" in surface and "artifactDigest" in surface and names[0] == "update":
                sha_chains.update([tuple(names[:names.index("capturedSnapshot") + 1])])
    assert total == 620 and sum(groups.values()) == total
    assert sum(sha_chains.values()) == 122
    share = lambda count: {"stacks": count, "percentOfRawStacks": count * 100 / total}
    resource = benchmark["firstMapResources"]["diagnostics"]
    report = {
        "schemaVersion": 1, "kind": "r34-native-readonly-no-patch-review",
        "decision": "NO_ADDITIONAL_NATIVE_PRODUCT_PATCH_RECOMMENDED",
        "canonicalHead": binding["canonicalHead"], "composedBase": binding["composedBase"],
        "productQualifiedCommit": binding["productQualifiedCommit"],
        "sourceBindingsFile": "source-bindings.json", "sourceBindingsSha256": sha(binding_bytes),
        "scope": "Native snapshot read, manifest construction and Server snapshot response. No new collection.",
        "actions": {"productFilesChanged": 0, "newCaches": 0, "githubMutations": 0,
                    "ciRunsStarted": 0, "productTestsBuildsTypechecksExecutedLocally": 0,
                    "subagentsSpawned": 0,
                    "localExecution": "Only JSON/gzip/hash/stack-count data analysis."},
        "evidence": {
            "snapshotProfile": {"runId": 47101549099, "snapshot": receipt["revision"],
                                "receiptSha256": sha(receipt_bytes), "profiles": profiles,
                                "rawStacks": total, "samplerMicroseconds": 5000,
                                "qualification": "DIAGNOSTIC_ONLY_NOT_CERTIFIED"},
            "latestBenchmark": {"runId": benchmark["runId"], "snapshot": benchmark["snapshot"],
                                "reviewSha256": sha(benchmark_bytes), "gitBlob": blob(benchmark_bytes),
                                "population": benchmark["population"],
                                "bitmapFirstMapP95ms": benchmark["operations"]["indexedFirstUsefulMap"]["bitmapReceiptMs"]["p95NearestRank"],
                                "snapshotTTFBp95ms": resource["snapshotTTFBms"]["p95NearestRank"],
                                "snapshotResponseEndP95ms": resource["snapshotResponseEndMs"]["p95NearestRank"],
                                "responseEndToDomObservationP95ms": resource["responseEndToDomObservationMs"]["p95NearestRank"]},
            "byteIdentity": "Local receipt, all three compressed raw profiles and latest benchmark review match Git blobs listed at canonical head 57a18.",
        },
        "profileDecomposition": {
            "exclusiveOuterGroups": {k: share(v) for k, v in groups.items()},
            "freshArtifactSha256": {"total": share(sum(sha_chains.values())),
                                   "chains": [{"frames": list(k), "stacks": v} for k, v in sha_chains.items()]},
            "readDigestImmediateCallers": {k: share(v) for k, v in digest_callers.items()},
            "readDigestPartsByImmediateCaller": {k: dict(v) for k, v in digest_parts.items()},
            "sameDataSelfFrames": dict(equality_self.most_common()),
            "eligibilitySelfFrames": dict(eligibility_self.most_common()),
        },
        "findings": [
            {"id": "fresh-index-fingerprint", "basis": "MEASURED_AND_SOURCE_VERIFIED",
             "paths": ["modules/atlas/packages/adapter-io/src/surface/read-source.ts",
                       "modules/atlas/packages/adapter-io/src/surface/read-catalog-index.ts"],
             "finding": "122 stacks are update -> artifactDigest -> readArtifact -> read -> readCatalogIndex -> capturedSnapshot. The catalog reader performs no second SHA256. createReadSources already returns the same captured value for repeated path requests.",
             "decision": "Preserve the fresh-byte SHA256 discriminator and canonical kernel digest. Do not add a metadata shortcut or another capture cache."},
            {"id": "http-proof-walks", "basis": "MEASURED_AND_SOURCE_VERIFIED",
             "paths": ["packages/server/src/atlas-snapshot-response.ts"],
             "finding": "97 stacks are full equality and 75 eligibility. The generic context callback occurs after eligibility and before equality, so moving/fusing equality into the first traversal can observe a different input or entry generation. Existing order, prototypes, descriptors, budgets, -0/undefined, clones, yield behavior and failure fallback remain required.",
             "decision": "Do not revive the rejected traversal fusion. One explicit keys self sample does not justify attributing the equality stage to Object.keys or adding a retained-key cache."},
            {"id": "git-witness-canonical-digest", "basis": "MEASURED_COST_WITH_INFERRED_OPPORTUNITY",
             "paths": ["modules/atlas/packages/adapter-io/src/surface/read-catalog.ts"],
             "finding": "readCatalogCode and readCatalogCodeWitness independently recapture Git stage text. The witness accounts for 18 readDigest stacks (2.90% of 620). Exact fresh-text equality could in principle reuse a prior canonical digest within a capture; the final Git read must remain.",
             "decision": "No patch: this is a small inferred opportunity, not a demonstrated substantial latency reduction. No new retained cache is proposed."},
            {"id": "manifest-canonicalization", "basis": "MEASURED_COST_WITHOUT_SMALL_PROVEN_REPLACEMENT",
             "paths": ["modules/atlas/packages/adapter-io/src/surface/read-manifest.ts",
                       "modules/atlas/packages/adapter-io/src/surface/read-source.ts"],
             "finding": "readDigest has 89 stacks with immediate caller snapshotReadManifest and 6 with identifyReadManifest. This establishes canonicalization/hash work, but does not isolate the observationDigest call from the other manifest digest calls. Full native observation values participate in identity.",
             "decision": "Do not replace the canonicalization or skip hashing via unchanged HEAD/manifest/index metadata. A persistent subtree or result cache would need its own exact-content proof, retention bounds and measured benefit; none is justified for this small R34 change."},
            {"id": "ancestor-memo-already-integrated", "basis": "SOURCE_VERIFIED",
             "paths": ["modules/atlas/packages/adapter-io/src/surface/read-catalog.ts"],
             "finding": "The current source includes the qualified per-call ancestor memo. read-source, read-manifest, read-catalog-index and atlas-snapshot-response retain the profiled blobs; all seven inspected source/instruction blobs are identical on 57a18 and the composed R34 base 1dd975.",
             "decision": "Keep the existing memo; do not duplicate it or imply the older profile measures its current stack proportion."},
        ],
        "recommendation": {
            "native": "Close this R34 native/server pass without a product patch or fresh native profiling.",
            "coordination": "Do not hold or duplicate the parent composition/type gates for this investigation.",
            "nextEvidence": "Use the already planned current-browser focal diagnosis to attribute work after the actual snapshot response and through current model/DOM/layout construction. Bind loaded sources and actual resource timestamps; do not reuse removed R32 proxy behavior as current attribution.",
            "interpretation": "The latest benchmark still observes substantial time before response completion and after it. These per-row distributions are separate; their p95 values are not additive. They do not identify a safe large native optimization.",
        },
        "limits": [
            "The three warm native profiles precede the integrated ancestor memo and are not a current R34 end-to-end benchmark.",
            "Reusing unchanged source blobs supports mechanism inspection, not transferring exact old stack percentages to the composed R34 runtime.",
            "Stack shares are sampling observations, not wall-time shares, invocation counts or predicted p95 savings.",
            "Nested digest and native groups overlap and must not be summed with their parent groups.",
            "Resource Timing is diagnostic and its buffer completeness was not observed; it is not paint or physical presentation.",
            "No overhead subtraction, corpus reduction, threshold change, synthetic data substitution or human acceptance.",
            "Historical C05/store search remains closed.",
        ],
    }
    data = (json.dumps(report, indent=2, ensure_ascii=False) + "\n").encode()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(data)
    print(json.dumps({"output": str(args.output), "bytes": len(data), "sha256": sha(data),
                      "decision": report["decision"], "stacks": total, "sourceFilesChanged": 0}, indent=2))


if __name__ == "__main__":
    main()
