"""Explicit Linux tail execution; qualification must use only synthetic dependencies."""
import base64
import contextlib
import io
import json
import os
from pathlib import Path
import stat
import sys

import tail_prepare_r13 as prep
import tail_source_r13 as source

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
CUSTODY = ROOT / 'runtime/docs/handoffs/sol-native-review/with-hosted-custody.sh'

REPORT_ADAPTER = r'''
def r13_report_readback(state):
    global readable_evidence_observation, runtime_delta_observation
    observed = v11_postflight()
    # Full historical ROOT bytes/modes and current runtime sources were just
    # verified by the r13 guard. They remain attributed to their original hosts.
    readable_evidence_observation = {
        'schema': 'sol-r13-preserved-readable-source-observation',
        'attribution': 'historical-c88-source-preserved',
        'stageReadbackSHA256': state['readableEvidence'].get('stageReadbackSHA256'),
        'historicalRoster': observed['filesystem'],
        'historicalEvidenceRelabeled': False,
    }
    runtime_delta_observation = {
        'schema': 'sol-r13-preserved-runtime-delta-observation',
        'attribution': 'historical-source468111-plus-separate-actual-runtime-readback',
        'sourceHost': observed['runtimeDeltaSourceHost'],
        'sourceStateSHA256': observed['sourceStateSHA256'],
        'currentExecutionHost': observed['executionHost'],
        'currentRuntime': observed['runtime'],
        'historicalEvidenceRelabeled': False,
    }
    # This qualified function checks the exact original authority, report,
    # seven C6 files, two readable derivatives and native read permissions.
    value = report_readback(state)
    value.update(schema='sol-r13-original-c6-preservation-readback',
        sourceStateSHA256=observed['sourceStateSHA256'], sourceHost=observed['sourceHost'],
        executionHost=observed['executionHost'], c6Reexecuted=False,
        historicalEvidenceRelabeled=False)
    return value
'''

def need(ok, message):
    if not ok:
        raise ValueError(message)

def prelude(handoff):
    text = handoff['runtime'].PRELUDE
    text = handoff['source'].replace_once(text,
        "return _r13_run_guard(True, True, False, payload['expectedSequence'])",
        "return _r13_run_guard(True, payload['tailIdleRequired'], False, payload.get('expectedSequence'))",
        'tail observation/admission phase guard')
    readable = handoff['modules']['readable_evidence_v5b']
    # Definitions only. The former live baseline/source-case prelude is not called.
    text += '\nREADABLE_SPEC = ' + repr(readable.SPEC) + '\n' + readable.REMOTE_READER + '\n'
    text += handoff['modules']['c6_readable_v11'].REMOTE_C6_READABLE + '\n' + REPORT_ADAPTER
    return text

def staged(files):
    return {name: {'base64': value, 'bytes': len(base64.b64decode(value, validate=True)),
                   'sha256': prep.sha(base64.b64decode(value, validate=True))}
            for name, value in files.items()}

def build(packet, context, handoff, modules, files, manifest_sha, operator_sha):
    need(packet.get('schema') == 'sol-v11-tail-r13-operation' and packet.get('phase') in prep.PHASES,
         'Explicit tail operation required')
    phase = packet['phase']
    prepared_raw, prepared = prep.unpack(packet, 'preparation')
    prep.validate(prepared, context, handoff, modules, files, manifest_sha, operator_sha)
    expected_kind = ('candidate' if phase.startswith('c-') else 'code' if phase.startswith('code-') else 'continuation')
    need(prepared['kind'] == expected_kind, 'Phase does not match this exact preparation')
    owner_raw, owner = prep.unpack(prepared['links'], 'ownerPreparation')
    dispatch_raw, dispatch = prep.unpack(prepared['links'], 'firstDispatch')
    held_raw, held = prep.unpack(prepared['links'], 'heldObservation')
    state = prepared['state']; host = context['mapping']['executionHost']
    expected = packet.get('expectedSequence')
    if phase not in ('code-observe', 'continuation-observe'):
        need(type(expected) is int and expected >= dispatch['parentHead'], 'Actual later parent head required')
    else:
        need('expectedSequence' not in packet, 'Ongoing observation cannot require a fixed parent head')
    payload = dict(owner, state=state, executionState=state, firstDispatch=dispatch,
        firstDispatchSHA256=prep.sha(dispatch_raw), ownerPreparationSHA256=prep.sha(owner_raw),
        operatorSourceSHA256=operator_sha, r13Provenance=prepared['r13Provenance'],
        tailIdleRequired=phase not in ('code-observe','continuation-observe'))
    payload.update(handoff['runtime'].host_payload(state, host))
    if expected is not None:
        payload['expectedSequence'] = expected
    else:
        payload.pop('expectedSequence', None)
    payload.update(publicConfig=modules['candidate_c_v11'].PUBLIC_CONFIG, held=held,
                   heldRaw=base64.b64encode(held_raw).decode())
    prefix = (handoff['source'].evidence_program(handoff['modules'], host, state, False)
              + '\n' + prelude(handoff) + '\nv11_postflight()\nr13_report_readback(payload["state"])\n')
    if phase.startswith('c-'):
        payload.update(phase=phase[2:], officialRun=None, officialJob=None, officialAttempt=None)
        if phase == 'c-official-readback':
            official = packet['official']
            need(set(official) == {'runID','jobID','attempt'} and all(type(v) is int and v > 0 for v in official.values()),
                 'Actual official attempt required')
            payload.update(officialRun=official['runID'], officialJob=official['jobID'], officialAttempt=official['attempt'])
        else:
            need('official' not in packet, 'Unexpected official attempt override')
        program = prefix + source.candidate_program(files, modules, handoff, held)
    else:
        raw_files = {name: base64.b64decode(value, validate=True) for name, value in prepared['files'].items()}
        publication = json.loads(raw_files['candidate-c-publication-readback.json'])
        payload.update(publication=publication)
        if phase.startswith('code-'):
            code = modules['code_review_v11']
            payload.update(input=prepared['input'], markerFile=code.MARKER_FILE,
                           artifactDirectory=code.CODE_DIRECTORY)
            if phase == 'code-admit':
                raw = raw_files['code-review-request-inline.json']
                payload.update(requestB64=base64.b64encode(raw).decode(), requestSHA256=prep.sha(raw),
                               files=staged(prepared['files']), fileRoster=list(code.PREPARED_NAMES) + ['code-review-preparation.json'])
                guards = source.code_literal(files, handoff, 'admit-code-review-v11.py', 'REMOTE_GUARDS')
                admit = handoff['source'].literal(files['qualified/admit-code-review-v11.py'].decode(), 'REMOTE_ADMIT')
                admit = handoff['source'].replace_once(admit, 'current = unchanged_idle_boundary()',
                    'v11_postflight()\ncurrent = unchanged_idle_boundary()', 'last code admission state readback')
                program = (prefix + guards + '\n'
                    + source.capture_program(modules, handoff, held, publication, no_code=True) + '\n' + admit)
            else:
                payload['leadID'] = code.code_lead_query_key(state, held, publication)
                program = (prefix + source.capture_program(modules, handoff, held, publication, no_code=False)
                    + '\n' + source.code_literal(files, handoff, 'observe-code-review-v11.py', 'REMOTE_OBSERVE'))
        else:
            continuation = modules['task_continuation_v11']
            payload.update(continuation.remote_payload(state, held, publication, prepared['codeReceipt'],
                                                       prepared['input'], prepared['nativePreparation']))
            raw = raw_files['task-continuation-request.json']
            payload['requestSHA256'] = prep.sha(raw)
            body = source.continuation_literal(modules, handoff)
            if phase == 'continuation-admit':
                need(expected >= prepared['nativePreparation']['codeObservationParentHead'],
                     'Actual continuation boundary predates terminal code observation')
                payload.update(requestB64=base64.b64encode(raw).decode(), files=staged(prepared['files']))
                body = handoff['source'].replace_once(body, 'head = _tc_idle()',
                    'v11_postflight()\n    head = _tc_idle()', 'last continuation admission state readback')
                program = (prefix + source.capture_program(modules, handoff, held, publication, no_code=False)
                    + '\n' + body + '\ncontinuation_admit()\n')
            else:
                # A settled arm is no longer an active H3. Definitions only;
                # the qualified observer owns current ledger/index/settlement.
                program = prefix + source.held_definitions(handoff) + '\n' + body + '\ncontinuation_observe()\n'
    return program, payload, prepared['r13Provenance']

def verify_custody_parent(regular, *, parent=None, proc=Path('/proc')):
    """Verify the existing wrapper is the real parent of the Linux C process."""
    need(sys.platform.startswith('linux'), 'Hosted C requires Linux')
    need(prep.sha(regular(CUSTODY)) == source.CUSTODY_SHA, 'Existing custody wrapper source differs')
    pid = os.getppid() if parent is None else parent
    raw = (proc / str(pid) / 'cmdline').read_bytes()
    argv = [item.decode() for item in raw.split(b'\0') if item]
    need(len(argv) >= 7 and Path(argv[0]).name == 'bash'
         and argv[1:5] == [str(CUSTODY), str(ROOT / 'hosted-review-receipts'), str(CASE), '--'],
         'C must run as child of the exact existing custody wrapper')
    lock = ROOT / 'hosted-review-receipts/.workflow-custody.lock'
    info = lock.lstat()
    need(stat.S_ISDIR(info.st_mode) and not lock.is_symlink() and info.st_uid == os.getuid()
         and stat.S_IMODE(info.st_mode) == 0o700 and lock.resolve(strict=True) == lock,
         'Actual protected custody lock differs')
    return {'helperSHA256': source.CUSTODY_SHA, 'parentPID': pid, 'exclusiveDirectoryObserved': True}

class OperationOutput(io.TextIOBase):
    """Forward only the qualified interactive signer request; retain the final JSON."""
    def __init__(self, stream, interactive):
        super().__init__()
        self.stream = stream
        self.interactive = interactive
        self.buffered = ''
        self.lines = []
        self.signing_requests = 0
    def write(self, value):
        self.buffered += value
        while '\n' in self.buffered:
            line, self.buffered = self.buffered.split('\n', 1)
            if not line.strip():
                continue
            item = json.loads(line)
            if item.get('kind') == 'sol-c-signing-request-v1':
                need(self.interactive and self.signing_requests == 0 and not self.lines,
                     'Unexpected or repeated signing request')
                self.signing_requests += 1
                self.stream.write(line + '\n'); self.stream.flush()
            else:
                self.lines.append(item)
        return len(value)
    def flush(self):
        self.stream.flush()
    def result(self):
        need(not self.buffered.strip() and len(self.lines) == 1, 'Expected one complete qualified result object')
        if self.interactive:
            need(self.signing_requests == 1, 'Publication did not make exactly one signing exchange')
        return self.lines[0]

def completion_links(observation, held):
    """Read-only ToolBase/session linkage beyond the legacy callID selection."""
    need(observation.get('schema') == 'sol-task-continuation-observation-v1', 'Continuation observation schema differs')
    calls = observation.get('taskCalls', [])
    outcomes = observation.get('taskOutcomes', [])
    if observation.get('completeObserved'):
        need(len(calls) == len(outcomes) == 1, 'Completion requires exactly one actual Task call and outcome')
    if outcomes:
        need(len(calls) == len(outcomes) == 1, 'Ambiguous Task outcome cannot establish completion')
        call, outcome = calls[0], outcomes[0]
        expected = {key: call['data'].get(key) for key in ('sessionID','assistantMessageID','callID')}
        need(all(isinstance(v, str) and v for v in expected.values())
             and expected['sessionID'] == observation['sessionID']
             and all(outcome['data'].get(k) == v for k, v in expected.items())
             and call['seq'] < outcome['seq'], 'Task outcome ToolBase/session/chronology differs')
        original = held['taskCall']['data']['input']
        need(call['data'].get('input') == {**original, 'task_id': held['taskID']},
             'Continuation changed a first Task value or selected the execution Session as task_id')
    return {'toolBaseLinksVerified': bool(outcomes), 'nativeVerdictCreated': False}

def execute(packet, context, cold, handoff, modules, files, manifest_sha, operator_sha,
            *, owner_token=None, signing_stream=None, output_stream=None):
    need(sys.platform.startswith('linux'), 'Tail operations are Actions Linux only')
    program, payload, proof = build(packet, context, handoff, modules, files, manifest_sha, operator_sha)
    is_candidate = packet['phase'].startswith('c-')
    interactive = packet['phase'] == 'c-publish'
    custody = None
    if is_candidate:
        custody = verify_custody_parent(handoff['io'].regular)
        need(isinstance(owner_token, str) and owner_token and '\n' not in owner_token and '\r' not in owner_token,
             'Explicit in-memory owner credential required for candidate Actions operations')
        payload['ownerGithubToken'] = owner_token
    else:
        need(owner_token is None, 'Owner credential is not used by native code/continuation operations')
    environment = {'__name__': 'sol_r13_tail_operation', '_r13_context': context, '_r13_cold': cold,
                   '_r13_modules': handoff['modules'], '_r13_files': handoff['files'],
                   '_r13_guard': handoff['guard']}
    framed = io.TextIOWrapper(io.BytesIO(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()), encoding='utf-8')
    old_stdin = sys.stdin
    captured = OperationOutput(output_stream or sys.stdout, interactive)
    if interactive:
        need(signing_stream is not None, 'The existing custody process must retain its explicit signer input stream')
        # Qualified publication reads its response after the bootstrap frame.
        # Replace only COMMON framing; the C publication body stays byte-exact.
        program = handoff['source'].replace_once(program, 'payload = json.load(sys.stdin)',
                                                 'payload = _tail_payload', 'interactive C framing')
        environment['_tail_payload'] = payload
    try:
        sys.stdin = signing_stream if interactive else framed
        with contextlib.redirect_stdout(captured):
            exec(compile(program, '<sol-v11-tail-r13-operation>', 'exec'), environment)
    finally:
        sys.stdin = old_stdin
        framed.close()
        if is_candidate:
            os.environ.pop('GH_TOKEN', None)
            owner_token = None
            payload.pop('ownerGithubToken', None)
    observation = captured.result()
    need(isinstance(observation, dict), 'Qualified tail operation returned a non-object')
    sidecar = dict(proof, operationSourceSHA256=prep.sha(program.encode()), phase=packet['phase'])
    result = {'schema': 'sol-v11-tail-r13-operation-result', 'phase': packet['phase'],
              'observation': observation, 'observationSHA256': prep.sha(prep.encoded(observation)),
              'r13Provenance': sidecar, 'operatorAccepted': True}
    if custody is not None:
        result['custody'] = custody
    if packet['phase'] == 'continuation-observe':
        _, prepared = prep.unpack(packet, 'preparation')
        _, held = prep.unpack(prepared['links'], 'heldObservation')
        try:
            result['nativeToolLinks'] = completion_links(observation, held)
        except ValueError as error:
            result.update(operatorAccepted=False, rejection=str(error))
        if observation.get('completeObserved') and result['operatorAccepted']:
            complete = modules['task_continuation_v11'].completion_record(observation)
            result.update(completionRecord=complete, completionRecordSHA256=prep.sha(prep.encoded(complete)))
            sidecar.update(completionObservationSHA256=result['observationSHA256'],
                           completionRecordSHA256=result['completionRecordSHA256'])
    return result
