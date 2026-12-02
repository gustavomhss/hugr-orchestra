#!/usr/bin/env python3
"""Root-operated r11 transport for actual Standard code review and held Task settlement.

Imports do not read native state or submit input. Preparations preserve the old
qualified native inputs; the current host is a separate verified transport.
"""
import argparse
import ast
import base64
import copy
import contextlib
import hashlib
import importlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import stat
import sys
from types import FunctionType, SimpleNamespace

HERE = Path(__file__).resolve().parent
ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
SHARED_SHA = '20b12ba2b63231e1d1f6343bd18d1f0066101559581553fb3b32615fc1d6fd64'
BRIDGE_SHA = '36dd4812a15a060187f61b9ac11aea73fab2d5672c27f18a64a69223b055b765'
CODE_DIRECTORY = str(ROOT / 'operator/native-code-review-r11')
TASK_DIRECTORY = str(ROOT / 'operator/native-task-continuation-r11')
CODE_MARKER = 'recovery-r11-code-review-admission.json'
TASK_MARKER = 'recovery-r11-task-continuation-admission.json'
BUNDLE_SCHEMA = 'sol-review-task-preparation-r11'
PINS = {
    'candidate_c_v10.py': 'd2e428206d1e4665e2598dd67b6ba55f10d43528ccfc44793aef34bc9bdfe6cd',
    'code_review_v10.py': '4246449ed972c449c708065199bd1ee9883b7e64040586728623bd89796071fb',
    'task_continuation_v10.py': '20e986e72c6aa2f6b03b4b7a86ee3fcd69c2ee6e2a56234d3cd1cd3ba6e7e682',
    'task_continuation_remote_v10.py': '3abe5288be4f5d514af8bc2de4816b6753a27745262b9868406409aa24950f3a',
    'admit-code-review-v10.py': 'b56bf2dea543fb8acca4807201186a89fb252e95658efb4b1ed4bb663718aadf',
    'observe-code-review-v10.py': '6f4770b98352c026d46d1f6a93f18108d36d72c4c129ed5e7bca8650081b5973',
}


def need(ok, reason):
    if not ok:
        raise ValueError('R11 review/Task: ' + reason)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def parsed(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            need(key not in result, 'duplicate JSON key')
            result[key] = value
        return result
    def constant(_):
        raise ValueError('Nonfinite JSON')
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=constant)


def regular(path, limit=32 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'canonical physical file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and 0 <= before.st_size <= limit, 'bounded owner regular file required')
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    identity = lambda value: (value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns)
    need(identity(before) == identity(after) == identity(path.lstat()) and len(raw) == before.st_size,
         'file changed while read')
    return raw


def explicit_file(path, digest):
    need(isinstance(digest, str) and re.fullmatch('[a-f0-9]{64}', digest), 'explicit SHA256 required')
    raw = regular(path)
    need(sha(raw) == digest, 'explicit file hash differs')
    return raw


def validate_package(expected_sha):
    raw = explicit_file(HERE / 'source-manifest.json', expected_sha)
    manifest = parsed(raw)
    need(manifest.get('schema') == 'sol-review-task-source-r11' and manifest.get('sourceOnly') is True,
         'wrong operator source package')
    rows = manifest.get('files', [])
    need(isinstance(rows, list) and len({item['path'] for item in rows}) == len(rows), 'source roster duplicated')
    names = {item['path'] for item in rows}
    need({'review_task_r11.py', 'test_review_task_r11.py', 'OPERATIONS.md'} <= names
         and {'qualified-source/' + name for name in PINS} <= names, 'source roster incomplete')
    for item in rows:
        relative = Path(item['path'])
        need(not relative.is_absolute() and '..' not in relative.parts and relative.as_posix() == item['path'],
             'unsafe source path')
        value = regular(HERE / relative)
        need(len(value) == item['bytes'] and sha(value) == item['sha256'], 'source bytes changed: ' + item['path'])
        if item['path'].startswith('qualified-source/'):
            need(PINS.get(relative.name) == item['sha256'], 'qualified native helper was repinned')
    need(manifest.get('sharedPackageSHA256') == SHARED_SHA, 'shared source dependency changed')
    return manifest


def cloned(function, **bindings):
    """Retain qualified function bytecode; bind only its explicit transport inputs."""
    return FunctionType(function.__code__, {**function.__globals__, **bindings}, function.__name__,
                        function.__defaults__, function.__closure__)


def source_constant(name, symbol):
    raw = regular(HERE / 'qualified-source' / name)
    need(sha(raw) == PINS[name], 'qualified source changed')
    tree = ast.parse(raw)
    values = [node.value for node in tree.body if isinstance(node, ast.Assign)
              and any(isinstance(target, ast.Name) and target.id == symbol for target in node.targets)]
    need(len(values) == 1, 'qualified source constant is ambiguous')
    value = ast.literal_eval(values[0])
    need(isinstance(value, str), 'qualified source constant is not text')
    return value


def replace_once(source, before, after, label):
    need(source.count(before) == 1, 'qualified source anchor differs: ' + label)
    return source.replace(before, after, 1)


def load_context(args):
    validate_package(args.package_manifest_sha256)
    shared = Path(args.shared_source)
    need(args.shared_manifest_sha256 == SHARED_SHA, 'explicit shared manifest pin differs')
    explicit_file(shared / 'source-manifest.json', SHARED_SHA)
    explicit_file(shared / 'r11_later_transport.py', BRIDGE_SHA)
    spec = importlib.util.spec_from_file_location('_r11_review_task_bridge', shared / 'r11_later_transport.py')
    bridge = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bridge)
    bridge.validate_package(shared, SHARED_SHA)
    ctx = bridge.load_context(args.first_bundle, args.first_bundle_sha256, args.native_state, args.active_review)
    need(args.mapping_sha256 == ctx.mapping_descriptor['sha256']
         and explicit_file(args.mapping, args.mapping_sha256) == ctx.mapping_raw, 'explicit actual mapping differs')
    host = {'runID': args.run, 'jobID': args.job, 'attempt': args.attempt,
            'workflowSource': args.workflow_source, 'branch': args.branch}
    need(host == ctx.execution_host, 'explicit current host differs from verified map')
    source = HERE / 'qualified-source'
    sys.path.insert(0, str(source))
    try:
        code = importlib.import_module('code_review_v10')
        task = importlib.import_module('task_continuation_v10')
    finally:
        sys.path.pop(0)
    for name in ('candidate_c_v10', 'code_review_v10', 'task_continuation_v10', 'task_continuation_remote_v10'):
        need(Path(sys.modules[name].__file__).resolve(strict=True) == source / (name + '.py'),
             'an unrelated module shadowed qualified code')
    native = Path(args.native_state).parent
    files = {name: regular(native / name) for name in code.SOURCE_NAMES if name != 'active-review.json'}
    files['active-review.json'] = ctx.pointer_raw
    need(files['preparation-state.json'] == ctx.historical_state_raw and files['work-card.txt'] == ctx.card_raw,
         'historical native preparation changed')
    need(sha(files['execution-intent.txt']) == ctx.first.INTENT_SHA
         and sha(files['frozen-test.ts']) == ctx.state['frozenTestSHA256'], 'frozen intent/test changed')
    return SimpleNamespace(bridge=bridge, ctx=ctx, code=code, task=task, native_files=files,
                           package_sha=args.package_manifest_sha256)


def packed(files):
    return {name: {'bytes': len(raw), 'sha256': sha(raw), 'base64': base64.b64encode(raw).decode()}
            for name, raw in files.items()}


def unpacked(rows):
    need(isinstance(rows, dict), 'prepared file roster missing')
    files = {}
    for name, item in rows.items():
        need('/' not in name and name not in ('.', '..'), 'unsafe prepared file name')
        raw = base64.b64decode(item['base64'], validate=True)
        need(len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'prepared file hash differs: ' + name)
        files[name] = raw
    return files


def expected_capture(publication):
    return {'digest': publication['payloadDigest'], 'receipt': publication['capture']['receipt'],
            'envelopePath': publication['envelopePath'], 'envelopeSHA256': publication['envelopeSHA256']}


def publication_checked(context, raw, held, held_raw):
    return cloned(context.code.checked_publication, HOST=context.ctx.host)(raw, held, held_raw, context.ctx.state)


def code_checked(context, raw, held, publication):
    observation = parsed(raw)
    need(observation.get('r11Transport') == context.bridge.provenance(context.ctx),
         'actual code observation transport provenance differs')
    current = context.ctx.host
    def same_host(value, _historical):
        return all(str(value.get(key)) == str(expected) for key, expected in current.items())
    return cloned(context.task.checked_code, same_host=same_host)(raw, context.ctx.state, held, publication)


def bound_continuation_input(context, held):
    original, value = context.task.continuation_input(held)
    need(original == context.ctx.bundle['task'], 'original native call differs from the exact authorized first Task')
    return original, value


def make_bundle(context, phase, preparation, files):
    return {'schema': BUNDLE_SCHEMA, 'phase': phase,
            'r11Transport': context.bridge.provenance(context.ctx), 'sourcePackageSHA256': context.package_sha,
            'preparation': preparation, 'files': packed(files), 'nativeInputSubmitted': False}


def prepare_code(context, held_raw, publication_raw):
    code, ctx = context.code, context.ctx
    held = context.bridge.checked_held(held_raw, ctx)
    plan = code.checked_plan(held, ctx.state)
    publication = publication_checked(context, publication_raw, held, held_raw)
    value = code.native_input(ctx.state, ctx.card_raw)
    prompt = code.native_prompt(value)
    files = {**context.native_files, 'held-candidate-observation.json': held_raw,
             'candidate-c-publication-readback.json': publication_raw,
             'code-review-input.json': encoded(value), 'code-review-prompt-inline.txt': prompt,
             'code-review-request-inline.json': encoded({'prompt': {'text': prompt.decode()}, 'delivery': 'queue', 'resume': True})}
    need(set(files) == set(code.PREPARED_NAMES), 'code preparation roster differs')
    preparation = {'schema': 'sol-code-review-preparation-r11', 'host': ctx.host,
        'nativeArtifactDirectory': CODE_DIRECTORY, 'nativeReviewMethod': code.CODE_METHOD,
        'validationRecordID': ctx.state['validationRecordID'], 'workCardHash': ctx.state['workCardHash'],
        'planReviewEventID': plan['id'], 'holdEventID': held['hold']['id'],
        'holdChallenge': held['hold']['data']['challenge'], 'resultTree': held['artifact']['resultTree'],
        'payloadDigest': publication['payloadDigest'], 'envelopePath': publication['envelopePath'],
        'envelopeSHA256': publication['envelopeSHA256'],
        'r11Transport': context.bridge.provenance(ctx), 'preparationOnly': True,
        'files': {name: {'bytes': len(raw), 'sha256': sha(raw)} for name, raw in files.items()}}
    files['code-review-preparation.json'] = encoded(preparation)
    return make_bundle(context, 'code', preparation, files)


def prepare_task(context, code_bundle, observation_raw):
    files = unpacked(code_bundle['files'])
    held = context.bridge.checked_held(files['held-candidate-observation.json'], context.ctx)
    publication = publication_checked(context, files['candidate-c-publication-readback.json'], held,
                                      files['held-candidate-observation.json'])
    observation, receipt = code_checked(context, observation_raw, held, publication)
    original, value = bound_continuation_input(context, held)
    prompt = context.task.native_prompt(value, held, receipt)
    files.update({'code-review-observation.json': observation_raw, 'approved-code-review.json': encoded(receipt),
                  'original-task-input.json': encoded(original), 'task-continuation-input.json': encoded(value),
                  'task-continuation-prompt.txt': prompt,
                  'task-continuation-request.json': encoded({'prompt': {'text': prompt.decode()}, 'delivery': 'queue', 'resume': True})})
    need(set(files) == set(context.task.COPY_NAMES + context.task.EXTRA_NAMES), 'Task preparation roster differs')
    preparation = {'schema': 'sol-task-continuation-preparation-r11', 'host': context.ctx.host,
        'nativeArtifactDirectory': TASK_DIRECTORY, 'codeObservationParentHead': observation['parentHead'],
        **context.task.identities(context.ctx.state, held, publication, receipt),
        'inputRule': 'Only task_id selects the observed logical Task; all other original values are unchanged',
        'authorizedIntentHash': held['authorization']['data']['taskIntentHash'], 'retryBudget': 0,
        'r11Transport': context.bridge.provenance(context.ctx), 'preparationOnly': True,
        'files': {name: {'bytes': len(raw), 'sha256': sha(raw)} for name, raw in files.items()}}
    files['task-continuation-preparation.json'] = encoded(preparation)
    return make_bundle(context, 'task', preparation, files)


def load_prepared(context, path, digest, phase):
    bundle = parsed(explicit_file(path, digest))
    need(bundle.get('schema') == BUNDLE_SCHEMA and bundle.get('phase') == phase,
         'wrong current preparation phase')
    need(bundle.get('r11Transport') == context.bridge.provenance(context.ctx)
         and bundle.get('sourcePackageSHA256') == context.package_sha, 'preparation transport/package differs')
    files = unpacked(bundle['files'])
    code = prepare_code(context, files['held-candidate-observation.json'], files['candidate-c-publication-readback.json'])
    expected = code if phase == 'code' else prepare_task(context, code, files['code-review-observation.json'])
    need(bundle == expected, 'prepared native request, original inputs or actual evidence changed')
    return bundle, files


def c_preflight(context, held, publication, *, no_code):
    source = context.bridge.remote_prefix(context.ctx, held, require_no_code_review=no_code)
    source += '\n' + context.code.REMOTE_CAPTURE + '\n'
    source += 'current_c_capture = capture_current(' + repr(context.code.PUBLIC_CONFIG) + ", held_candidate_observation['artifact'])\n"
    source += 'need(current_c_capture == ' + repr(expected_capture(publication)) + ", 'Current authenticated C changed')\n"
    return source


def code_admission_sources():
    guards = source_constant('admit-code-review-v10.py', 'REMOTE_GUARDS')
    guards = replace_once(guards, 'recovery-v10-code-review-admission.json', CODE_MARKER, 'code marker')
    admit = source_constant('admit-code-review-v10.py', 'REMOTE_ADMIT')
    admit = replace_once(admit, "root/'operator/native-code-review-v10'", "root/'operator/native-code-review-r11'", 'code artifact directory')
    return guards, admit


def task_remote_source():
    source = source_constant('task_continuation_remote_v10.py', 'REMOTE')
    old_marker = 'recovery-v10-task-continuation-admission.json'
    need(source.count(old_marker) == 2, 'qualified Task marker anchors differ')
    source = source.replace(old_marker, TASK_MARKER)
    return replace_once(source, "operator/'native-task-continuation-v10'", "operator/'native-task-continuation-r11'", 'Task artifact directory')


def after_settlement_prefix(context, held):
    source = context.bridge.remote_prefix(context.ctx, held, require_no_code_review=False)
    # This single acquisition requires an ACTIVE hold. The qualified post-resume
    # observer instead verifies original records, the actual current view, ledger,
    # index, unchanged candidate, exact Task outcome and real terminal controls.
    return replace_once(source, 'held_candidate_observation = held_candidate_readback()\n',
                        '# Post-resume observation uses immutable held records and actual currentStep.\n',
                        'active-hold acquisition after settlement')


def operation(context, phase, bundle, files, expected_head=None):
    ctx = context.ctx
    held = context.bridge.checked_held(files['held-candidate-observation.json'], ctx)
    publication = publication_checked(context, files['candidate-c-publication-readback.json'], held,
                                      files['held-candidate-observation.json'])
    payload = context.bridge.transport_payload(ctx)
    payload.update(held=held, publication=publication, preparation=bundle['preparation'])
    admission = phase.startswith('admit-')
    if admission:
        need(type(expected_head) is int and expected_head > 7447
             and expected_head >= held['observation']['parentHead'],
             'supply the current idle parent head at or after the original hold')
        payload['expectedSequence'] = expected_head
        payload['files'] = packed(files)
    if phase.endswith('code'):
        payload['input'] = parsed(files['code-review-input.json'])
        if admission:
            request = files['code-review-request-inline.json']
            payload.update(markerFile=CODE_MARKER, artifactDirectory=CODE_DIRECTORY,
                           requestB64=base64.b64encode(request).decode(), requestSHA256=sha(request), fileRoster=list(files))
            guards, admit = code_admission_sources()
            source = c_preflight(context, held, publication, no_code=True) + '\n' + guards + '\n' + admit
        else:
            payload['leadID'] = context.code.code_lead_query_key(ctx.state, held, publication)
            source = c_preflight(context, held, publication, no_code=False)
            source += '\n' + source_constant('observe-code-review-v10.py', 'REMOTE_OBSERVE')
    else:
        receipt = parsed(files['approved-code-review.json'])
        payload.update(codeReceipt=receipt, input=parsed(files['task-continuation-input.json']),
                       publicConfig=context.code.PUBLIC_CONFIG, markerFile=TASK_MARKER,
                       nativeReader=ctx.held_reader.NATIVE_READER)
        request = files['task-continuation-request.json']
        payload['requestSHA256'] = sha(request)
        if admission:
            need(expected_head >= bundle['preparation']['codeObservationParentHead'], 'parent precedes actual terminal code observation')
            payload['requestB64'] = base64.b64encode(request).decode()
            source = c_preflight(context, held, publication, no_code=False)
        else:
            source = after_settlement_prefix(context, held)
        source += '\n' + task_remote_source() + '\n' + ('continuation_admit()' if admission else 'continuation_observe()') + '\n'
    need(source.count('payload = json.load(sys.stdin)') == 1, 'native transport framing differs')
    return source, payload


def admission_result(observed, request_raw, session, before):
    result = copy.deepcopy(observed)
    response = result.get('response')
    data = response.get('data') if isinstance(response, dict) else None
    request = parsed(request_raw)
    valid = (result.get('state') == 'admitted' and result.get('httpStatus') in (200, 202)
             and isinstance(data, dict) and data.get('sessionID') == session
             and isinstance(data.get('id'), str) and bool(data['id'])
             and data.get('prompt') == request['prompt'] and data.get('delivery') == 'queue'
             and type(data.get('admittedSeq')) is int and data['admittedSeq'] > before)
    result['nativeResponseContractVerified'] = bool(valid)
    result['nativeInputSubmitted'] = True if valid else None
    result['automaticRetryPermitted'] = False
    if not valid:
        result['state'] = 'response-uncertain'
    return result


def run_source(source, payload):
    need(sys.platform == 'linux', 'native operations execute only on the actual Linux host')
    namespace = {}
    previous = sys.stdin
    output = io.StringIO()
    try:
        sys.stdin = io.StringIO(json.dumps(payload, ensure_ascii=False))
        with contextlib.redirect_stdout(output):
            exec(compile(source, '<r11-qualified-review-task-transport>', 'exec'), namespace)
    finally:
        sys.stdin = previous
    raw = output.getvalue().encode()
    need(0 < len(raw) <= 32 * 1024 * 1024, 'native operation returned no bounded observation')
    return parsed(raw)


def output_path(path, *, native):
    path = Path(path)
    need(path.is_absolute() and path.parent.resolve(strict=True) == path.parent,
         'use a canonical existing private output directory')
    need(not path.exists() and not path.is_symlink(), 'output already exists; retain prior attempt and reconcile')
    if native:
        need(ROOT / 'operator' in path.parents, 'native readback must remain in the private operator directory')
    return path


def parser():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('phase', choices=('prepare-code', 'admit-code', 'observe-code', 'prepare-task', 'admit-task', 'observe-task'))
    for name in ('first-bundle', 'first-bundle-sha256', 'native-state', 'active-review', 'mapping', 'mapping-sha256',
                 'shared-source', 'shared-manifest-sha256', 'package-manifest-sha256', 'workflow-source', 'branch', 'out'):
        cli.add_argument('--' + name, required=True)
    for name in ('run', 'job', 'attempt'):
        cli.add_argument('--' + name, required=True, type=int)
    for name in ('held', 'held-sha256', 'publication', 'publication-sha256', 'prepared', 'prepared-sha256',
                 'code-observation', 'code-observation-sha256'):
        cli.add_argument('--' + name)
    cli.add_argument('--expected-head', type=int)
    return cli


def main():
    args = parser().parse_args()
    os.umask(0o077)
    native = not args.phase.startswith('prepare-')
    target = output_path(args.out, native=native)
    if native:
        need(sys.platform == 'linux', 'native operation requires the actual Linux host')
    context = load_context(args)
    if args.phase == 'prepare-code':
        result = prepare_code(context, explicit_file(args.held, args.held_sha256),
                              explicit_file(args.publication, args.publication_sha256))
    else:
        phase = 'code' if args.phase.endswith('code') or args.phase == 'prepare-task' else 'task'
        bundle, files = load_prepared(context, args.prepared, args.prepared_sha256, phase)
        if args.phase == 'prepare-task':
            result = prepare_task(context, bundle, explicit_file(args.code_observation, args.code_observation_sha256))
        else:
            source, payload = operation(context, args.phase, bundle, files, args.expected_head)
            result = run_source(source, payload)
            if args.phase.startswith('admit-'):
                request = files['code-review-request-inline.json' if phase == 'code' else 'task-continuation-request.json']
                result = admission_result(result, request, context.ctx.first.SID, args.expected_head)
            else:
                result['nativeInputSubmitted'] = False
            result['r11Transport'] = context.bridge.provenance(context.ctx)
            result['sourcePackageSHA256'] = context.package_sha
            if args.phase == 'observe-code':
                held = context.bridge.checked_held(files['held-candidate-observation.json'], context.ctx)
                publication = publication_checked(context, files['candidate-c-publication-readback.json'], held,
                                                  files['held-candidate-observation.json'])
                related = [event for event in result['events']
                           if event.get('type', '').startswith('maestro.review.received.')
                           and event.get('data', {}).get('stage') == 'code'
                           and event['data'].get('validationRecordID') == context.ctx.state['validationRecordID']]
                matches = [event for event in related
                           if context.code.matching_code_receipt(event, context.ctx.state, held, publication)]
                result['reviewSummary'] = {'matchingReceiptCount': len(matches),
                    'competingOrMismatchedReceipts': len(related) != len(matches) or len(related) > 1,
                    'receipts': [{'id': event['id'], 'seq': event['seq'], 'verdict': event['data'].get('verdict'),
                                  'method': event['data'].get('reviewMethodVersion'),
                                  'executionTier': event['data'].get('hostRound', {}).get('executionTier'),
                                  'matchesHeldCandidate': event in matches} for event in related]}
            if args.phase == 'observe-task' and result.get('completeObserved') is True:
                result['completionRecord'] = context.task.completion_record(result)
    raw = encoded(result)
    context.ctx.first.write_once(target, raw)
    summary = {'schema': 'sol-review-task-readback-delivery-r11', 'phase': args.phase,
               'path': str(target), 'bytes': len(raw), 'sha256': sha(raw), 'host': context.ctx.execution_host,
               'nativeInputSubmitted': result.get('nativeInputSubmitted'), 'automaticRetryPermitted': False}
    for key in ('state', 'status', 'completeObserved', 'parentHead', 'pendingInputs', 'nativeResponseContractVerified', 'reviewSummary'):
        if key in result:
            summary[key] = result[key]
    print(json.dumps(summary, separators=(',', ':')))
    if args.phase.startswith('admit-'):
        need(result.get('nativeResponseContractVerified') is True,
             'admission response is uncertain; observe and reconcile without repeating the POST')


if __name__ == '__main__':
    try:
        main()
    except (Exception, SystemExit) as error:
        if isinstance(error, SystemExit) and error.code in (0, None):
            raise
        phase = sys.argv[1] if len(sys.argv) > 1 else ''
        print(json.dumps({'state': 'HOLD', 'errorType': type(error).__name__,
                          'reason': 'Preserve the private native readback and permanent attempt marker; reconcile before any further action',
                          'nativeInputSubmitted': None if phase.startswith('admit-') else False,
                          'automaticRetryPermitted': False}), file=sys.stderr)
        raise SystemExit(2)
