"""Derive a source-attributed C6 adapter for a newly checked Relay publication."""
import hashlib
import json
import re

RUNTIME_HEAD = "541ca9da4779a96a11eb6e0df36ec3c9aaf14127"
OLD_DOCUMENT_ID = "894f3fb3-d039-4286-95b0-bc612a133ea1"
OLD_VERSION_ID = "ccb17349-52dd-41a1-ab0b-a87e673b80c4"
OLD_LIVE_CHECKSUM = "88cf3683a770f2d90d7a3b85f10ca15e7244feddf2c02f59977b149fbcca0a56"
OLD_VERSION_CHECKSUM = "2dbd699ea7e0be4e7ff74732143dd271549a00fd2586aebbf5bbf73e685ebc6a"
OLD_AUTHORED_SPRINT = "059b18da01eafba3caec0d5d82606c0d9797aafbf8df0d773d277a086d32b402"
OLD_MATERIALIZATION = "a4638baede7d8abd5e4831edd96478ac6f85d2982f97e4936b7476dcf9d3c634"
OLD_BYTE_LENGTH = 25388
SOURCE_PINS = {
    "verify-sol-materialization-case.sh": "b77d34c80b4bbb77d56860ee8e7be9e0c253a86847908f00593c7b1abef44cca",
    "verify-sol-materialization.ts": "b0e728628af58761ca6b4ac00f650384e1a1695bc8ebefe8265c94f271f27557",
    "verify-sol-workflow-catalog.ts": "f00f47a5ee17eedebe074769c2d72841342f9cdf817efedb3fcbe47ba46d63bb",
    "verify-sol-materialization-artifact.py": "d8faae79aa2dc650de66dd09b2cc21cd27b70136f075e7c7c8c5410a70096883",
}
ID_OCCURRENCES = {
    "verify-sol-materialization.ts": (1, 1),
    "verify-sol-workflow-catalog.ts": (1, 1),
    "verify-sol-materialization-artifact.py": (0, 0),
    "verify-sol-materialization-case.sh": (1, 1),
}
OLD_CASE_GUARD = b'''script=$(realpath -- "${BASH_SOURCE[0]}")
verifier=${script%/*}/verify-sol-materialization.ts
catalog=${script%/*}/verify-sol-workflow-catalog.ts
handoff_verifier=${script%/*}/verify-sol-materialization-artifact.py
runtime=$(git -C "${script%/*}" rev-parse --show-toplevel)
runtime_head=$(git -C "$runtime" rev-parse HEAD)
for file in "$script" "$verifier" "$catalog" "$handoff_verifier"; do
  [[ $(git hash-object --no-filters -- "$file") == "$(git -C "$runtime" rev-parse "$runtime_head:${file#"$runtime/"}")" ]]
done'''


def _need(value, message):
    if not value:
        raise ValueError("C6 control addendum: " + message)


def _sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def _case_guard(transformed_hashes):
    lines = [
        'script=$(realpath -- "${BASH_SOURCE[0]}")',
        'verifier=${script%/*}/verify-sol-materialization.ts',
        'catalog=${script%/*}/verify-sol-workflow-catalog.ts',
        'handoff_verifier=${script%/*}/verify-sol-materialization-artifact.py',
        ': "${ORCHESTRA_SOL_C6_RUNTIME:?The exact pinned C6 runtime root is required}"',
        'runtime=$(realpath -e -- "$ORCHESTRA_SOL_C6_RUNTIME")',
        '[[ $(git -C "$runtime" rev-parse --show-toplevel) == "$runtime" ]]',
        'runtime_head=$(git -C "$runtime" rev-parse HEAD)',
        f'[[ $runtime_head == {RUNTIME_HEAD} ]]',
        'original_fixture="$runtime/modules/maestro/coordination/test/fixture"',
        'adapter_fixture=${script%/*}',
        "python3 - \"$original_fixture\" \"$adapter_fixture\" <<'PY'",
        'import hashlib,pathlib,sys',
        'original,adapter=map(pathlib.Path,sys.argv[1:])',
        'original_pins=' + repr(SOURCE_PINS),
        'adapter_pins=' + repr({name: transformed_hashes[name] for name in (
            "verify-sol-materialization.ts", "verify-sol-workflow-catalog.ts", "verify-sol-materialization-artifact.py")}),
        'for root,pins in ((original,original_pins),(adapter,adapter_pins)):',
        ' for name,wanted in pins.items():',
        '  if hashlib.sha256((root/name).read_bytes()).hexdigest()!=wanted:',
        "   raise SystemExit('C6 source pin or derived fixture hash mismatch: '+name)",
        'PY',
    ]
    return "\n".join(lines).encode()


def _check_proof(proof):
    _need(type(proof) is dict, "checked native publication proof required")
    document_id = proof.get("documentID")
    version_id = proof.get("publishedVersionID")
    _need(type(document_id) is str and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", document_id),
          "checked publication document ID must be a canonical UUID")
    _need(type(version_id) is str and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", version_id),
          "checked publication version ID must be a canonical UUID")
    _need(document_id != OLD_DOCUMENT_ID and version_id != OLD_VERSION_ID,
          "new C6 publication IDs must differ from the retained original")
    publication = proof.get("publication")
    _need(type(publication) is dict and publication.get("documentID") == document_id
          and publication.get("activeVersionID") == version_id,
          "checked publication object and IDs differ")
    materialization = proof.get("materialization")
    _need(type(materialization) is dict and set(materialization) == {"schemaIdentifier", "digest", "byteLength"}
          and materialization.get("schemaIdentifier") == "RelaySprint.Sprint"
          and type(materialization.get("byteLength")) is int and materialization["byteLength"] > 0,
          "actual native sprint materialization required")
    for value in (publication.get("livePublicationChecksum"), publication.get("immutableVersionBodyChecksum"),
                  proof.get("authoredSprintSHA256"), materialization.get("digest")):
        _need(type(value) is str and re.fullmatch(r"[a-f0-9]{64}", value), "checked sprint or publication digest missing")
    for key in ("sourceManifestSHA256", "proofSHA256"):
        _need(type(proof.get(key)) is str and re.fullmatch(r"[a-f0-9]{64}", proof[key]),
              "checked proof digest missing: " + key)
    for key in ("planRevisionID", "contextRecordID", "revisionHash", "contextHash"):
        _need(type(proof.get(key)) is str and proof[key], "checked proof binding missing: " + key)
    return document_id, version_id


def build_c6_adapter(runtime_head: str, original_files: dict[str, bytes], check_proof: dict) -> dict:
    """Return new fixture copies, proof binding, hashes and an exact reversal receipt."""
    _need(runtime_head == RUNTIME_HEAD, "runtime HEAD must match the C6 source fixture")
    _need(type(original_files) is dict and set(original_files) == set(SOURCE_PINS),
          "the exact four pinned runtime fixture files are required")
    for name, expected in SOURCE_PINS.items():
        raw = original_files[name]
        _need(type(raw) is bytes and _sha(raw) == expected,
              "runtime fixture source pin mismatch: " + name)

    document_id, version_id = _check_proof(check_proof)
    replacements = {
        OLD_DOCUMENT_ID.encode(): document_id.encode(),
        OLD_VERSION_ID.encode(): version_id.encode(),
    }
    value_replacements = {
        OLD_LIVE_CHECKSUM.encode(): check_proof['publication']['livePublicationChecksum'].encode(),
        OLD_VERSION_CHECKSUM.encode(): check_proof['publication']['immutableVersionBodyChecksum'].encode(),
        OLD_AUTHORED_SPRINT.encode(): check_proof['authoredSprintSHA256'].encode(),
        OLD_MATERIALIZATION.encode(): check_proof['materialization']['digest'].encode(),
        f"byteLength: {OLD_BYTE_LENGTH},".encode(): f"byteLength: {check_proof['materialization']['byteLength']},".encode(),
    }
    _need(all(old != new for old, new in value_replacements.items())
          and len(set(value_replacements.values())) == len(value_replacements),
          "new graph checksums and length must be independently reversible")
    transformed = {}
    counts = {}
    for name, original in original_files.items():
        expected_document, expected_version = ID_OCCURRENCES[name]
        document_count = original.count(OLD_DOCUMENT_ID.encode())
        version_count = original.count(OLD_VERSION_ID.encode())
        _need((document_count, version_count) == (expected_document, expected_version),
              "unexpected hardcoded publication ID occurrences: " + name)
        updated = original.replace(OLD_DOCUMENT_ID.encode(), replacements[OLD_DOCUMENT_ID.encode()])
        updated = updated.replace(OLD_VERSION_ID.encode(), replacements[OLD_VERSION_ID.encode()])
        if name == 'verify-sol-materialization.ts':
            for before, after in value_replacements.items():
                _need(updated.count(before) == 1 and after not in updated, "unique immutable graph assertion required")
                updated = updated.replace(before, after, 1)
        counts[name] = {"documentID": document_count, "publishedVersionID": version_count}
        transformed[name] = updated

    old_guard_count = transformed["verify-sol-materialization-case.sh"].count(OLD_CASE_GUARD)
    _need(old_guard_count == 1, "case-driver source and fixture pin seam must match exactly once")
    transformed_hashes = {name: _sha(raw) for name, raw in transformed.items()}
    transformed["verify-sol-materialization-case.sh"] = transformed["verify-sol-materialization-case.sh"].replace(
        OLD_CASE_GUARD, _case_guard(transformed_hashes), 1)
    hashes = {name: _sha(raw) for name, raw in transformed.items()}
    proof_binding = {key: check_proof[key] for key in (
        "documentID", "publishedVersionID", "publication", "planRevisionID", "contextRecordID",
        "revisionHash", "contextHash", "sourceManifestSHA256", "proofSHA256", "authoredSprintSHA256", "materialization")}
    metadata = {
        "schema": "sol-c6-control-addendum-adapter-r15",
        "sourceOnly": True,
        "nativeAuthorityCreated": False,
        "runtimeHead": runtime_head,
        "originalPins": dict(SOURCE_PINS),
        "originalSHA256": dict(SOURCE_PINS),
        "derivedSHA256": hashes,
        "publication": proof_binding,
        "idReplacementCounts": counts,
        "caseGuardOriginalSHA256": _sha(OLD_CASE_GUARD),
        "caseGuardDerivedSHA256": _sha(_case_guard(transformed_hashes)),
        "reversible": True,
    }
    adapter_sha = _sha(_canonical({"metadata": metadata, "files": hashes}))
    return {"files": transformed, "sha256": hashes, "metadata": metadata, "adapterSHA256": adapter_sha}


def reverse_c6_adapter(adapter: dict) -> dict[str, bytes]:
    """Reverse the two ID substitutions and the bounded driver seam exactly."""
    _need(type(adapter) is dict and set(adapter) == {"files", "sha256", "metadata", "adapterSHA256"},
          "C6 adapter receipt shape differs")
    files, hashes, metadata = adapter["files"], adapter["sha256"], adapter["metadata"]
    _need(type(files) is dict and set(files) == set(SOURCE_PINS)
          and metadata.get("schema") == "sol-c6-control-addendum-adapter-r15"
          and metadata.get("runtimeHead") == RUNTIME_HEAD
          and metadata.get("originalPins") == SOURCE_PINS
          and metadata.get("originalSHA256") == SOURCE_PINS
          and metadata.get("caseGuardOriginalSHA256") == _sha(OLD_CASE_GUARD)
          and metadata.get("reversible") is True,
          "C6 adapter receipt is not reversible")
    _need(_sha(_canonical({"metadata": metadata, "files": hashes})) == adapter["adapterSHA256"],
          "C6 adapter receipt digest differs")
    publication = metadata["publication"]
    document_id, version_id = publication["documentID"], publication["publishedVersionID"]
    reverse = {}
    for name, raw in files.items():
        _need(type(raw) is bytes and _sha(raw) == hashes[name] == metadata["derivedSHA256"][name],
              "derived fixture bytes changed: " + name)
        expected_document, expected_version = ID_OCCURRENCES[name]
        _need((raw.count(document_id.encode()), raw.count(version_id.encode())) ==
              (expected_document, expected_version), "derived publication ID occurrences changed: " + name)
        original = raw.replace(document_id.encode(), OLD_DOCUMENT_ID.encode())
        original = original.replace(version_id.encode(), OLD_VERSION_ID.encode())
        if name == 'verify-sol-materialization.ts':
            materialization = publication['materialization']; published = publication['publication']
            changes = {
                OLD_LIVE_CHECKSUM.encode(): published['livePublicationChecksum'].encode(),
                OLD_VERSION_CHECKSUM.encode(): published['immutableVersionBodyChecksum'].encode(),
                OLD_AUTHORED_SPRINT.encode(): publication['authoredSprintSHA256'].encode(),
                OLD_MATERIALIZATION.encode(): materialization['digest'].encode(),
                f"byteLength: {OLD_BYTE_LENGTH},".encode(): f"byteLength: {materialization['byteLength']},".encode(),
            }
            for before, after in changes.items():
                _need(before != after and original.count(after) == 1, "derived immutable graph assertion differs")
                original = original.replace(after, before, 1)
        if name == "verify-sol-materialization-case.sh":
            derived_guard = _case_guard({
                key: hashes[key] if key != name else _sha(original)
                for key in ("verify-sol-materialization.ts", "verify-sol-workflow-catalog.ts",
                            "verify-sol-materialization-artifact.py")
            })
            _need(_sha(derived_guard) == metadata["caseGuardDerivedSHA256"], "derived driver seam hash differs")
            _need(original.count(derived_guard) == 1, "derived driver seam changed")
            original = original.replace(derived_guard, OLD_CASE_GUARD, 1)
        _need(_sha(original) == metadata["originalSHA256"][name],
              "reversed fixture does not match its original pin: " + name)
        reverse[name] = original
    _need(_sha(_canonical({"metadata": metadata, "files": hashes})) == adapter["adapterSHA256"],
          "adapter metadata changed during reversal")
    return reverse


def validate_mac_composite(report, checked, modules):
    """Replay the Mac-collector/Linux-fixture C6 evidence without native writes.

    Snapshot/row authenticity is bounded by the qualified owner collector, whose
    live read-only SQLite comparison precedes dispatch and follows collection.
    The Mac host and the Linux fixture executor remain separate identities.
    """
    import base64
    import types
    from pathlib import PurePosixPath
    import bridge_common_r15 as b
    import mac_c6_r15
    import mac_host_r15

    _need(type(report) is dict and report.get('schema') == 'sol-mac-c6-composite-r15-v1',
          'actual Mac C6 composite required')
    projection = report['projection']; result = report['linuxResult']; binding = report['binding']
    _need(projection.get('schema') == 'sol-mac-c6-projection-r15-v1'
          and projection['executionHost'] == binding['executionHost'] == checked['executionHost'], 'Mac host differs')
    mac_host_r15.validate_host(binding['executionHost'])
    request = _sha(_canonical({k: v for k, v in projection.items() if k != 'requestID'}))
    _need(projection['requestID'] == request == result['requestID']
          and result['projectionSHA256'] == _sha(_canonical(projection))
          and result['schema'] == 'sol-mac-c6-linux-result-r15-v1' and result['fixtureStatus'] == 'PASS'
          and result['executionPlatform'] == 'linux' and result['nativeEventsCreated'] is False
          and result['macHostID'] == binding['executionHost']['hostID'], 'Mac projection or Linux result differs')
    _need(projection['planID'] == checked['planRevisionID'] == result['planID']
          and projection['contextID'] == checked['contextRecordID'] == result['contextID']
          and projection['currentCatalogCallID'] == checked['catalogCallEventID']
          and projection['afterSeq'] == checked['catalogAfterSeq'] and projection['sessionID'] == b.SID,
          'actual Mac plan, CURRENT or discovery differs')
    _need(projection['comparisonSessionID'] != b.SID and projection['caseManifest'] == {
        'head': '3c199f8ba92a808da542b387ef869dacf73cf9a2',
        'tree': 'e31ac27d009ee9112a62ebce499f7f0b12225614',
        'originalSource': 'e1efeec56ffc06ecfadfd902911f1a42d6de13fd',
        'originalTest': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
        'guardBase': 'd9785b747627c52e97b7647e94872973fb840c80',
        'worktree': binding['executionHost']['caseWorktree']}, 'exact Mac Case manifest differs')
    source = projection['sourceReceipt']
    names = ('nativeSchema', 'nativeRows', 'authoringSchema', 'authoringRows')
    _need(source['executionHost'] == binding['executionHost'] and source['readOnly'] is True
          and source['nativeEventsCreated'] is False and source['planID'] == projection['planID']
          and source['contextID'] == projection['contextID']
          and source['projectionHashes'] == {name: _sha(_canonical(projection[name])) for name in names}
          and result['sourceReceiptSHA256'] == _sha(_canonical(source)), 'actual source projection differs')
    head = report['parentHead']
    for snapshot in (source['before'], source['after'], report['macBefore'], report['macAfter']):
        mac_host_r15.check_snapshot(snapshot, binding, expected_sequence=head, idle=True)
    mac_host_r15.check_pair(source['before'], source['after'])
    mac_host_r15.check_pair(report['macBefore'], report['macAfter'])
    _need(source['after']['parentPrefix'] == report['macBefore']['parentPrefix'], 'native sealed prefix changed')
    mac_c6_r15.check_hosted_job(result, report['actualRun'], report['actualJob'], result['runtimeCommit'])
    _need(result['runtimeCommit'] == binding['executionHost']['runtimeCommit'], 'qualified runtime lineage differs')
    _need(result['negativeControls'] == ['judge-lost-blocking', 'judge-lost-diff', 'judge-context-changed', 'terminal-command-swapped']
          and result['sessionControl'] == 'REJECTED_AT_SESSION_SCOPED_LOOKUP'
          and result['bindingControl'] == 'REJECTED_AT_NATIVE_BINDING_COMPARISON'
          and result['catalogCallControl'] == result['catalogSequenceControl'] == 'REJECTED_AT_PINNED_CATALOG_WINDOW',
          'actual Linux negative controls differ')
    raw_private = b.unpack(report['privateResult']); private = json.loads(raw_private)
    _need(type(private) is dict and set(private) == {'schema', 'requestID', 'readbackB64'}
          and private['schema'] == 'sol-mac-c6-private-r15-v1' and private['requestID'] == request
          and _sha(raw_private) == result['privatePlainSHA256']
          and _sha(b.unpack(report['encryptedResult'])) == result['privateCipherSHA256'], 'encrypted C6 evidence differs')
    raw = base64.b64decode(private['readbackB64'], validate=True)
    _need(_sha(raw) == result['readbackSHA256'], 'actual Linux readback bytes differ')
    originals = {name: b.unpack(asset) for name, asset in report['originalFixtures'].items()}
    proof = projection['publication']
    _need(all(proof.get(name) == checked.get(name) for name in
              ('planRevisionID', 'contextRecordID', 'revisionHash', 'contextHash', 'documentID', 'publishedVersionID',
               'proofSHA256', 'sourceManifestSHA256', 'publication', 'authoredSprintSHA256', 'materialization')),
          'Mac publication proof differs')
    adapter = mac_c6_r15.derive(originals, proof, binding['executionHost']['caseWorktree'], result['runtimeCommit'])
    _need(mac_c6_r15.reverse(adapter) == originals and adapter['adapterSHA256'] == result['adapterSHA256'],
          'qualified reversible fixture source differs')
    delivery = b.parsed(b.unpack(report['delivery'])); bindings = delivery['bindings']
    _need(bindings['planRevisionID'] == projection['planID'] and bindings['contextRecordID'] == projection['contextID']
          and bindings['catalogAfterSeq'] == projection['afterSeq']
          and bindings['catalogCallEventID'] == projection['currentCatalogCallID']
          and bindings['runtimeRevision'] == result['runtimeCommit']
          and tuple(str(bindings[key]) for key in ('hostRun', 'hostJob', 'hostAttempt')) ==
              (result['runID'], result['jobID'], result['attempt'])
          and bindings['reviewerReadableOutputDirectory'] == binding['executionHost']['profileRoot'] + '/data/orchestra/tool-output',
          'review delivery must bind actual Linux fixture and Mac saved output')
    original = modules['c6_evidence_v5']; namespace = dict(vars(original))
    namespace['SOURCE_PINS'] = {name: (field, adapter['sha256'][name]) for name, (field, _) in original.SOURCE_PINS.items()}
    for name in ('validate_readback', 'checked_stage'):
        fn = getattr(original, name)
        namespace[name] = types.FunctionType(fn.__code__, namespace, fn.__name__, fn.__defaults__, fn.__closure__)
    staged, stage_text = namespace['checked_stage'](delivery['stage'], raw, bindings,
        '3c199f8ba92a808da542b387ef869dacf73cf9a2', 'e31ac27d009ee9112a62ebce499f7f0b12225614')
    readable_module = modules['c6_readable_v11']; readable_namespace = dict(vars(readable_module))
    readable_namespace['DIRECTORY'] = bindings['reviewerReadableOutputDirectory']
    fn = readable_module.checked_c6_readable
    reader = types.FunctionType(fn.__code__, readable_namespace, fn.__name__, fn.__defaults__, fn.__closure__)
    readable, readable_text = reader(b.encoded(delivery['readable']), bindings, raw)
    text = ('## Fresh Mac C6 and actual Linux fixture\n\n'
            'The qualified owner collector compared the raw projection against the live Mac stores before dispatch '
            'and after collection. This collector is the trust boundary; host identifiers and hashes alone do not authenticate it. '
            'The Linux fixture ran in Actions run ' + result['runID'] + ', job ' + result['jobID'] + ', attempt '
            + result['attempt'] + ', source ' + result['runtimeCommit'] + ', adapter ' + result['adapterSHA256'] + '. '
            'The Mac host remained the native executor. Historical Linux C6 was not relabeled.\n\n'
            + stage_text + '\n\n' + readable_text)
    return bindings, staged, readable, text


def stage_mac_composite(report, binding, modules):
    """Install exact Mac-readable copies of the real Linux C6 and derivatives."""
    import base64
    import datetime
    import os
    from pathlib import Path
    import urllib.parse
    import urllib.request
    import bridge_common_r15 as b
    import mac_c6_r15
    import mac_host_r15

    projection = report['projection']; result = report['linuxResult']; host = binding['executionHost']
    mac_c6_r15.check_result(binding, projection, result, report['actualRun'], report['actualJob'],
        expected_sequence=report['parentHead'], workflow_source=result['runtimeCommit'],
        live_before=report['macBefore'], live_after=report['macAfter'])
    private_raw = b.unpack(report['privateResult']); private = json.loads(private_raw)
    _need(private.get('schema') == 'sol-mac-c6-private-r15-v1' and private.get('requestID') == projection['requestID']
          and _sha(private_raw) == result['privatePlainSHA256']
          and _sha(b.unpack(report['encryptedResult'])) == result['privateCipherSHA256'], 'actual encrypted private result differs')
    raw = base64.b64decode(private['readbackB64'], validate=True)
    _need(_sha(raw) == result['readbackSHA256'], 'actual Linux C6 bytes differ')
    originals = {name: b.unpack(item) for name, item in report['originalFixtures'].items()}
    adapter = mac_c6_r15.derive(originals, projection['publication'], host['caseWorktree'], result['runtimeCommit'])
    _need(mac_c6_r15.reverse(adapter) == originals and adapter['adapterSHA256'] == result['adapterSHA256'],
          'actual derived fixture source differs')
    original, readable = modules['c6_evidence_v5'], modules['c6_readable_v11']
    directory = Path(host['profileRoot']) / 'data/orchestra/tool-output'
    _need(directory.resolve(strict=True) == directory and directory.name == 'tool-output', 'actual reviewer directory required')
    token = base64.b64encode(b'orchestra:' + mac_host_r15.private(binding['serverPasswordFile']).strip()).decode()
    query = urllib.parse.urlencode({'location[directory]': host['caseWorktree']})
    request = urllib.request.Request(binding['endpoint'] + '/api/agent?' + query,
                                    headers={'Authorization': 'Basic ' + token})
    with urllib.request.urlopen(request, timeout=10) as response:
        agent = json.load(response)
    _need(agent['location']['directory'] == host['caseWorktree'], 'actual agent location differs')
    lucy = [row for row in agent['data'] if row.get('id') == 'lucy']
    _need(len(lucy) == 1 and type(lucy[0].get('permissions')) is list, 'actual Lucy permissions required')
    rules = lucy[0]['permissions']
    prefix = 'sol-mac-c6-' + result['runID'] + '-' + result['jobID'] + '-' + result['attempt'] + '-' + _sha(raw)[:16]
    metadata = b.encoded({'schema': 'sol-mac-c6-linux-fixture-attempt-r15-v1', 'linuxResult': result,
                          'actualRun': report['actualRun'], 'actualJob': report['actualJob']})
    files = {prefix + '.readback.json': raw, prefix + '.attempt.json': metadata}
    files.update({prefix + '.' + name: data for name, data in adapter['files'].items()})
    manifest_name = prefix + '.manifest.json'
    derivative_names = [prefix + '.readable.json', prefix + '.fields.txt']
    for name in [*files, manifest_name, *derivative_names]:
        path = str(directory / name)
        _need(original.effect(rules, 'read', path) == 'allow'
              and original.effect(rules, 'external_directory', path) == 'allow', 'actual reviewer permissions differ')
    fd = original.destination_fd(directory)
    try:
        observations = [{**original.install(fd, name, data), 'path': str(directory / name)} for name, data in files.items()]
        c6 = json.loads(raw)
        public = projection['publication']; run = result['runID']; job = result['jobID']; attempt = result['attempt']
        manifest = {'schema': 'sol-c6-evidence-stage-v1', 'kind': 'operator-documentary-copy',
            'observedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'runtimeRevision': result['runtimeCommit'], 'hostRun': run, 'hostJob': job, 'hostAttempt': attempt,
            'sessionID': projection['sessionID'], 'projectID': b.PROJECT, 'planRevisionID': projection['planID'],
            'contextRecordID': projection['contextID'], 'caseHead': '3c199f8ba92a808da542b387ef869dacf73cf9a2',
            'caseTree': 'e31ac27d009ee9112a62ebce499f7f0b12225614', 'parentHeadBeforeValidation': report['parentHead'],
            'catalogAfterSeq': projection['afterSeq'], 'catalogCallEventID': projection['currentCatalogCallID'],
            'readbackPath': str(directory / (prefix + '.readback.json')), 'readbackSHA256': _sha(raw),
            'reviewerReadableOutputDirectory': str(directory), 'files': observations,
            'requiredControlEvidence': original.control_map(c6), 'restoredCatalogPair': c6['nativeCatalogPinControls']['restored'],
            'profileAccess': {'source': 'GET /api/agent for actual Mac Case; effective registered Lucy profile',
                'allFilesReadAllowed': True, 'allFilesExternalDirectoryAllowed': True},
            'nativeEventsCreated': False, 'permissionChanges': False,
            'claim': 'Exact Linux fixture output and source copies bound to the observed Mac projection.'}
        path = directory / manifest_name
        if path.exists():
            existing = json.loads(mac_host_r15.private(path))
            manifest['observedAt'] = existing['observedAt']
        manifest_raw = original.encoded(manifest)
        manifest_file = {**original.install(fd, manifest_name, manifest_raw), 'path': str(path)}
        derivatives = []
        for name, data, kind in zip(derivative_names, readable.derive(raw), ('json-structure', 'field-transcript')):
            record = original.install(fd, name, data)
            info = (directory / name).lstat()
            derivatives.append(dict(record, path=str(directory / name), kind=kind, nlink=info.st_nlink, ownerUID=info.st_uid))
        os.fsync(fd)
    finally:
        os.close(fd)
    bindings = {'sessionID': projection['sessionID'], 'projectID': b.PROJECT, 'runtimeRevision': result['runtimeCommit'],
        'planRevisionID': projection['planID'], 'contextRecordID': projection['contextID'],
        'revisionHash': public['revisionHash'], 'contextHash': public['contextHash'],
        'catalogAfterSeq': projection['afterSeq'], 'catalogCallEventID': projection['currentCatalogCallID'],
        'catalogSuccessEventID': c6['nativeCatalogDiscovery']['success']['id'], 'c6ReadbackSHA256': _sha(raw),
        'hostRun': run, 'hostJob': job, 'hostAttempt': attempt, 'reviewerReadableOutputDirectory': str(directory),
        'c6ReviewerReadbackPath': manifest['readbackPath'], 'c6StageManifestPath': str(path),
        'c6StageManifestSHA256': manifest_file['sha256'], 'c6ReadableJSONPath': derivatives[0]['path'],
        'c6ReadableFieldsPath': derivatives[1]['path']}
    source_record = dict(observations[0], nlink=1, ownerUID=os.getuid())
    readable_stage = {'schema': 'sol-current-c6-readable-stage-v1', 'installed': True,
        **{key: bindings[key] for key in readable.IDENTITY}, 'sourcePath': manifest['readbackPath'],
        'sourceSHA256': _sha(raw), 'sourceRecord': source_record, 'files': derivatives,
        'nativeEventsCreated': False, 'testsExecuted': False, 'originalsModified': False}
    bindings['c6ReadableStageReadbackSHA256'] = _sha(readable.encoded(readable_stage))
    return {'bindings': bindings, 'stage': {'manifest': manifest, 'manifestFile': manifest_file}, 'readable': readable_stage}
