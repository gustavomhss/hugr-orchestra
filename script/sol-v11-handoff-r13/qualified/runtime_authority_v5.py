"""Pure gate/rendering for the exact committed operational runtime amendment.

No filesystem, process, network, native event or tool action occurs on import/call.
The stage manifest is an operator observation; live file readback remains in the
existing admission preflight. Constants below are pinned to the published bytes.
"""
import hashlib
import json
from pathlib import PurePosixPath
import re

SOURCE_COMMIT = '4d894f13441691e4c058cfc7cdd3d1249a3523bd'
RUNTIME = 'c88a2cab724a337e0327987816639622d3ad3b04'
RUNTIME_TREE = '02a6ed77341a59838c6014127f698944cca65c16'
CASE_HEAD = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_TREE = 'e31ac27d009ee9112a62ebce499f7f0b12225614'
DIRECTORY = '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output'
AUTHORITY_FILE = 'sol-operational-runtime-authority-v5.json'
PINS = {
    AUTHORITY_FILE: (13157, 'b263954b2ce87cdc6740a7e2ba5dcb17b9ad5e3f8278c9c36a5c80d853a3735a'),
    'runtime-lineage-evidence.json': (18709, '8cdd3349c6dd47b3017f6f982932d213f3c51103e85070a2d071013a713c87d2'),
    'runtime-gate-runs.json': (5366, '1d67c6c6d604f854ce8dbd85bd5d150a81d90da1c666ff945495e54ec68e4992'),
}
C1_FILES = {'sol-qualification-write-edit-46543377598' + suffix
            for suffix in ('.md', '.log', '.result.json', '.source.ts', '.metadata.json', '.parity.json')}
FIELD_BINDINGS = [
    {
        'document': 'runtime-authority.json',
        'pointer': '/role',
        'historicalValue': 'Deployment qualification for the isolated Actions Linux campaign. The separate case checkout supplies the TUI baseline and published workflow. Native Orchestra executes from this pinned runtime checkout.',
        'effectiveValue': 'Deployment qualification for this isolated Actions continuation uses runtime c88a2cab724a337e0327987816639622d3ad3b04. The immutable case supplies the TUI source, published graph and unchanged requirements. Its cd9 runtime receipt describes the previous deployment only.',
    },
    {
        'document': 'runtime-authority.json',
        'pointer': '/runtimeCommit',
        'historicalValue': 'cd9a06ce3aa7c568109cd57e5ce3b7ee39d47207',
        'effectiveValue': RUNTIME,
    },
    {
        'document': 'runtime-authority.json',
        'pointer': '/runtimeTree',
        'historicalValue': '4ad0fe6298a5c125c9b294a7907d23e8779ffdfb',
        'effectiveValue': RUNTIME_TREE,
    },
    {
        'document': 'runtime-authority.json',
        'pointer': '/currentRuntimeQualification',
        'historicalValueRef': 'https://github.com/gustavomhss/hugr-orchestra/blob/3c199f8ba92a808da542b387ef869dacf73cf9a2/docs/handoffs/sol-native-review/runtime-authority.json#/currentRuntimeQualification',
        'effectiveValueRef': '#/qualification',
        'resolution': 'The immutable object remains the full historical cd9 qualification record. It is not the current c88 execution identity. The current qualification is the cumulative object in this amendment; every old subfield reference retains its historical source attribution.',
    },
    {
        'document': 'relay-workflow.json',
        'pointer': '/nativeOperatorQualification/observedControl/ref',
        'historicalValue': 'runtime-authority.json#/currentRuntimeQualification',
        'effectiveValueRef': '#/qualification',
        'resolution': 'The observed-control requirement is met through preserved historical controls plus the complete current-runtime delta and separately bound actual current receipts. No requirement is removed.',
    },
]

def require(ok, message):
    if not ok:
        raise ValueError(message)

def checked_authority(stage_raw: bytes, bindings: dict):
    """Return (actual observed evidence, explicit five-field card supplement)."""
    require(isinstance(stage_raw, bytes) and isinstance(bindings, dict), 'Authority stage inputs have wrong types')
    digest = hashlib.sha256(stage_raw).hexdigest()
    require(bindings.get('runtimeAuthorityStageReadbackSHA256') == digest, 'Authority stage raw hash differs')
    require(bindings.get('runtimeAuthoritySourceCommit') == SOURCE_COMMIT, 'Authority source commit differs')
    require(bindings.get('runtimeRevision') == RUNTIME, 'Authority active runtime differs')
    for key, expected in (('caseHead', CASE_HEAD), ('caseTree', CASE_TREE)):
        if key in bindings:
            require(bindings[key] == expected, 'Authority case binding differs: ' + key)
    stage = json.loads(stage_raw)
    require(isinstance(stage, dict), 'Authority stage must be an object')
    manifest = stage.get('manifest', stage)
    require(isinstance(manifest, dict) and manifest.get('kind') == 'operator-documentary-copy',
            'Authority is not an actual documentary-copy manifest')
    require(manifest.get('runtimeRevision') == RUNTIME and
            str(manifest.get('hostRun')) == str(bindings.get('hostRun')) and
            re.fullmatch('[1-9][0-9]*', str(bindings.get('hostRun', ''))), 'Authority stage host/runtime differs')
    for key in ('hostJob', 'hostAttempt'):
        if key in manifest:
            require(str(manifest[key]) == str(bindings.get(key)), 'Authority stage host tuple differs: ' + key)
    require(manifest.get('nativeEventsCreated') is False and manifest.get('permissionChanges') is False,
            'Authority stage must create no native event or permission change')
    require(manifest.get('runtimeAuthoritySourceCommit', SOURCE_COMMIT) == SOURCE_COMMIT,
            'Authority manifest identifies another source commit')
    require(manifest.get('reviewerReadableOutputDirectory') == DIRECTORY and
            bindings.get('reviewerReadableOutputDirectory') == DIRECTORY, 'Authority saved-output directory differs')
    directory = PurePosixPath(DIRECTORY)
    authority_path = str(directory / AUTHORITY_FILE)
    require(bindings.get('runtimeAuthorityPath') == authority_path and
            bindings.get('runtimeAuthoritySHA256') == PINS[AUTHORITY_FILE][1], 'Authority primary locator/hash differs')
    files = manifest.get('files')
    require(isinstance(files, list) and len(files) == 9 and all(isinstance(item, dict) for item in files),
            'Expected complete six-C1 plus three-authority stage')
    require({item.get('file') for item in files} == C1_FILES | set(PINS), 'Authority stage file roster differs')
    selected = []
    for item in files:
        path = PurePosixPath(item.get('path', ''))
        require(path.is_absolute() and str(path) == item['path'] and path.parent == directory and
                path.name == item['file'] and '..' not in path.parts and
                item.get('mode') == '0400' and item.get('regular') is True,
                'Authority stage file is not a canonical flat readonly regular file')
        if item['file'] not in PINS:
            continue  # The existing qualification gate validates the six unchanged C1 hashes.
        expected_bytes, expected_sha = PINS[item['file']]
        require(type(item.get('bytes')) is int and item['bytes'] == expected_bytes and item.get('sha256') == expected_sha,
                'Committed authority document bytes/hash differ: ' + item['file'])
        selected.append({key: item[key] for key in ('file', 'path', 'bytes', 'sha256', 'mode', 'regular')})
    selected.sort(key=lambda item: list(PINS).index(item['file']))
    evidence = {
        'schema': 'sol-runtime-authority-evidence-v1', 'sourceCommit': SOURCE_COMMIT,
        'runtimeRevision': RUNTIME, 'caseHead': CASE_HEAD, 'caseTree': CASE_TREE,
        'directory': DIRECTORY, 'authorityPath': authority_path, 'authoritySHA256': PINS[AUTHORITY_FILE][1],
        'files': selected, 'stageReadbackSHA256': digest,
        'hostRun': bindings['hostRun'], 'fieldBindings': json.loads(json.dumps(FIELD_BINDINGS)),
    }
    lines = [
        '## Current operational runtime authority and exact precedence', '',
        f'Adopt the exact committed operational amendment from source `{SOURCE_COMMIT}` at `{authority_path}`, SHA-256 `{PINS[AUTHORITY_FILE][1]}`, as the current operational authority for only the five enumerated fields below. Its exact readable bytes are staged; this is not a hash-only reference.',
        f'The active execution runtime is `{RUNTIME}`, tree `{RUNTIME_TREE}`. The immutable case remains `{CASE_HEAD}`, tree `{CASE_TREE}`. The deployment identity is not simultaneously cd9 and c88.', '',
        '| Original document and JSON pointer | Explicit effective binding for this continuation |',
        '| --- | --- |',
    ]
    for binding in FIELD_BINDINGS:
        value = binding.get('effectiveValue')
        if value is None:
            value = f"`{authority_path}#/qualification`. " + binding['resolution']
        lines.append(f"| `{binding['document']}#{binding['pointer']}` | {value} |")
    lines.extend([
        '', 'The original operator requirements AND the immutable published graph requirements both remain required. Every nested reference to the original cd9 qualification, including installedRuntime, retains its historical source identity; none is relabeled as a c88 execution.',
        'The amendment supplies preserved historical qualification plus the complete nine-production-path cd9→c88 delta, with each current production blob tied to its actual successful Linux test snapshot. The separate fourteen-blob C1 comparison qualifies that component only. No new execution of the historical controls or complete end-to-end qualification is claimed.',
        '', 'Exact readable amendment and supporting evidence:', '',
    ])
    for item in selected:
        lines.append(f"- `{item['path']}`; {item['bytes']} bytes; SHA-256 `{item['sha256']}`.")
    lines.extend([
        '', 'The immutable C6 PENDING wording is a before-VALID requirement. The actual current plan/catalog/Session-bound C6 must satisfy it through externally retained, staged bytes and their exact card bindings; the self-referential case documents are not rewritten to PASS.',
        'All original checks, before-presentation and before-dispatch requirements, native reviewer independence, owner action, candidate checks, Relay, integration and Atlas gates remain in force. C22 remains deferred. This amendment creates no native approval or finding disposition; the v4 FIX_FIRST remains durable and unchanged.',
    ])
    return evidence, '\n'.join(lines)
