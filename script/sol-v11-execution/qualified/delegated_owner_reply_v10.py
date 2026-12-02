#!/usr/bin/env python3
"""Prepare, inspect, or submit one explicitly delegated v9 owner reply.

Prepare is local only. Inspect is read-only on the pinned host. Apply transmits
exactly one normal input after the real current presentation, and creates no
native approval, grant, arm or worker event itself. Never retry an uncertain
apply: reconcile its immutable attempt marker and native input history.
"""
import argparse
import ast
import base64
import copy
import hashlib
import json
import os
import re
from pathlib import Path
import sys
import textwrap

P10 = Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/recovery-20261130/tutubom-recovery-v10-20261202')
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
MAP_SHA = '64823b5af2c3a25adf2e4517e5399c14f48b609bc25ce2eb5fc54d30637d6a45'
CARD_SHA = None
VALIDATION = None
HOST = {'runID': 46811122274, 'jobID': 143221740085, 'attempt': 1}
BASE = 'a20cdb9e3cdb60c1dba51cd525b1666c59d27a07'
CASE = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
HOSTED = 'ee6907dbc7a64d4562443c5d571571a395ecf24fe58cb647cde121d2a40f8699'
OLD_CHILD = 'ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f'
HELPERS = ('native_v10_common.py', 'historical_evidence_v9.py', 'runtime_delta_v10.py', 'c6_readable_v10.py', 'verify-native-handoff-v10.py')
INPUT_FILES = ('preparation-state.json', 'native-plan.json', 'native-context.json', 'native-validation.json', 'native-review.json', 'native-presentation.json', 'presentation-input.json', 'presentation-handoff-readback.json', 'presentation-rendered.txt', 'execution-intent.txt', 'work-card.txt')


def need(condition, message):
    if not condition:
        raise SystemExit(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()


def regular(path):
    import stat
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Use a canonical regular file: ' + path.name)
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as source:
        info = os.fstat(source.fileno())
        need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid(), 'Unexpected local file identity: ' + path.name)
        return source.read()


def write_once(path, raw):
    if path.exists() or path.is_symlink():
        need(regular(path) == raw, 'Refusing to replace a different receipt: ' + path.name)
        return
    with path.open('xb') as output:
        output.write(raw)
        output.flush()
        os.fsync(output.fileno())
    descriptor = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def handoff_source(helper):
    """Embed the existing strict read-only verifier, preserving all its checks."""
    path = helper / 'verify-native-handoff-v10.py'
    module = ast.parse(regular(path), filename=str(path))
    matches = [node.value.value for node in module.body if isinstance(node, ast.Assign)
               and any(isinstance(target, ast.Name) and target.id == 'REMOTE' for target in node.targets)
               and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str)]
    need(len(matches) == 1, 'The existing handoff verifier source is not a single constant')
    source = matches[0]
    final = "print(json.dumps({'report': report, 'presentation': presentation, 'rendered': rendered}, ensure_ascii=False))"
    need(source.count(final) == 1 and source.rstrip().endswith(final), 'Existing handoff verifier terminal output changed')
    source = source.replace(final, "return {'report': report, 'presentation': presentation, 'rendered': rendered}")
    return 'def verified_handoff():\n' + textwrap.indent(source.lstrip('\n'), '    ') + '\n'


REMOTE = '\nimport stat\nmode = payload[\'mode\']\nneed(mode in (\'inspect\', \'apply\'), \'Unknown owner operation\')\nstate = payload[\'state\']\nmapping = payload[\'mapping\']\nexpected = payload[\'expectedSequence\']\noperator = root/\'operator\'\nmarker = operator/\'tutubom-delegated-owner-v10-attempt.json\'\nresult_path = operator/\'tutubom-delegated-owner-v10-result.json\'\nneed(job_checked, \'Actual Actions job marker is missing\')\nneed((root/\'runtime-ready\').is_file() and not (root/\'runtime-ready\').is_symlink(), \'Runtime is not ready\')\nneed(mapping[\'hostRoot\'] == str(root) and mapping[\'caseDirectory\'] == payload[\'caseDirectory\'], \'Mapped host placement differs\')\nneed(mapping[\'runtimeRevision\'] == runtime and mapping[\'executionHost\'] == {k:payload[k] for k in (\'runID\',\'jobID\',\'attempt\')}, \'Mapped runtime/host differs\')\nneed(not marker.exists() and not marker.is_symlink() and not result_path.exists() and not result_path.is_symlink(),\n     \'A delegated reply was already attempted; reconcile without resubmitting\')\n\ndef git(directory, *arguments):\n    return subprocess.check_output([\'git\',\'--no-optional-locks\',\'-C\',str(directory),*arguments], text=True).strip()\n\ndef placements():\n    need(git(root/\'runtime\',\'rev-parse\',\'HEAD\') == runtime and\n         git(root/\'runtime\',\'rev-parse\',\'HEAD^{tree}\') == mapping[\'runtimeTree\'], \'Installed runtime source differs\')\n    case = pathlib.Path(payload[\'caseDirectory\'])\n    need(git(case,\'rev-parse\',\'HEAD\') == mapping[\'caseHead\'] and\n         git(case,\'rev-parse\',\'HEAD^{tree}\') == mapping[\'caseTree\'], \'Pinned case source differs\')\n    need(git(root/\'runtime\',\'status\',\'--porcelain=v1\',\'--untracked-files=all\') == \'\' and\n         git(case,\'status\',\'--porcelain=v1\',\'--untracked-files=all\') == \'\', \'Runtime/case has unexpected visible edits\')\n\ndef canonical(value):\n    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(\',\', \':\')).encode()\n\ndef raw_regular(path):\n    need(path.is_absolute() and path.resolve(strict=True) == path, \'Canonical physical file required\')\n    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)\n    with os.fdopen(descriptor, \'rb\') as stream:\n        info = os.fstat(stream.fileno())\n        need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid(), \'Unexpected operator file identity\')\n        return stream.read()\n\ndef custody():\n    acknowledgment = json.loads(raw_regular(root/\'checkpoint-ack.json\'))\n    baseline = json.loads(raw_regular(root/\'baseline-accepted.json\'))\n    need(acknowledgment.get(\'operatorFilesDurable\') is True, \'No durable checkpoint acknowledgment\')\n    for key in (\'checkpointID\', \'ciphertextSHA256\'):\n        pattern = \'[a-f0-9]{32}\' if key == \'checkpointID\' else \'[a-f0-9]{64}\'\n        need(isinstance(acknowledgment.get(key), str) and re.fullmatch(pattern, acknowledgment[key]), \'Incomplete custody identity\')\n    need(type(acknowledgment.get(\'ciphertextBytes\')) is int and acknowledgment[\'ciphertextBytes\'] > 0, \'Incomplete custody size\')\n    received = acknowledgment.get(\'receivedAt\')\n    need(type(received) in (int, float), \'Missing custody timestamp\')\n    age = datetime.datetime.now(datetime.timezone.utc).timestamp() - received\n    need(0 <= age <= 900, \'Checkpoint acknowledgment is stale or future-dated\')\n    need(isinstance(baseline.get(\'artifactID\'), str) and re.fullmatch(\'[1-9][0-9]*\', baseline[\'artifactID\'])\n         and isinstance(baseline.get(\'artifactDigest\'), str) and re.fullmatch(\'[a-f0-9]{64}\', baseline[\'artifactDigest\']), \'Incomplete baseline identity\')\n    return {\'checkpointID\': acknowledgment[\'checkpointID\'], \'ciphertextSHA256\': acknowledgment[\'ciphertextSHA256\'],\n            \'ciphertextBytes\': acknowledgment[\'ciphertextBytes\'], \'receivedAt\': received, \'ageSeconds\': age,\n            \'operatorFilesDurable\': True, \'baselineArtifactID\': baseline[\'artifactID\'], \'baselineArtifactDigest\': baseline[\'artifactDigest\']}\n\ndef check_history(db):\n    observed = []\n    for item in mapping[\'eventPrefixes\']:\n        need(item[\'encoding\'] == \'canonical-json-array-id-seq-type-raw-data-lf\', \'Unknown history encoding\')\n        checksum, count, last = hashlib.sha256(), 0, None\n        for row in db.execute(\'SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq\', (item[\'sessionID\'], item[\'head\'])):\n            checksum.update(json.dumps(list(row), ensure_ascii=False, separators=(\',\', \':\')).encode() + b\'\\n\'); count += 1; last = row[1]\n        need(last == item[\'head\'] and count == item[\'count\'] and checksum.hexdigest() == item[\'sha256\'], \'Original event history changed\')\n        observed.append({\'sessionID\': item[\'sessionID\'], \'head\': last, \'count\': count, \'sha256\': checksum.hexdigest()})\n    for item in mapping[\'failedChildren\']:\n        need(db.execute(\'SELECT max(seq) FROM event WHERE aggregate_id=?\', (item[\'sessionID\'],)).fetchone() == (item[\'head\'],), \'A preserved failed child advanced\')\n    return observed\n\ndef check_old_arm():\n    observations = []\n    for saved in mapping[\'failedArms\']:\n        arm = root/\'data/orchestra/relay\'/payload[\'projectID\']/\'arms\'/saved[\'token\']\n        need(arm.resolve(strict=True) == arm, \'Preserved arm placement differs\')\n        expected_files = saved[\'files\']\n        actual = sorted(p.relative_to(arm).as_posix() for p in arm.rglob(\'*\') if p.is_file() or p.is_symlink())\n        need(actual == sorted(item[\'file\'] for item in expected_files), \'Preserved arm inventory changed\')\n        for item in expected_files:\n            rel = pathlib.PurePosixPath(item[\'file\'])\n            need(not rel.is_absolute() and \'..\' not in rel.parts and str(rel) == item[\'file\'], \'Invalid arm-relative filename\')\n            target = arm/item[\'file\']\n            data = raw_regular(target)\n            need(len(data) == item[\'bytes\'] and hashlib.sha256(data).hexdigest() == item[\'sha256\'] and\n                 stat.S_IMODE(target.stat().st_mode) == item[\'mode\'], \'Preserved arm bytes/mode changed\')\n        if saved[\'stateFileAbsent\']:\n            need(not (arm/\'state\').exists() and not (arm/\'state\').is_symlink(), \'Absent historical arm state was created\')\n        observations.append({\'token\':saved[\'token\'],\'unchanged\':True,\'files\':len(expected_files),\n                             \'manifestSHA256\':hashlib.sha256(canonical(expected_files)).hexdigest()})\n    return observations\n\ndef boundary():\n    placements()\n    need(active_sessions() == {}, \'Native runtime is active\')\n    verified = verified_handoff()\n    report = verified[\'report\']\n    need(verified[\'presentation\'] == payload[\'records\'][\'native-presentation.json\'], \'Actual presentation differs from preparation\')\n    need(verified[\'rendered\'] == payload[\'rendered\'], \'Actual rendered presentation differs\')\n    stable_keys = (\'sessionID\',\'presentationEventID\',\'presentationID\',\'presentationSequence\',\'toolCallEventID\',\'toolSuccessEventID\',\n                   \'toolAssistantMessageID\',\'finalAssistantMessageID\',\'terminalSequence\',\'renderedSHA256\',\'renderedBytes\',\n                   \'completedToolVisible\',\'verbatimFinalSameTurn\',\'ownerFirstReplyPending\',\'noExecutionAuthority\',\'readOnlyRecoveryCallIDs\')\n    need(all(report.get(key) == payload[\'handoff\'].get(key) for key in stable_keys), \'Actual handoff boundary changed\')\n    need(report[\'terminalSequence\'] == expected, \'Presentation terminal sequence changed\')\n    with database() as db:\n        need(db.execute(\'SELECT max(seq) FROM event WHERE aggregate_id=?\', (sid,)).fetchone() == (expected,), \'Parent head advanced\')\n        need(db.execute(\'SELECT seq FROM event_sequence WHERE aggregate_id=?\', (sid,)).fetchone() == (expected,), \'Parent event projection differs\')\n        need(db.execute(\'SELECT count(*) FROM session_input WHERE promoted_seq IS NULL\').fetchone() == (0,), \'A native input is pending\')\n        need(db.execute(\'SELECT count(*) FROM scheduled_task WHERE enabled=1\').fetchone() == (0,) and\n             db.execute("SELECT count(*) FROM scheduled_task_run WHERE state=\'running\'").fetchone() == (0,), \'Scheduler is active\')\n        for name, event in payload[\'records\'].items():\n            row = db.execute(\'SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?\', (sid,event[\'id\'])).fetchone()\n            need(row is not None and row[:2] == (event[\'seq\'],event[\'type\']) and json.loads(row[2]) == event[\'data\'], \'Actual bound native record differs: \'+name)\n            if name in (\'native-plan.json\',\'native-context.json\',\'native-validation.json\',\'native-presentation.json\'):\n                newest = db.execute(\'SELECT id FROM event WHERE aggregate_id=? AND type=? ORDER BY seq DESC LIMIT 1\', (sid,event[\'type\'])).fetchone()\n                need(newest == (event[\'id\'],), \'A newer native record supersedes \'+name)\n        reviews = [event for event in events_after(db,sid,payload[\'afterSequence\'])\n                   if event[\'type\'].startswith(\'maestro.review.received.\') and event[\'data\'].get(\'validationRecordID\') == payload[\'validationRecordID\']]\n        need(reviews == [payload[\'records\'][\'native-review.json\']], \'Expected exactly the bound native review\')\n        presentation = payload[\'records\'][\'native-presentation.json\']\n        need(presentation[\'data\'][\'validationRecordID\'] == payload[\'validationRecordID\'], \'Presentation validation binding changed\')\n        preserved = check_history(db)\n    return {\'head\':expected,\'handoff\':report,\'eventPrefixes\':preserved,\'oldArm\':check_old_arm()}\n\nraw = base64.b64decode(payload[\'requestB64\'], validate=True)\nneed(hashlib.sha256(raw).hexdigest() == payload[\'requestSHA256\'] and\n     json.loads(raw) == {\'prompt\': {\'text\': \'aprovo\'}, \'delivery\': \'queue\', \'resume\': True}, \'Only the delegated approval word is permitted\')\ndelegation = payload[\'delegation\']\nneed(delegation[\'ownerInstructionExact\'] == \'faz voce pra mim ai\' and delegation[\'authorizedText\'] == \'aprovo\'\n     and delegation[\'userAuthorizedDelegatedSubmission\'] is True and delegation[\'physicalUserTyping\'] is False, \'Delegation provenance differs\')\ncustody()\nbefore = boundary()\nqualification = report_readback(state)\nbefore = boundary()\nmeta = {**host_identity(), \'schema\':\'sol-explicit-delegated-owner-v10-v1\', \'mode\':mode, \'observedAt\':observed_at(),\n        \'sessionID\':sid,\'beforeSequence\':expected,\'state\':\'inspected\',\'delegation\':delegation,\n        \'preparedSHA256\':payload[\'preparedSHA256\'],\'requestSHA256\':payload[\'requestSHA256\'],\'mappingSHA256\':payload[\'mappingSHA256\'],\n        \'presentationID\':payload[\'records\'][\'native-presentation.json\'][\'id\'],\'validationRecordID\':payload[\'validationRecordID\'],\n        \'workCardHash\':state[\'workCardHash\'],\'boundary\':before,\'custody\':custody(),\n        \'nativeApprovalFabricated\':False,\'qualificationEvidenceVerified\':True,\'nativeInputSubmitted\':False}\nif mode == \'inspect\':\n    print(json.dumps(meta, ensure_ascii=False))\nelse:\n    meta.update(state=\'attempted\',attemptedAt=observed_at(),inspectionSHA256=payload[\'inspectionSHA256\'])\n    # Durable immutable intent precedes the sole POST. No failure path removes it.\n    with marker.open(\'x\') as output:\n        output.write(json.dumps(meta, ensure_ascii=False)+\'\\n\'); output.flush(); os.fsync(output.fileno())\n    descriptor = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)\n    try:\n        os.fsync(descriptor)\n    finally:\n        os.close(descriptor)\n    # One last live boundary check after the marker; refusal consumes this attempt.\n    boundary()\n    meta[\'custody\'] = custody()\n    try:\n        password = (root/\'server-password\').read_text().strip()\n        auth = base64.b64encode((\'orchestra:\'+password).encode()).decode()\n        request = urllib.request.Request(\'http://127.0.0.1:1456/api/session/\'+sid+\'/prompt\', data=raw,\n                  headers={\'Authorization\':\'Basic \'+auth,\'Content-Type\':\'application/json\'}, method=\'POST\')\n        meta[\'nativeInputSubmitted\'] = True\n        with urllib.request.urlopen(request, timeout=60) as response:\n            reply = response.read()\n            value = json.loads(reply) if reply else None\n            meta.update(httpStatus=response.status,response=value)\n            admitted = value.get(\'data\') if isinstance(value,dict) else None\n            need(isinstance(admitted,dict) and admitted.get(\'sessionID\') == sid and isinstance(admitted.get(\'id\'),str)\n                 and admitted[\'id\'] and admitted.get(\'prompt\',{}).get(\'text\') == \'aprovo\'\n                 and admitted.get(\'delivery\') == \'queue\' and type(admitted.get(\'admittedSeq\')) is int\n                 and admitted[\'admittedSeq\'] > expected, \'Native admission response requires reconciliation\')\n            meta.update(state=\'admitted\',inputID=admitted[\'id\'],admittedSequence=admitted[\'admittedSeq\'])\n            with database() as db:\n                preserved_after = check_history(db)\n            meta[\'postSubmissionPreservation\'] = {\'eventPrefixes\':preserved_after, \'oldArm\':check_old_arm()}\n    except BaseException as error:\n        meta.update(state=\'response-uncertain\',errorType=type(error).__name__)\n    with result_path.open(\'x\') as output:\n        output.write(json.dumps(meta,ensure_ascii=False)+\'\\n\'); output.flush(); os.fsync(output.fileno())\n    descriptor = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)\n    try:\n        os.fsync(descriptor)\n    finally:\n        os.close(descriptor)\n    print(json.dumps(meta,ensure_ascii=False))\n'


def local_bundle(args, common):
    native, helper = Path(args.native_dir), Path(args.helper_dir)
    need(native == P10/'native-inputs-v10' and helper == P10/'native-helpers-v10', 'Use the pinned v9 input/helper directories')
    state_args = copy.copy(args); state_args.out = native
    state = common.load_state(state_args)
    need(state['runtimeRevision'] == RUNTIME and state['workCardHash'] == CARD_SHA and
         state['workCardID'] == 'sol-native-scope-recovery-v10', 'Wrong current v9 state/card')
    mapping_raw = regular(P10/'owner-preservation-bindings-v10.json'); mapping = json.loads(mapping_raw)
    need(sha(mapping_raw) == MAP_SHA and mapping['transportMapSHA256'] == state['transportMapSHA256'] and sha(regular(P10/'transport-map-v10.json')) == state['transportMapSHA256'], 'Actual transport/derived preservation binding differs')
    need(mapping['executionHost'] == HOST and HOST == {'runID':args.run,'jobID':args.job,'attempt':args.attempt}, 'Wrong Actions host')
    need(mapping['runtimeRevision'] == RUNTIME and mapping['sessionID'] == SID and mapping['projectID'] == PROJECT, 'Wrong mapped Session/runtime')
    need(args.host_root == mapping['hostRoot'] and args.case_directory == mapping['caseDirectory'], 'Host path differs from mapping')
    need(args.after_seq == 6956, 'Use the actual v10 pre-plan boundary')
    raws = {name:regular(native/name) for name in INPUT_FILES}
    records = {name:json.loads(raw) for name,raw in raws.items() if name in ('native-plan.json','native-context.json','native-validation.json','native-review.json','native-presentation.json')}
    validation, review, presentation = (records[name]['data'] for name in ('native-validation.json','native-review.json','native-presentation.json'))
    need(records['native-validation.json']['id'] == VALIDATION and validation['outcome'] == 'VALID', 'Expected the actual current VALID')
    need(validation['workCardHash'] == CARD_SHA and validation['workCardID'] == state['workCardID'], 'VALID card differs')
    for key in ('planRevisionID','contextRecordID','contextHash'):
        need(validation[key] == state[key], 'VALID binding differs: '+key)
    need(records['native-plan.json']['id'] == state['planRevisionID'] and records['native-context.json']['id'] == state['contextRecordID'], 'Plan/context event differs')
    need(review['sessionID'] == SID and review['validationRecordID'] == VALIDATION and review['verdict'] == 'APPROVE'
         and review['stage'] == 'plan' and review['reviewMethodVersion'] == 'review-v2/plan/standard', 'No matching actual native Standard APPROVE')
    need(review['workCardHash'] == CARD_SHA and review['artifact']['workCardHash'] == CARD_SHA
         and review['hostedChecksDigest'] == HOSTED and review['artifact']['headSHA'] == CASE and review['artifact']['baseSHA'] == BASE,
         'Review evidence/artifact binding differs')
    expected_input = json.loads(raws['presentation-input.json'])
    # The presentation event intentionally omits contextRecordID; its call input
    # retains that ID and the native event binds the validated contextHash.
    need(expected_input['contextRecordID'] == state['contextRecordID'], 'Presentation input context differs')
    for key,value in expected_input.items():
        if key == 'contextRecordID':
            continue
        need(presentation.get(key) == value, 'Presentation differs from prepared native input: '+key)
    need(presentation['validationRecordID'] == VALIDATION and presentation['planRevisionID'] == state['planRevisionID']
         and presentation['contextHash'] == state['contextHash'] and presentation['sessionID'] == SID and presentation['projectID'] == PROJECT,
         'Actual presentation binding differs')
    need(records['native-review.json']['seq'] < records['native-presentation.json']['seq'], 'Review does not precede presentation')
    handoff = json.loads(raws['presentation-handoff-readback.json'])
    need(all(handoff.get(key) is True for key in ('completedToolVisible','verbatimFinalSameTurn','ownerFirstReplyPending','noExecutionAuthority')), 'Actual verified first-reply boundary is required')
    need(handoff['presentationEventID'] == records['native-presentation.json']['id'] and handoff['presentationSequence'] == records['native-presentation.json']['seq'], 'Handoff presentation identity differs')
    need(handoff['sessionID'] == SID and handoff['runtimeRevision'] == RUNTIME
         and all(handoff[key] == value for key,value in HOST.items()), 'Handoff host/runtime identity differs')
    need(args.expected_seq == handoff['terminalSequence'] and args.expected_seq > handoff['presentationSequence'], 'Use the actual verified idle terminal sequence')
    rendered = raws['presentation-rendered.txt']
    need(sha(rendered) == handoff['renderedSHA256'] and len(rendered) == handoff['renderedBytes'], 'Rendered presentation bytes differ')
    need(sha(raws['execution-intent.txt']) == state['intentSHA256'] == common.INTENT_SHA and
         expected_input['intent']['prompt'].encode() == raws['execution-intent.txt'], 'Frozen execution intent differs')
    request = b'{"prompt":{"text":"aprovo"},"delivery":"queue","resume":true}'
    delegation = {'schema':'explicit-owner-delegation-v1','ownerInstructionExact':'faz voce pra mim ai','authorizedText':'aprovo',
                  'userAuthorizedDelegatedSubmission':True,'physicalUserTyping':False,
                  'operator':'ChatGPT assistant acting under the retained explicit owner delegation',
                  'context':'Fresh normal reply to the verified v10 presentation in the same recovered campaign.',
                  'nativeProtocolChanged':False,'nativeAuthoritySource':'The unchanged native runtime evaluates this admitted input and must issue its own decisions.'}
    bundle = {'schema':'sol-delegated-owner-v10-prepared-v1','executionHost':HOST,'state':state,'mapping':mapping,
              'mappingSHA256':sha(mapping_raw),'expectedSequence':args.expected_seq,'records':records,
              'input':expected_input,'handoff':handoff,'rendered':rendered.decode(),'validationRecordID':VALIDATION,
              'oldChildID':OLD_CHILD,'delegation':delegation,'requestB64':base64.b64encode(request).decode(),
              'requestSHA256':sha(request),'sourcePins':{name:sha(raw) for name,raw in raws.items()},
              'helperPins':{name:sha(regular(helper/name)) for name in HELPERS},'scriptSHA256':sha(regular(Path(__file__).resolve()))}
    return bundle, request


def main():
    global CARD_SHA, VALIDATION
    os.umask(0o077)
    initial = argparse.ArgumentParser(add_help=False)
    initial.add_argument('--helper-dir',default=str(P10/'native-helpers-v10'))
    found, rest = initial.parse_known_args()
    helper = Path(found.helper_dir)
    need(helper == P10/'native-helpers-v10' and helper.resolve(strict=True) == helper, 'Use the pinned v9 helpers')
    sys.path.insert(0,str(helper))
    import native_v10_common as common
    cli = common.parser(__doc__)
    cli.add_argument('mode',choices=('prepare','inspect','apply'))
    cli.add_argument('--native-dir',default=str(P10/'native-inputs-v10'))
    cli.add_argument('--expected-seq',type=int,required=True)
    cli.add_argument('--work-card-sha256',required=True)
    cli.add_argument('--validation-record-id',required=True)
    cli.add_argument('--inspection-sha256')
    args = common.prepare_args(cli.parse_args(rest)); args.helper_dir = str(helper)
    need(args.out == P10/'owner-reply-v10'/'prepared', 'Use the new dedicated owner reply output directory')
    CARD_SHA, VALIDATION = args.work_card_sha256, args.validation_record_id
    need(re.fullmatch('[a-f0-9]{64}',CARD_SHA) and re.fullmatch('evt_maestro_validation_[a-f0-9]{64}',VALIDATION), 'Supply actual fresh card SHA and native VALID ID')
    need(VALIDATION != 'evt_maestro_validation_843c3f926fc1e3d7f116f2defbfafa12dec6770ad560fd9c0d8ffd8859f45106', 'Old VALID cannot authorize v10')
    bundle, request = local_bundle(args,common)
    prepared_raw = encoded(bundle); prepared_path = args.out/'prepared-reply.json'
    if args.mode == 'prepare':
        write_once(args.out/'owner-delegation.json',encoded(bundle['delegation']))
        write_once(args.out/'request.json',request)
        write_once(prepared_path,prepared_raw)
        print(json.dumps({'state':'prepared','nativeInputSubmitted':False,'preparedSHA256':sha(prepared_raw),
                          'presentationID':bundle['records']['native-presentation.json']['id'],'expectedSequence':args.expected_seq}))
        return
    need(regular(prepared_path) == prepared_raw and regular(args.out/'request.json') == request, 'Prepared files changed; inspect without submitting')
    if args.mode == 'apply':
        inspection_raw = regular(args.out/'inspection-readback.json')
        need(args.inspection_sha256 == sha(inspection_raw), 'Provide the exact reviewed inspection SHA256')
        inspected = json.loads(inspection_raw)
        need(inspected['state'] == 'inspected' and inspected['mode'] == 'inspect' and
             inspected['preparedSHA256'] == sha(prepared_raw) and inspected['beforeSequence'] == args.expected_seq,
             'Inspection does not match this prepared boundary')
        need(not (args.out/'apply-attempt.json').exists() and not (args.out/'apply-attempt.json').is_symlink(),
             'Local apply already attempted; reconcile the remote marker and native history')
        write_once(args.out/'apply-attempt.json',encoded({'preparedSHA256':sha(prepared_raw),'inspectionSHA256':sha(inspection_raw),
                   'expectedSequence':args.expected_seq,'state':'attempted','nativeSubmissionOutcome':'unknown-until-readback'}))
    payload = dict(bundle,mode=args.mode,preparedSHA256=sha(prepared_raw),inspectionSHA256=args.inspection_sha256)
    remote_source = handoff_source(helper) + REMOTE
    result = common.remote(args,remote_source,payload,label='delegated-owner-v10-'+args.mode,timeout=180)
    destination = args.out/('inspection-readback.json' if args.mode == 'inspect' else 'delegated-approval-readback.json')
    write_once(destination,encoded(result))
    print(json.dumps({'state':result['state'],'receipt':str(destination),'receiptSHA256':sha(encoded(result)),
                      'beforeSequence':result['beforeSequence'],'nativeInputSubmitted':result['nativeInputSubmitted'],
                      'inputID':result.get('inputID'),'admittedSequence':result.get('admittedSequence'),
                      'physicalUserTyping':False},ensure_ascii=False))
    if args.mode == 'apply':
        need(result.get('state') == 'admitted','Submission uncertain; reconcile durable native history and never repeat automatically')


if __name__ == '__main__':
    main()
