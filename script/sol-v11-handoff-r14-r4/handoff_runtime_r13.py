"""Linux-only orchestration of pinned native V11 programs with explicit r13 guards."""
import base64
import contextlib
import io
import json
import os
import stat
from pathlib import Path
import re
import sys

import handoff_guard_r13 as guards
import handoff_authority_r14 as authority
import handoff_prepare_r13 as prep
import handoff_source_r13 as source
from handoff_io_r13 import need, sha

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = '/home/runner/work/hugr-orchestra/hugr-orchestra'

PRELUDE = r'''
_v11_q = _r13_modules['continuation_r11']
_r14_authority = _r13_modules['handoff_authority_r14']
_r14_source = _r13_modules['handoff_source_r14']
HOST = _r13_context['mapping']['executionHost']
_r13_last_guard = None

def _r13_run_guard(post_task, idle=False, terminal=False, expected=None):
    global _r13_last_guard
    _r13_last_guard = _r13_guard.guard(_r13_context, _r13_cold, _r13_modules, _r13_files, payload,
        post_task=post_task, require_idle=idle, require_terminal=terminal, expected_head=expected)
    need(_r13_last_guard['coldGateSHA256'] == payload['r13Provenance']['coldGateSHA256'],
         'Actual completed cold proof changed')
    return _r13_last_guard

def v11_preflight():
    return _r13_run_guard(False, True, True, payload['expectedSequence'])

def v11_postflight():
    return _r13_run_guard(True, True, False, payload['expectedSequence'])

def r13_native_preservation(db):
    current = payload.get('executionState') or payload['state']
    return _r13_guard.native_preservation(db, _r13_context, _r13_modules, payload, current, _r13_files)

def r13_historical_files():
    return _r13_guard.preserved_files(_r13_context, True)

def execution_preservation():
    value = _r13_run_guard(True)
    return value['runtime']['custody']

def _r13_check_h3_hosts(state):
    bound = _r14_authority.reconstruct(payload['r14Authority'], _r13_files, _r13_modules)
    wanted = dict(bound['state'], validationRecordID=bound['authority']['bindings']['validationRecordID'])
    need(state == wanted and HOST == bound['authority']['executionHost'], 'Actual R14 H3 authority differs')
    need(all(payload[name] == HOST[name] for name in ('runID', 'jobID', 'attempt')),
         'Actual H3 transport differs')

def v11_held_dispatch_readback(value):
    return _r14_source.checked_held_dispatch(value, payload['state'], payload['firstDispatch'])

def _r14_native_bun():
    _, binary, _ = _r13_cold.q.process_boundary(HOST)
    need(_r13_cold.hash_file(binary, 512 * 1024 * 1024) == _r13_context['mapping']['nativeBinary'],
         'Actual qualified native Bun binary changed')
    return str(binary)

def _r14_verify_staged_presentation():
    directory = pathlib.Path(_r14_authority.CURRENT_SOURCE_DIRECTORY)
    for name, encoded in payload['files'].items():
        raw, mode = _v11_q.regular(directory / name)
        need(raw == base64.b64decode(encoded, validate=True) and mode == 0o400,
             'Actual staged R14 presentation bytes differ: ' + name)

def _r14_save_result(path, value):
    raw = _r14_authority.encoded(value)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)

_r14_documentary_report = report_readback
def report_readback(state):
    post = payload.get('r14OperationPhase') in ('dispatch-observe', 'held-observe')
    observed = _r13_run_guard(post, not post, not post, None if post else payload['expectedSequence'])
    result = _r14_authority.report_readback(state, observed, payload['r14Authority'], _r13_files, _r13_modules)
    if not post:
        result['qualifiedHistoricalAndCurrentFileReadback'] = _r14_documentary_report(state)
    return result

'''

PRESENTATION_INSPECT = r'''
before = v11_preflight()
need(payload['phase'] == 'presentation' and payload['tool'] == 'maestro_present_approval',
     'Only the already reviewed presentation is permitted')
marker = pathlib.Path(_r14_authority.NAMESPACE) / 'presentation-attempt.json'
need(not marker.exists() and not marker.is_symlink(), 'Presentation already attempted; observe without retry')
with database() as db:
    events = events_after(db, sid, payload['afterSequence'])
    need(not any(e['type'] == 'maestro.approval.presented.1' for e in events), 'Presentation already exists')
    reviews = [e for e in events if e['type'].startswith('maestro.review.received.')
               and e['data'].get('validationRecordID') == payload['input']['validationRecordID']]
    need(reviews == [payload['records']['native-review.json']], 'Actual unique Standard receipt differs')
    review = reviews[0]['data']
    need(review['verdict'] == 'APPROVE' and review['stage'] == 'plan'
         and review['reviewMethodVersion'] == 'review-v2/plan/standard', 'Actual Standard APPROVE required')
evidence = report_readback(payload['state'])
before = v11_preflight()
print(json.dumps({'schema':'sol-v11-presentation-inspection-r13','state':'inspected','mode':'inspect',
    'executionHost':HOST,'sessionID':sid,'preparationSHA256':payload['preparationSHA256'],
    'requestSHA256':payload['requestSHA256'],'beforeSequence':payload['expectedSequence'],
    'operatorSourceSHA256':payload['operatorSourceSHA256'],'nativeInputSubmitted':False,'postAttempted':False,
    'before':before,'qualificationReport':evidence}, ensure_ascii=False))
'''

def host_payload(state, host):
    return {'hostRoot': str(ROOT), 'caseDirectory': CASE,
        'sessionID': state['sessionID'], 'projectID': state['projectID'], 'runtimeRevision': state['runtimeRevision'],
        'workCardID': state['workCardID'], **{k: host[k] for k in ('runID', 'jobID', 'attempt')},
        'executionHost': host, 'afterSequence': state['catalogAfterSeq'],
        'reportName': 'sol-qualification-write-edit-46543377598.md',
        'reportSHA256': '292e036afefcb155ec705939417ecfe5008dd47edd1fadb854285b89fc58af34'}

def check_inspection(packet, prepared_sha, request_sha, host, provenance, kind):
    raw, value = prep.unpack(packet, 'inspection')
    need(value.get('state') == 'inspected' and value.get('nativeInputSubmitted') is False
         and value.get('executionHost') == host and value.get('requestSHA256') == request_sha,
         'Matching actual read-only inspection is required')
    key = 'preparedSHA256' if kind == 'owner' else 'preparationSHA256'
    need(value.get(key) == prepared_sha, 'Inspection belongs to another exact preparation')
    prep.check_provenance(value['r13Provenance'], provenance, True)
    return sha(raw)

def checked_fallback(value, context, modules, files, manifest_sha, operator_sha):
    need(value.get('schema') == 'sol-v11-first-task-preparation', 'First fallback preparation required')
    owner_raw = prep.unb64(value['ownerPreparationB64'])
    observation_raw = prep.unb64(value['observationB64'])
    rebuilt = prep.prepare_fallback(owner_raw, observation_raw, value['expectedSequence'],
                                    context, modules, files, manifest_sha, operator_sha)
    need(rebuilt == value, 'Fallback preparation differs from the observed unused grant')
    return json.loads(owner_raw), owner_raw

def build(packet, context, modules, files, manifest_sha, operator_sha):
    """Validate and compose code/data; no process, filesystem or native API action."""
    need(packet.get('schema') == 'sol-native-handoff-operation-r14' and packet.get('phase') in prep.PHASES,
         'Exact r13 operation packet required')
    phase = packet['phase']
    prepared_raw, prepared = prep.unpack(packet, 'preparation')
    host = context['mapping']['executionHost']
    bundle = (json.loads(prep.unb64(prepared['ownerPreparationB64']))['r14Authority']
              if phase.startswith('fallback-') else prepared['r14Authority'])
    provenance = prep.provenance(context, modules, files, manifest_sha, operator_sha, bundle)
    if phase.startswith('presentation-'):
        prep.validate_presentation(prepared, context, modules, files, manifest_sha, operator_sha)
        state = prepared['state']
        payload = dict(prepared, phase='presentation', preparationSHA256=sha(prepared_raw))
        if phase == 'presentation-inspect':
            code = PRESENTATION_INSPECT
        elif phase == 'presentation-apply':
            payload['inspectionSHA256'] = check_inspection(packet, sha(prepared_raw),
                prepared['requestSHA256'], host, provenance, 'presentation')
            code = source.adapted_presentation_remote(files)
        else:
            need(type(packet.get('expectedSequence')) is int, 'Actual presentation terminal head required')
            payload['expectedSequence'] = packet['expectedSequence']
            code = "\nv11_preflight()\n" + source.literal(files['qualified/verify-native-handoff-v11.py'].decode(), 'REMOTE')
        include_c6 = True
    else:
        if phase.startswith('fallback-'):
            owner, owner_raw = checked_fallback(prepared, context, modules, files, manifest_sha, operator_sha)
        else:
            owner = prep.validate_owner(prepared, context, modules, files, manifest_sha, operator_sha)
            owner_raw = prepared_raw
        state = owner['state']
        payload = dict(owner, executionState=state, ownerExpectedSequence=owner['expectedSequence'],
            ownerPreparationSHA256=sha(owner_raw), operatorSourceSHA256=operator_sha,
            expectedSequence=owner['expectedSequence'], r13Provenance=provenance)
        if phase.startswith('owner-'):
            mode = phase.split('-')[1]
            payload.update(mode=mode, preparedSHA256=sha(owner_raw), scriptSHA256=operator_sha)
            if mode == 'apply':
                payload['inspectionSHA256'] = check_inspection(packet, sha(owner_raw),
                    owner['requestSHA256'], host, provenance, 'owner')
            code = source.qualified_handoff_function(files) + '\n' + source.adapted_owner_remote(
                files['qualified/owner_reply_v11.py'].decode())
            include_c6 = True
        elif phase == 'held-observe':
            need(type(packet.get('expectedSequence')) is int, 'Actual current held boundary required')
            dispatch_raw, dispatch = prep.unpack(packet, 'firstDispatch')
            prep.check_provenance(dispatch['r13Provenance'], provenance, True)
            enriched = dict(state, validationRecordID=owner['validationRecordID'])
            source.checked_dispatch(modules, files, dispatch_raw, sha(dispatch_raw), enriched, host)
            need(dispatch['preparationSHA256'] == sha(owner_raw) and dispatch['operatorSourceSHA256'] == operator_sha,
                 'Held observation belongs to another owner preparation or operator source')
            payload.update(state=enriched, executionState=enriched, expectedSequence=packet['expectedSequence'],
                           firstDispatch=dispatch, firstDispatchSHA256=sha(dispatch_raw))
            held = modules['held_candidate_v11']
            code = source.held_remote_constants(modules) + source.adapted_held_remote(files['qualified/held_candidate_v11.py'].decode())
            code += """
v11_postflight()
held_candidate_observation = _hc_acquire(payload['state'], None, True)
v11_held_dispatch_readback(held_candidate_observation)
v11_postflight()
print(json.dumps(held_candidate_observation, ensure_ascii=False))
"""
            include_c6 = False
        else:
            support = modules['execution_support_v11']
            names = ('SID','PROJECT','INTENT_SHA','INTENT_HASH','INTENT_BYTES','OWNER_SHA','TOKEN','LABEL',
                     'PARAMETERS','WRITE_PATHS','CASE_DIR','OLD_GRANT')
            constants = '\n'.join(name + ' = ' + repr(getattr(support, name)) for name in names)
            constants += '\nARM_INPUT = ' + repr(support.arm_input()) + '\n'
            code = constants + source.dispatch_definitions(files)
            if phase == 'dispatch-observe':
                code += """
observed = dispatch_observe()
if observed.get('schema') == 'sol-v11-first-dispatch-observation':
    with database() as db:
        observed['r13NativeLinkReadback'] = _r13_guard.verify_dispatch_links(db, observed, _r13_modules)
print(json.dumps(observed, ensure_ascii=False))
"""
                include_c6 = False
            else:
                payload.update({name: prepared[name] for name in
                    ('expectedSequence','task','dispatchRequest','requestB64','requestSHA256')})
                payload.update(preparationSHA256=sha(prepared_raw), mode=phase.split('-')[1])
                if payload['mode'] == 'apply':
                    payload['inspectionSHA256'] = check_inspection(packet, sha(prepared_raw),
                        prepared['requestSHA256'], host, provenance, 'fallback')
                code += '\nprint(json.dumps(dispatch_once(), ensure_ascii=False))\n'
                include_c6 = True
    authority.checked_current_state(state)
    payload.update(host_payload(state, host))
    payload.update(r14Authority=bundle, r14OperationPhase=phase)
    payload['operatorSourceSHA256'] = operator_sha
    payload['r13Provenance'] = provenance
    program = source.evidence_program(modules, host, state, include_c6, authority_bundle=bundle, files=files) + '\n' + PRELUDE + '\n' + code
    return program, payload, provenance

def index_epoch_readback(context, modules, phase, *, after=False):
    need(phase in prep.PHASES and type(after) is bool, 'Explicit handoff index boundary required')
    epoch = modules['index_stat_epoch_r13']
    historical = phase in ('dispatch-observe', 'held-observe') or (
        after and phase in ('owner-apply', 'fallback-apply'))
    if historical:
        return epoch.receipt_readback(context, source.NATIVE_OBSERVATION_ADAPTER_MANIFEST)
    return epoch.verify_epoch(context, source.NATIVE_OBSERVATION_ADAPTER_MANIFEST)

def execute(packet, context, cold, modules, files, manifest_sha, operator_sha):
    need(sys.platform.startswith('linux'), 'Operational phases require the actual Actions Linux host')
    view = modules['historical_readonly_view_r13']
    view.verify_view(context, source.NATIVE_RECOVERY_ADAPTER_MANIFEST)
    index_epoch_readback(context, modules, packet['phase'])
    program, payload, provenance = build(packet, context, modules, files, manifest_sha, operator_sha)
    bound = authority.reconstruct(payload['r14Authority'], files, modules)
    allow_create = packet['phase'] in ('presentation-inspect', 'owner-inspect')
    if allow_create:
        guards.guard(context, cold, modules, files, payload, post_task=False, require_idle=True,
                     require_terminal=True, expected_head=payload['expectedSequence'], verify_staged=False)
    staged = stage_current_sources(bound, payload, modules, allow_create=allow_create)
    environment = {'__name__': 'sol_r14_handoff_operation', '_r13_context': context, '_r13_cold': cold,
                   '_r13_modules': modules, '_r13_files': files, '_r13_guard': guards}
    # Both qualified json.load(sys.stdin) and binary sys.stdin.buffer consumers work.
    framed = io.TextIOWrapper(io.BytesIO(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()),
                              encoding='utf-8')
    old_stdin = sys.stdin
    captured = io.StringIO()
    try:
        sys.stdin = framed
        with contextlib.redirect_stdout(captured):
            exec(compile(program, '<sol-v11-handoff-r13-operation>', 'exec'), environment)
    finally:
        sys.stdin = old_stdin
        framed.close()
    value = json.loads(captured.getvalue())
    need(isinstance(value, dict), 'Qualified operation did not return a JSON object')
    readonly_view = view.verify_view(context, source.NATIVE_RECOVERY_ADAPTER_MANIFEST)
    index_epoch = index_epoch_readback(context, modules, packet['phase'], after=True)
    proof = dict(provenance, operationSourceSHA256=sha(program.encode()))
    value.update(r13Provenance=proof, operatorSourceSHA256=operator_sha, executionHost=context['mapping']['executionHost'],
                 r13HistoricalReadonlyView=readonly_view, r13IndexEpoch=index_epoch,
                 r14AuthoritySHA256=authority.sha(bound['authorityRaw']),
                 r14AuthorityBundleSHA256=authority.sha(authority.encoded(payload['r14Authority'])), r14SourceFiles=staged)
    if isinstance(value.get('report'), dict):
        value['report'].update(r13Provenance=proof, operatorSourceSHA256=operator_sha,
                               r13HistoricalReadonlyView=readonly_view, r13IndexEpoch=index_epoch,
                               r14AuthoritySHA256=authority.sha(bound['authorityRaw']),
                               r14AuthorityBundleSHA256=authority.sha(authority.encoded(payload['r14Authority'])))
    if packet['phase'] == 'held-observe':
        source.checked_held(modules, files, json.dumps(value).encode(), payload['state'], context['mapping']['executionHost'])
    return value

def stage_current_sources(bound, payload, modules, *, allow_create):
    """Only new handoff namespace; exclusive readonly copies, never change an old input."""
    need(type(allow_create) is bool, 'Explicit staging policy required')
    namespace = Path(authority.NAMESPACE); directory = Path(authority.CURRENT_SOURCE_DIRECTORY)
    for path in (namespace, directory):
        if not path.exists() and not path.is_symlink():
            need(allow_create and path.parent.is_dir() and path.parent.resolve(strict=True) == path.parent,
                 'Fresh canonical staging parent required')
            path.mkdir(mode=0o700)
            fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        info = path.lstat()
        need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid()
             and stat.S_IMODE(info.st_mode) == 0o700 and path.resolve(strict=True) == path,
             'Canonical private R14 handoff directory required')
    values = dict(bound['currentRaws'])
    values['r14-authority-bundle.json'] = authority.encoded(payload['r14Authority'])
    for field in ('files', 'sourceFilesB64'):
        for name, value in payload.get(field, {}).items():
            raw = prep.unb64(value)
            need('/' not in name and name not in ('', '.', '..'), 'Flat current source member required')
            need(name not in values or values[name] == raw, 'Conflicting current source bytes')
            values[name] = raw
    records = []
    q = modules['continuation_r11']
    for name, expected in values.items():
        path = directory / name
        if not path.exists() and not path.is_symlink():
            need(allow_create, 'Required current source was not staged')
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
            with os.fdopen(fd, 'wb') as stream:
                stream.write(expected); stream.flush(); os.fsync(stream.fileno())
        raw, mode = q.regular(path, 128 * 1024 * 1024)
        need(raw == expected and mode == 0o400, 'Current readonly staging member differs')
        records.append({'path': str(path), 'bytes': len(raw), 'sha256': sha(raw), 'mode': mode})
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return {'schema': 'sol-native-handoff-source-staging-r14', 'directory': str(directory),
            'files': records, 'historicalInputsRewritten': False, 'nativeInputSubmitted': False}
