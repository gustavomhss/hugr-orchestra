"""Pure preparation and pinned source loading for the authorized V11 execution."""
import ast
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import textwrap

SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
CASE = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
BASE = 'a20cdb9e3cdb60c1dba51cd525b1666c59d27a07'
HOSTED = 'ee6907dbc7a64d4562443c5d571571a395ecf24fe58cb647cde121d2a40f8699'
ROOT = '/home/runner/work/_temp/sol-native-recovery'
CASE_DIR = '/home/runner/work/hugr-orchestra/hugr-orchestra'
HOST = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2,
        'workflowSource': '646d10c2def2a1df74e8d4ca8f839abcd464b8e2', 'branch': 'sol-v10-transport'}
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
INTENT_HASH = 'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26'
INTENT_BYTES = 23842
TOKEN = 'arm-8c5fdaa34bd75d22f966839ebe46f64e'
LABEL = 'SOL native TUI C7 correction v11 541ca9da'
OWNER_SHA = 'fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6'
PLAN_MANIFEST_SHA = 'a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71'
QUALIFIED_OWNER_SHA = '788ada2ccf4f26dc009c1bcaa2439dc7ce9bea1bba4872a0fc4365a0b89a8be5'
WRITE_PATHS = ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']
PARAMETERS = {'SOL_PLAN_HEAD': CASE, 'SOL_PLAN_TREE': 'e31ac27d009ee9112a62ebce499f7f0b12225614',
              'SOL_BASE_SOURCE_BLOB': 'e1efeec56ffc06ecfadfd902911f1a42d6de13fd',
              'SOL_BASE_TEST_BLOB': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
              'SOL_GUARD_BASE': 'd9785b747627c52e97b7647e94872973fb840c80', 'SOL_WORKTREE': CASE_DIR}
OLD_GRANT = 'evt_maestro_authorization_55512d65b98297afb0f21fd33c31345a5bf750f14504a167768eec40a4a57e88'
INPUT_FILES = ('preparation-state.json', 'native-plan.json', 'native-context.json', 'native-validation.json',
               'native-review.json', 'native-presentation.json', 'presentation-input.json',
               'presentation-handoff-readback.json', 'presentation-rendered.txt', 'execution-intent.txt',
               'work-card.txt', 'active-review.json')


def need(value, message):
    if not value:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()


def regular(path):
    import stat
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as source:
        before = os.fstat(source.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
             and before.st_size <= 32 * 1024 * 1024, 'Bound owner regular file required')
        raw = source.read(32 * 1024 * 1024 + 1)
        after = os.fstat(source.fileno())
    need((before.st_ino, before.st_size, before.st_mtime_ns) == (after.st_ino, after.st_size, after.st_mtime_ns)
         and len(raw) == before.st_size, 'File changed during read')
    return raw


def write_once(path, raw):
    path = Path(path)
    need(path.is_absolute() and path.parent.resolve(strict=True) == path.parent, 'Canonical parent required')
    if path.exists() or path.is_symlink():
        need(regular(path) == raw, 'Different immutable receipt already exists')
        return
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as output:
        output.write(raw); output.flush(); os.fsync(output.fileno())
    fd = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def dependencies(helper):
    helper = Path(helper)
    manifest_raw = regular(helper / 'manifest.json')
    need(sha(manifest_raw) == PLAN_MANIFEST_SHA, 'Frozen reviewed V11 plan source manifest differs')
    pins = {}
    for item in json.loads(manifest_raw)['files']:
        name = item['file']
        need('/' not in name and name not in ('.', '..'), 'Unexpected source member')
        raw = regular(helper / name)
        need(len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'Qualified plan source differs: ' + name)
        pins[name] = item['sha256']
    need({'native_v11_common.py', 'v11_plan_support.py', 'verify-native-handoff-v11.py'} <= set(pins),
         'Required plan sources absent')
    return pins


def load_common(helper):
    pins = dependencies(helper)
    sys.path.insert(0, str(helper))
    import native_v11_common as common
    need(Path(common.__file__).resolve() == Path(helper) / 'native_v11_common.py', 'Unexpected imported common source')
    return common, pins


def source_function(raw, name):
    module = ast.parse(raw)
    matches = [n for n in module.body if isinstance(n, ast.FunctionDef) and n.name == name]
    need(len(matches) == 1, 'Expected unique function: ' + name)
    n = matches[0]
    return '\n'.join(raw.decode().splitlines()[n.lineno-1:n.end_lineno]) + '\n'


def remote_literal(raw):
    module = ast.parse(raw)
    values = [n.value.value for n in module.body if isinstance(n, ast.Assign)
              and any(isinstance(x, ast.Name) and x.id == 'REMOTE' for x in n.targets)
              and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str)]
    need(len(values) == 1, 'Expected unique immutable REMOTE literal')
    return values[0]


def handoff_source(helper):
    source = remote_literal(regular(Path(helper) / 'verify-native-handoff-v11.py'))
    final = "print(json.dumps({'report': report, 'presentation': presentation, 'rendered': rendered}, ensure_ascii=False))"
    need(source.count(final) == 1 and source.rstrip().endswith(final), 'Qualified handoff terminal changed')
    source = source.replace(final, "return {'report': report, 'presentation': presentation, 'rendered': rendered}")
    return 'def verified_handoff():\n' + textwrap.indent(source.lstrip('\n'), '    ') + '\n'


def checked_intent(raw):
    need(isinstance(raw, bytes) and len(raw) == INTENT_BYTES and sha(raw) == INTENT_SHA,
         'Exact approved V11 intent bytes required')
    text = raw.decode('utf-8', errors='strict')
    need(sha(('backend\0' + text + '\0').encode()) == INTENT_HASH, 'Native V11 intent hash differs')
    return text


def checked_inputs(raws, state):
    need(set(raws) == set(INPUT_FILES), 'Native input roster differs')
    need(state['sessionID'] == SID and state['projectID'] == PROJECT and state['runtimeRevision'] == RUNTIME
         and state['workCardID'] == 'sol-native-scope-recovery-v11'
         and state['methodVersion'] == 'sol-recovery-20261202-v11', 'Actual V11 state required')
    need({k: state[v] for k, v in (('runID','hostRun'), ('jobID','hostJob'), ('attempt','hostAttempt'))}
         == {k: HOST[k] for k in ('runID', 'jobID', 'attempt')}, 'Wrong current host')
    need(sha(raws['work-card.txt']) == state['workCardHash'], 'Current work card bytes differ')
    intent = checked_intent(raws['execution-intent.txt'])
    need(state['intentSHA256'] == INTENT_SHA, 'State intent differs')
    records = {n: json.loads(raws[n]) for n in ('native-plan.json', 'native-context.json', 'native-validation.json',
                                              'native-review.json', 'native-presentation.json')}
    validation, review, presentation = (records[n]['data'] for n in
                                      ('native-validation.json', 'native-review.json', 'native-presentation.json'))
    validation_id = records['native-validation.json']['id']
    need(re.fullmatch('evt_maestro_validation_[a-f0-9]{64}', validation_id) is not None
         and validation_id != 'evt_maestro_validation_1073f598c7957260d0bfcde861f923b9188ba883e451468bdf7cd5de81f0ffc0'
         and validation['outcome'] == 'VALID', 'Actual new native VALID required')
    for key in ('workCardHash', 'workCardID', 'planRevisionID', 'contextRecordID', 'contextHash'):
        need(validation[key] == state[key], 'VALID binding differs: ' + key)
    need(records['native-plan.json']['id'] == state['planRevisionID']
         and records['native-context.json']['id'] == state['contextRecordID'], 'Actual plan/context differs')
    need(review['sessionID'] == SID and review['validationRecordID'] == validation_id
         and review['verdict'] == 'APPROVE' and review['stage'] == 'plan'
         and review['reviewMethodVersion'] == 'review-v2/plan/standard'
         and review['workCardHash'] == state['workCardHash']
         and review['artifact']['workCardHash'] == state['workCardHash']
         and review['hostedChecksDigest'] == HOSTED and review['artifact']['headSHA'] == CASE
         and review['artifact']['baseSHA'] == BASE, 'Actual Standard plan APPROVE binding differs')
    expected = json.loads(raws['presentation-input.json'])
    need(expected['contextRecordID'] == state['contextRecordID'] and expected['intent']['prompt'] == intent,
         'Presentation input context/intent differs')
    for key, value in expected.items():
        if key != 'contextRecordID':
            need(presentation.get(key) == value, 'Presentation differs: ' + key)
    need(presentation['sessionID'] == SID and presentation['projectID'] == PROJECT
         and presentation['validationRecordID'] == validation_id
         and presentation['planRevisionID'] == state['planRevisionID']
         and presentation['contextHash'] == state['contextHash'], 'Native presentation binding differs')
    need(records['native-review.json']['seq'] < records['native-presentation.json']['seq'], 'Authority ordering differs')
    handoff = json.loads(raws['presentation-handoff-readback.json'])
    need(all(handoff.get(k) is True for k in ('completedToolVisible', 'verbatimFinalSameTurn',
                                             'ownerFirstReplyPending', 'noExecutionAuthority')), 'Verified owner boundary required')
    need(handoff['presentationEventID'] == records['native-presentation.json']['id']
         and handoff['presentationSequence'] == records['native-presentation.json']['seq']
         and handoff['sessionID'] == SID and handoff['runtimeRevision'] == RUNTIME
         and all(handoff[k] == HOST[k] for k in ('runID', 'jobID', 'attempt')),
         'Handoff host/presentation differs')
    need(type(handoff['terminalSequence']) is int and handoff['terminalSequence'] > handoff['presentationSequence']
         and sha(raws['presentation-rendered.txt']) == handoff['renderedSHA256']
         and len(raws['presentation-rendered.txt']) == handoff['renderedBytes'], 'Rendered handoff differs')
    return records, expected, handoff, validation_id


def task_input(intent, authorization_id, plan_id):
    need(re.fullmatch('evt_maestro_authorization_[a-f0-9]{64}', authorization_id) is not None
         and authorization_id != OLD_GRANT, 'Actual fresh native authorization required')
    need(re.fullmatch('evt_maestro_plan_revision_[a-f0-9]{64}', plan_id) is not None,
         'Actual fresh native plan required')
    return {'description': LABEL, 'prompt': checked_intent(intent), 'subagent_type': 'backend',
            'authorizationID': authorization_id, 'workflow': {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1',
            'planRevisionID': plan_id, 'parameters': dict(PARAMETERS)}, 'writePaths': list(WRITE_PATHS)}


def arm_input():
    return {'name': 'relay-arm', 'arguments': {'action': 'arm',
            'contract': {'sessionID': SID, 'label': LABEL, 'retryBudget': 3}}}


def dispatch_request(task):
    need(set(task) == {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'},
         'Task must have exactly the six approved fields')
    need(task == task_input(task['prompt'].encode(), task['authorizationID'], task['workflow']['planRevisionID']),
         'Prepared Task differs from the exact approved input')
    child = 'ses_maestro_dispatch_' + sha(task['authorizationID'].encode())
    prompt = (
        'Continue the already authorized V11 first dispatch in this same Session. The existing fresh authorization is '
        + task['authorizationID'] + '. Reuse this V11 grant only. Do not present a plan, record another approval, '
        'grant authorization again, or change the frozen intent. Preserve every historical V9/V10 arm and child.\n\n'
        '1. Describe relay-arm through maestro_arsenal_describe in the current Session and Maestro agent.\n'
        '2. Execute maestro_arsenal_execute exactly once with this input and no extra contract fields:\n'
        + json.dumps(arm_input(), ensure_ascii=False, indent=2) + '\n\n'
        '3. Require successful native return token exactly ' + TOKEN + '. Any describe, arm, token or native guard '
        'failure means HOLD. Do not retry an arm, substitute a token, change permissions, or call Task after failure.\n'
        '4. After success, call native task exactly once with these six fields. Preserve prompt bytes and writePaths '
        'order; omit model/task_id/governed/armToken/directory/worktree:\n'
        + json.dumps(task, ensure_ascii=False, indent=2) + '\n\n'
        '5. Let native workflow guards and the worker return determine the actual result. Report that return or HOLD. '
        'Do not issue extra dispatches, reviews, test commands, approvals, grants, or qualification claims. Expected child '
        + child + '. Never resume a historical child.\n')
    return {'prompt': {'text': prompt}, 'delivery': 'queue', 'resume': True}
