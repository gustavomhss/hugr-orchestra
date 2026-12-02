"""Offline attribution of one later readonly observer and its strict index epoch.

Original native admission, restoration bytes and historical refusals remain
separate evidence. This module never writes an index or admits native input.
"""
NATIVE_ADMISSION_MANIFEST_SHA = "0cbd66843db8835dc0216b0e8d2a3e6755aaf82be680f365c7ad2e0f42c6f889"
ORIGINAL_INDEX_SHA = "8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992"
OBSERVED_INDEX_SHA = "28fd4707aadd6cfaa12bdd564dd32df01ed198f9d4f5992143911de807a2e2fe"
INDEX_BYTES = 2149336
ENTRY_COUNT = 16539
NORMALIZED_SHA = "7bdd562a85c8e80ceb0692208509ac46577061f627c3ec2b802bc05a96252c68"
STAT_FIELDS = ("ctimeSeconds", "ctimeNanoseconds", "mtimeSeconds", "mtimeNanoseconds", "device", "inode")
EXTENSIONS = [{"signature": "TREE", "bytes": 92624,
               "sha256": "172bc29a7f53811338ab6b86feefcab15b02d087b3ec1e403eb53207d863c2b6"}]
HISTORICAL_PINS = {
    "historicalObservationFailure": "eabce843c220feba8168ad60ccea9d9d3d55c5f7d4e2a44e5682461236183c50",
    "comparisonReadback": "6670daeccecbf088c1bbba7350fcb4868122231c5052b76a8d92bb561a5c7c96",
    "strictFacts": "6e2eff140c7e83c86772ee7988b0b59cfbe595b4da3691d1210fd3053effd07d",
    "acquisitionReadback": "d54bb5ca0bcc08196e0b25ff511ec48cda97b2d710ae021a70c2327be7f348ed",
    "caseDiagnosis": "8f2ec4c09e4e593add0cb3f77634085da715ec29a7e1f3df3db340f1d4f196a1",
    "priorAdmission": "1d3ea8f6a4c43cb54dcea393c97bfc28b292daa8009acf5571d8a10b8b908494",
    "firstObservation": "f9965c1b3f797bb27d1cff2bf076c9f2620bfb0f45cc6d89e76aa50cd30ece7a",
}


def retained_descriptor(V, value, evidence, reference):
    raw = evidence.raw[evidence.require(reference)]
    V.need(isinstance(value, dict) and value.get("bytes") == len(raw)
           and value.get("sha256") == V.sha(raw),
           "Index epoch historical descriptor differs from the retained exact bytes")


def historical_evidence(support, links, evidence, host, native_policy):
    V = support.base
    refs = links["r13"]["observationEpoch"]
    V.need(native_policy["manifest"] == NATIVE_ADMISSION_MANIFEST_SHA,
           "The later observer cannot relabel the original native admission source")
    for key, expected in HISTORICAL_PINS.items():
        V.need(evidence.hash(refs[key]) == expected, "Preserve the exact index-transition history: " + key)
    request_sha = evidence.hash(links["r13"]["recovery"]["request"])
    failed = evidence.json(refs["historicalObservationFailure"])
    V.need(failed.get("schema") == "sol-native-review-recovery-observation-failure-r13"
           and failed.get("executionHost") == host and failed.get("phase") == "observe"
           and failed.get("sourceManifestSHA256") == NATIVE_ADMISSION_MANIFEST_SHA
           and failed.get("requestSHA256") == request_sha and failed.get("outcome") == "FAILED_READ_ONLY_GUARD"
           and failed.get("failureCode") == "current-captured-clean-case-index-drift"
           and failed.get("failingFunction") == "restore_helper_r13.verify_case"
           and failed.get("failureMessage") == "Current captured clean case differs"
           and failed.get("underlyingActualDifference") == ["indexSHA256"]
           and failed.get("originalRestorationEvidenceUnchanged") is True
           and failed.get("unqualifiedDiagnosticIsNotAGuardPass") is True
           and all(failed.get(key) is False for key in ("canonicalIndexWrittenOrReset",
               "nativeInputSubmittedByFailedObservation", "additionalRecoveryPromptSubmitted")),
           "The failed observer was relabeled, reset the index, or replayed native input")
    for key, reference in (("actualPriorAdmission", "priorAdmission"),
                           ("firstQualifiedObservation", "firstObservation"),
                           ("strictIndexEpochFacts", "strictFacts")):
        retained_descriptor(V, failed.get(key), evidence, refs[reference])
    admission = evidence.json(refs["priorAdmission"])
    recovered = evidence.json(links["r13"]["recovery"]["observation"])
    V.need(admission.get("schema") == "sol-native-review-recovery-r13"
           and admission.get("state") == "admitted" and admission.get("nativeInputCreated") is True
           and admission.get("executionHost") == host and admission.get("requestSHA256") == request_sha
           and admission.get("nativeSourceManifestSHA256") == NATIVE_ADMISSION_MANIFEST_SHA
           and admission.get("r13NativeRecoveryAdapter") == recovered.get("r13NativeRecoveryAdapter"),
           "Retained actual admission is not the original single native recovery")
    strict = evidence.json(refs["strictFacts"])
    V.need(strict.get("schema") == "sol-native-index-strict-epoch-facts-r13"
           and strict.get("executionHost") == host and strict.get("originalSHA256") == ORIGINAL_INDEX_SHA
           and strict.get("observedSHA256") == OBSERVED_INDEX_SHA and strict.get("bytes") == INDEX_BYTES
           and strict.get("indexVersion") == 2 and strict.get("entryCount") == ENTRY_COUNT
           and strict.get("allowedChangedEntryByteRange") == [0, 24]
           and strict.get("strictNormalizedContentSHA256") == NORMALIZED_SHA
           and strict.get("sha1ChecksumsValid") is True and strict.get("onlyFirst24EntryBytesChanged") is True
           and strict.get("pathsObjectIDsModesFlagsStagesUIDGIDSizePaddingAndExtensionsUnchanged") is True
           and strict.get("changedEntries") == ENTRY_COUNT
           and strict.get("changedFieldCounts") == {name: ENTRY_COUNT for name in STAT_FIELDS}
           and strict.get("extensions") == EXTENSIONS
           and all(strict.get(key) is False for key in ("writerIdentified", "canonicalIndexWritten",
                                                       "nativeInputSubmitted", "qualifiedObservationClaimed")),
           "Historical strict index facts changed or claim unobserved authorship/qualification")
    for key, reference in (("originalAndObservedAcquisition", "acquisitionReadback"),
                           ("fullDiagnosticComparison", "comparisonReadback"), ("caseDiagnosis", "caseDiagnosis")):
        retained_descriptor(V, strict.get(key), evidence, refs[reference])
    comparison = evidence.json(refs["comparisonReadback"])
    V.need(comparison.get("schema") == "sol-native-index-v2-stat-cache-comparison-r13"
           and comparison.get("originalSHA256") == ORIGINAL_INDEX_SHA and comparison.get("observedSHA256") == OBSERVED_INDEX_SHA
           and comparison.get("bytes") == INDEX_BYTES and comparison.get("entryCount") == ENTRY_COUNT
           and comparison.get("onlyStatCacheFieldsChanged") is True
           and comparison.get("changedFieldCounts") == {name: ENTRY_COUNT for name in STAT_FIELDS},
           "Original diagnostic comparison changed")
    # The older diagnostic's normalizedContentSHA256 zeros additional stat fields.
    # It is retained as its own fact and is never substituted for the strict hash.
    return refs, admission, strict


OBSERVER_ENTRY_SHA = "d0e786ff02eb737a3f6ef6b50be98588f2b0bf2812cf864f48a695f8e4c0ce00"
# Derived from exact NativeR2 bootstrap 8f88a307… by the three unique replacements
# in the above frozen observer entry; independently compared with actual qualified output.
OBSERVER_BOOTSTRAP_SHA = "8d10122ea57ef7f12a278370900aaef1777ba0833f43308b03937a1697f23d0f"
OBSERVER_BOOTSTRAP_BYTES = 6505
INDEX_HELPER_SHA = "7b9a9481b409bd84f97a239eaaf1a067e082bf3a7cf7e8d2c3b6081df122e454"
ORIGINAL_CLIENT_SHA = "213cde9732136613df2de3810f0d815a36b971e67748acd4d025e77f11a754d2"
CONTRACT_SHA = "1926983315adc13ab57f560c82601070de4b440d935a2a3d2c2d43b0e19983f3"
REMOTE_SHA = "8a449a9897716133670d0704a84b078e50b6f5a381d4e28ddae6aa60d51a8035"
VIEW_HELPER_SHA = "9a17b0fe51da7b5a3606d8feb9bcae4ffbf0a009f4858c494b5d7f11f2e9ba68"


def required_modules(V, rows):
    expected = {"native_observer_r13.py": OBSERVER_ENTRY_SHA,
                "native_recovery_r13.py": ORIGINAL_CLIENT_SHA,
                "native_recovery_contract_r13.py": CONTRACT_SHA,
                "native_recovery_remote_r13.py": REMOTE_SHA,
                "historical_readonly_view_r13.py": VIEW_HELPER_SHA,
                "index_stat_epoch_r13.py": INDEX_HELPER_SHA}
    members = {row["path"]: row["sha256"] for row in rows}
    V.need(all(members.get(name) == digest for name, digest in expected.items()),
           "Readonly observer replaced an original native dependency or the qualified index helper")
    return expected


def file_metadata(V, value, path, digest, size, mode):
    V.need(isinstance(value, dict) and value.get("path") == path
           and value.get("sha256") == digest and value.get("bytes") == size
           and value.get("mode") == mode and value.get("nlink") == 1
           and all(type(value.get(key)) is int and value[key] >= 0
                   for key in ("bytes", "mode", "nlink", "uid", "gid", "device", "inode", "mtimeNS", "ctimeNS")),
           "Index epoch file metadata is incomplete or differs")


def check(support, links, evidence, host, pins, policy, operator_sha, native_policy):
    V, I = support.base, support.index_epoch
    refs, admission, strict = historical_evidence(support, links, evidence, host, native_policy)
    required = set(HISTORICAL_PINS) | {"receipt", "preparation", "observerBootstrap", "originalIndex", "observedIndex"}
    V.need(set(refs) == required, "Retain the complete separate observation-epoch evidence roster")
    original = evidence.raw[evidence.require(refs["originalIndex"])]
    observed_index = evidence.raw[evidence.require(refs["observedIndex"])]
    V.need(V.sha(original) == ORIGINAL_INDEX_SHA and V.sha(observed_index) == OBSERVED_INDEX_SHA
           and len(original) == len(observed_index) == INDEX_BYTES,
           "Retained original/current index bytes changed")
    comparison = I.compare_bytes(original, observed_index)
    V.need(comparison.get("normalization") == "first24BytesPerEntryOnly-excludingSHA1Trailer"
           and comparison.get("normalizedContentSHA256") == NORMALIZED_SHA
           and comparison.get("entryCount") == ENTRY_COUNT and comparison.get("changedEntries") == ENTRY_COUNT
           and comparison.get("changedFieldCounts") == {name: ENTRY_COUNT for name in STAT_FIELDS}
           and comparison.get("extensions") == EXTENSIONS,
           "Strict qualified index comparison did not preserve every non-stat byte")
    binding = evidence.json(links["transport"]["restorationBinding"])
    source_case = binding["currentCase"]
    V.need(source_case["indexSHA256"] == ORIGINAL_INDEX_SHA,
           "The historical restoration index binding was rewritten")
    current_case = dict(source_case, indexSHA256=OBSERVED_INDEX_SHA)
    expected_pins = {key: pins[key] for key in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256")}
    expected_evidence = {"diagnosticReadbackSHA256": evidence.hash(refs["caseDiagnosis"]),
                        "comparisonReadbackSHA256": evidence.hash(refs["comparisonReadback"]),
                        "strictEpochFactsSHA256": evidence.hash(refs["strictFacts"]),
                        "historicalObservationFailureSHA256": evidence.hash(refs["historicalObservationFailure"])}
    raw = evidence.raw[evidence.require(refs["receipt"])]
    receipt = V.parse(raw)
    V.need(I.encoded(receipt) == raw, "Index epoch receipt is not the original canonical bytes")
    target = str(I.ROOT / I.EPOCH_RELATIVE)
    canonical_index = str(I.CASE / ".git/index")
    V.need(receipt.get("schema") == "sol-native-index-stat-epoch-r13"
           and receipt.get("executionHost") == host and receipt.get("transportPins") == expected_pins
           and receipt.get("observationSourceManifestSHA256") == policy["manifest"]
           and receipt.get("nativeAdmissionSourceManifestSHA256") == NATIVE_ADMISSION_MANIFEST_SHA
           and receipt.get("restoreHelperSHA256") == pins["restorationHelperSHA256"]
           and receipt.get("evidence") == expected_evidence and receipt.get("epochDirectory") == target
           and receipt.get("canonicalIndexPath") == canonical_index
           and receipt.get("sourceCase") == source_case and receipt.get("observedCaseAtStage") == current_case
           and receipt.get("strictComparison") == comparison
           and all(receipt.get(key) is False for key in ("canonicalIndexWritten", "nativeInputSubmitted", "writerIdentified")),
           "Index epoch receipt changed source attribution, wrote the index or invented authority")
    file_metadata(V, receipt.get("originalIndexCopy"), target + "/original-index.raw",
                  ORIGINAL_INDEX_SHA, INDEX_BYTES, 0o400)
    file_metadata(V, receipt.get("observedIndexAtStage"), canonical_index, OBSERVED_INDEX_SHA, INDEX_BYTES, 0o600)
    recovery = evidence.json(links["r13"]["recovery"]["observation"])
    attempt = recovery["r13Recovery"]["attempt"]
    stripped_admission = {key: value for key, value in admission.items()
                          if key not in ("r13HistoricalReadonlyView", "r13NativeRecoveryAdapter")}
    V.need(attempt == stripped_admission, "Observation epoch changed the original admitted marker")
    marker_raw = support.recovery.encoded(attempt)
    file_metadata(V, receipt.get("originalAdmission"), str(I.ROOT / I.ADMISSION_RELATIVE),
                  V.sha(marker_raw), len(marker_raw), 0o600)
    copied, staged, marker = (receipt[name] for name in
                              ("originalIndexCopy", "observedIndexAtStage", "originalAdmission"))
    V.need(copied["uid"] == staged["uid"] == marker["uid"]
           and (copied["device"], copied["inode"]) != (staged["device"], staged["inode"]),
           "Index epoch copy is not a separate physical file owned by the original operator")
    wrapper = recovery.get("r13IndexEpoch", {})
    retained = {"receipt": receipt, "readbackSHA256": V.sha(raw), "readbackBytes": len(raw),
                "readbackPath": target + "/readback.json"}
    V.need(all(wrapper.get(key) == value for key, value in retained.items()),
           "Later native observation does not bind the retained index epoch receipt")
    verified = wrapper.get("verification", {})
    V.need(verified.get("scope") == "current-captured-clean-case"
           and verified.get("currentCase") == current_case
           and verified.get("strictComparisonSHA256") == V.sha(I.encoded(comparison))
           and verified.get("canonicalIndexWritten") is False,
           "Later native observation lacks an actual pre-Task strict index verification")
    file_metadata(V, verified.get("currentIndex"), canonical_index, OBSERVED_INDEX_SHA, INDEX_BYTES, 0o600)
    current_index = verified["currentIndex"]
    V.need(current_index["uid"] == copied["uid"]
           and (current_index["device"], current_index["inode"]) != (copied["device"], copied["inode"]),
           "Current index descriptor lost its original owner or became the control copy")
    source_preparation = evidence.json(links["r13"]["recovery"]["preparation"])
    expected_adapter = {
        "schema": "sol-native-review-observation-adapter-r13-r3",
        "sourceManifestSHA256": policy["manifest"], "entrypoint": "native_observer_r13.py",
        "nativeAdmissionSourceManifestSHA256": NATIVE_ADMISSION_MANIFEST_SHA,
        "nativeClientSHA256": ORIGINAL_CLIENT_SHA, "contractSHA256": CONTRACT_SHA,
        "remoteSHA256": REMOTE_SHA, "viewHelperSHA256": VIEW_HELPER_SHA,
        "indexEpochHelperSHA256": INDEX_HELPER_SHA, "restoreHelperSHA256": pins["restorationHelperSHA256"],
        "nativeOperationSHA256": source_preparation.get("operationSHA256"),
        "nativeRequestSHA256": evidence.hash(links["r13"]["recovery"]["request"]),
        "originalIndexSHA256": ORIGINAL_INDEX_SHA, "observedIndexSHA256": OBSERVED_INDEX_SHA,
        "normalizedIndexSHA256": NORMALIZED_SHA, "evidence": expected_evidence,
        "admissionAllowed": False, "canonicalIndexWritesAllowed": False}
    adapter = recovery.get("r13ObservationAdapter")
    V.need(adapter == expected_adapter and V.digest(expected_adapter["nativeOperationSHA256"])
           and policy["modules"].get("native_observer_r13.py") == operator_sha,
           "Readonly observation adapter does not preserve the original native operation/admission")
    bootstrap = evidence.raw[evidence.require(refs["observerBootstrap"])]
    V.need(V.sha(bootstrap) == OBSERVER_BOOTSTRAP_SHA and len(bootstrap) == OBSERVER_BOOTSTRAP_BYTES,
           "Readonly observer bootstrap differs from the exact separately qualified source")
    prepared = evidence.json(refs["preparation"])
    V.need(prepared.get("schema") == "sol-native-review-observer-preparation-r13-r3"
           and prepared.get("phase") == "observe" and prepared.get("executionHost") == host
           and prepared.get("observationSourceManifestSHA256") == policy["manifest"]
           and prepared.get("nativeAdmissionSourceManifestSHA256") == NATIVE_ADMISSION_MANIFEST_SHA
           and prepared.get("credentialManifestSHA256") == source_preparation["credentialManifestSHA256"]
           and prepared.get("nativeRequestSHA256") == expected_adapter["nativeRequestSHA256"]
           and prepared.get("nativeOperationSHA256") == expected_adapter["nativeOperationSHA256"]
           and prepared.get("observerBootstrapSHA256") == evidence.hash(refs["observerBootstrap"])
           and prepared.get("transportPins") == expected_pins
           and prepared.get("r13ObservationAdapter") == adapter
           and prepared.get("r13NativeRecoveryAdapter") == recovery.get("r13NativeRecoveryAdapter")
           and prepared.get("nativeInputSubmitted") is False and prepared.get("canonicalIndexWritten") is False,
           "Readonly observer preparation differs from the separately qualified actual observation")
    handoff_adapter = {
        "sourceManifestSHA256": policy["manifest"], "entrypoint": "native_observer_r13.py",
        "testCount": policy["tests"], "indexEpochHelperSHA256": INDEX_HELPER_SHA,
        "nativeAdmissionSourceManifestSHA256": NATIVE_ADMISSION_MANIFEST_SHA,
        "originalIndexSHA256": ORIGINAL_INDEX_SHA, "observedIndexSHA256": OBSERVED_INDEX_SHA,
        "normalizedIndexSHA256": NORMALIZED_SHA}
    handoff_refs = (links["v11"]["ownerPreparation"], links["v11"]["firstDispatch"], links["r13"]["heldObservation"])
    for position, identity in enumerate(handoff_refs):
        value = evidence.json(identity)
        V.need(value.get("r13Provenance", {}).get("observationAdapter") == handoff_adapter,
               "Handoff lost the separately qualified readonly observation adapter")
        if position == 0:
            V.need("r13IndexEpoch" not in value, "Data-only owner preparation claims an executed index epoch")
        else:
            V.need(value.get("r13IndexEpoch") == retained,
                   "Post-Task Handoff must retain the epoch receipt without asserting an unchanged current index")
    return {"sourceManifestSHA256": policy["manifest"], "operatorSourceSHA256": operator_sha,
            "indexHelperSHA256": INDEX_HELPER_SHA, "indexEpochReceiptSHA256": V.sha(raw),
            "historicalFailureSHA256": evidence.hash(refs["historicalObservationFailure"]),
            "nativeAdmissionSourceManifestSHA256": NATIVE_ADMISSION_MANIFEST_SHA,
            "originalIndexSHA256": ORIGINAL_INDEX_SHA, "observedIndexSHA256": OBSERVED_INDEX_SHA,
            "strictNormalizedContentSHA256": NORMALIZED_SHA, "historicalBindingRewritten": False,
            "canonicalIndexWritten": False, "newNativeAdmissionCreated": False,
            "postTaskCurrentIndexUnchangedClaimed": False}
