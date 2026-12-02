"""Reuse the original v5/c88 observations with explicit historical attribution.

The installed v9 runtime is checked separately by runtime_delta_v9.  Nothing in
this module changes an old manifest, receipt, source pin or stage observation.
"""
import json

from runtime_authority_v5 import checked_authority
from readable_evidence_v5b import (
    IDENTITY, SPEC, checked_readable, encoded, need,
    remote_readable_preflight as original_readable_preflight,
)

BASELINE_RUNTIME = 'c88a2cab724a337e0327987816639622d3ad3b04'
HISTORICAL_HOST = {'hostRun': 46582435680, 'hostJob': 142420163318, 'hostAttempt': 1}


def checked_historical_authority(stage_raw, bindings):
    historical = dict(bindings, runtimeRevision=BASELINE_RUNTIME, **HISTORICAL_HOST)
    evidence, _ = checked_authority(stage_raw, historical)
    lines = [
        '## Preserved historical runtime authority', '',
        'The following unchanged published files establish the cumulative qualification through c88. '
        'Their five field resolutions remain historical c88 resolutions. The explicit v9 delta supplement below '
        'supplies the active runtime identity and cumulative qualification; no old receipt is relabeled.', '',
    ]
    for item in evidence['files']:
        lines.append(f"- `{item['path']}`; {item['bytes']} bytes; SHA-256 `{item['sha256']}`.")
    return evidence, '\n'.join(lines)


def checked_historical_readable(stage_raw, bindings):
    stage = json.loads(stage_raw)
    need(isinstance(stage, dict), 'Missing original readable stage')
    # These identities are shared with the continuation, not retrospectively
    # assigned to the old stage. Its plan/context/runtime stay original below.
    for key in ('caseHead', 'caseTree', 'sessionID', 'projectID'):
        need(stage.get(key) == bindings.get(key, SPEC.get(key)), 'Historical delivery identity differs: ' + key)
    for key, expected in HISTORICAL_HOST.items():
        need(stage.get(key) == expected, 'Original historical host differs: ' + key)
    historical = dict(bindings)
    for key in IDENTITY:
        historical[key] = stage.get(key)
    evidence, _ = checked_readable(stage_raw, historical)
    manifest = evidence['stage']['manifest']
    directory = SPEC['directory']
    lines = [
        '## Preserved readable c88 evidence', '',
        f"Original readable manifest: `{stage['manifestFile']['path']}`, SHA-256 `{SPEC['manifestSHA256']}`. "
        f"The original stage has SHA-256 `{evidence['stageReadbackSHA256']}` and retains its own plan, context and runtime identities.",
        f"Its {manifest['runtimeSourceFiles']} exact source snapshots remain attributed to `{BASELINE_RUNTIME}`. "
        'Admission checks their unchanged staged bytes and their c88 Git objects. The separate v9 delta proves '
        'which baseline production blobs remain identical and supplies the complete changed approval source and regressions.',
        f"The c88 C6 derivative at raw SHA-256 `{SPEC['c6SHA256']}` is historical. Fresh v9 C6 delivery, "
        'including its own complete readable JSON and transcript, is separately bound below.',
        '', '| Historical source | Complete JSON structure | Complete field transcript |',
        '| --- | --- | --- |',
    ]
    for source in manifest['sources']:
        if 'prettyFile' in source:
            lines.append(f"| `{source['sourceID']}` | `{directory}/{source['prettyFile']}` | `{directory}/{source['transcriptFile']}` |")
    lines += ['', 'Read the new delta source for current approval behavior. Homonymous case files and c88 snapshots '
              'retain their own source identities. All original requirements, historical controls and current native gates remain required.']
    return evidence, '\n'.join(lines)


def remote_historical_readable_preflight(evidence):
    source = original_readable_preflight(evidence)
    old = """    for directory, spec, expected in ((root + '/runtime', 'HEAD', READABLE_SPEC['runtimeRevision']),
                                     (root + '/runtime', 'HEAD^{tree}', READABLE_SPEC['runtimeTree']),"""
    new = """    # Historical object identity: active HEAD is verified by the separate v9 delta.
    for directory, spec, expected in ((root + '/runtime', READABLE_SPEC['runtimeRevision'], READABLE_SPEC['runtimeRevision']),
                                     (root + '/runtime', READABLE_SPEC['runtimeRevision'] + '^{tree}', READABLE_SPEC['runtimeTree']),"""
    need(source.count(old) == 1, 'Historical identity adapter source differs')
    source = source.replace(old, new, 1)
    old = "str(manifest['hostJob'])"
    need(source.count(old) == 1, 'Historical host identity adapter differs')
    source = source.replace(old, "str(payload['jobID'])", 1)
    old = "os.environ[variable] == str(manifest[key])"
    need(source.count(old) == 1, 'Historical Actions adapter differs')
    source = source.replace(old, "os.environ[variable] == str(payload[{'hostRun': 'runID', 'hostAttempt': 'attempt'}[key]])", 1)
    old = "            raw, _ = _re_read(directory_source + '/' + source['path'], source)"
    new = """            if source['kind'] == 'runtime-source':
                raw = subprocess.check_output(['git', '-C', directory_source, 'show', commit + ':' + source['path']],
                    env=dict(os.environ, GIT_OPTIONAL_LOCKS='0'))
                _re_need(isinstance(runtime_delta_observation, dict), 'current qualified delta was not read')
                if source['path'] not in runtime_delta_observation['runtimeDeltaPaths']:
                    current_raw, _ = _re_read(directory_source + '/' + source['path'], source)
                    _re_need(current_raw == raw, 'unchanged installed source differs from its qualified historical blob')
            else:
                raw, _ = _re_read(directory_source + '/' + source['path'], source)"""
    need(source.count(old) == 1, 'Historical source adapter differs')
    source = source.replace(old, new, 1)
    old = "all(item['ownerUID'] == stage['ownerUID'] for item in all_records)"
    need(source.count(old) == 1, 'Historical owner adapter differs')
    source = source.replace(old, "all(item['ownerUID'] == os.getuid() for item in all_records)", 1)
    source += "\nreadable_evidence_observation.update(attribution='historical-c88', historicalRuntimeRevision=READABLE_SPEC['runtimeRevision'], historicalHostRun=46582435680, actualHostRun=payload['runID'], actualHostJob=payload['jobID'], originalC6IsHistorical=True)\n"
    return source
