"""Shared data-only primitives for the separately qualified R15 review bridge."""
import base64
import hashlib
import json
import re
import os

ROOT = '/home/runner/work/_temp/sol-native-recovery'
CASE = '/home/runner/work/hugr-orchestra/hugr-orchestra'
if os.environ.get('ORCHESTRA_SOL_MAC_BINDING'):
    import mac_host_r15
    _mac_binding = mac_host_r15.read_binding(os.environ['ORCHESTRA_SOL_MAC_BINDING'], os.environ.get('ORCHESTRA_SOL_MAC_BINDING_SHA256'))
    ROOT = _mac_binding['executionHost']['profileRoot']
    CASE = _mac_binding['executionHost']['caseWorktree']
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
NAMESPACE = ROOT + '/operator/native-c2-round-r15'
OLD_ROUND = ROOT + '/operator/native-c2-round-r14'
PRIVATE_LIMIT = 128 * 1024 * 1024
WORKFLOW = '.github/workflows/sol-native-recovery-r15.yml'
HISTORICAL_VALIDATION_HOST = {'runID': 46952562052, 'jobID': 143717983196, 'attempt': 1,
               'workflowSource': 'fbc3bee464dea4ff0d4fe027de49174882a92262',
               'branch': 'sol-v10-transport'}
PLAN_SOURCE_HOST = {'runID': 47037069403, 'jobID': 144015895933, 'attempt': 1,
               'workflowSource': '6a3a5dad5f08d86f5e8cdc3df70fce67182f8b09',
               'branch': 'sol-v10-transport'}
PLAN_CHECKPOINT_ID = 'd45fa3d57a29444688b5c46f6d12e781'
SOURCE_HOST = PLAN_SOURCE_HOST
HISTORICAL_EXECUTION_HOST = {'runID': 47108146458, 'jobID': 144259511930, 'attempt': 1,
               'workflowSource': '09a08c5117aa7d38f77421ea154aa46afe97d308',
               'branch': 'sol-v10-transport'}
ARCHIVED_COPY_HOST = {'runID': 47177975297, 'jobID': 144509257174, 'attempt': 1,
                      'workflowSource': 'ba0dafd55d73e39eca3cb02931578093f8b10cf5',
                      'branch': 'sol-v10-transport'}
NATIVE_MANIFEST = '348a3889409d8828c43f2e8bedf3818f7416791adfae9b0edf5a6930baadc972'
HANDOFF_MANIFEST = '5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be'
PLAN_MANIFEST = '0cff74ae4b890bfe81d6316c960fe02c762f339497eb0966e7b92cfab1fc17e1'
VALIDATION_MANIFEST = 'd6d5056d9e12031e196ad1894e0ebfb8d7a727afc3122e4372a535061e4b967b'
NATIVE_QUALIFICATION = {'runID': 47002511652, 'jobID': 143898682517, 'attempt': 1,
                        'sourceCommit': 'ee6f51638d05ab4d35299d814d0d9add58e62753', 'testsRun': 26}
QUALIFIER_SHA256 = '549f74a8e4ff2b83cce4ae7d144c4967594b96442a1176319fc6717161e0ae3c'
VALIDATION_PREPARATION_SHA256 = '559d54e39bbc1896068600403be8dda06d82e9b9a64470cf4db562771de6005c'
VALIDATION_RECORD_ID = 'evt_maestro_validation_73af7daa0ab540b6aca9bd1fa405dd28484610878701a1c9b68211b04c3d324b'
VALIDATION_SEQUENCE = 7655
TERMINAL_SEQUENCE = 7704
WORK_CARD_SHA256 = 'c007efd9c66affb5246fcc4b143fc4c2b1ec6d70f9a1aee8c339ea47d5786e35'
FIX_FIRST_SHA256 = '60ff5e60bec97d12e2100299eaad9e92fdfadb04ef078508d058a4d49b02a823'
CATALOG_BASELINE = 7704
PLAN_BASELINE = 7756
BASELINE = PLAN_BASELINE
HISTORICAL_EXECUTION_BASELINE = 7911
LINEAGE_FIELDS = ('activeSourceCheckpoint', 'historicalExecutionCheckpoint', 'sharedSealedAncestor')
CARD = 'sol-native-scope-recovery-r15'
METHOD = 'sol-recovery-r15'
SOURCE_PLAN_ID = 'evt_maestro_plan_revision_9e517a747f62e12068ed112c1c2557c50f6a764489e761ab145d2f05192e2be9'
SOURCE_CONTEXT_ID = 'evt_maestro_context_463750744ba7486475415539200ba85cd03b7eceab1adaf301257f3f01b60051'
ACTUAL_PLAN_INPUT_SHA256 = 'b3c48be260d309a0c7996a4934e999b740148898b7079a986c3d13a3b2e9becc'
C6_ENVIRONMENT_HELPER_SHA256 = '2b35ee6ea5b667c15d06cc0e2047ea0fc8cc0630974822a6cf2de2e9f612d904'
PHASES = ('plan', 'validation', 'review')
PREPARATION_SCHEMA = 'sol-native-recovery-preparation-r15'
PACKET_SCHEMA = 'sol-native-recovery-operation-r15'
OBSERVATION_SCHEMA = 'sol-native-recovery-observation-r15'
AUTHORITY_SCHEMA = 'sol-native-recovery-authority-r15'

def need(ok, reason):
    if not ok:
        raise ValueError('R15 review bridge: ' + reason)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + '\n').encode()

def parsed(raw):
    value = json.loads(raw)
    need(encoded(value) == raw, 'Canonical retained JSON required')
    return value

def asset(raw):
    need(isinstance(raw, bytes) and len(raw) <= PRIVATE_LIMIT, 'Bounded raw evidence required')
    return {'bytes': len(raw), 'sha256': sha(raw), 'dataB64': base64.b64encode(raw).decode()}

def unpack(value):
    need(isinstance(value, dict) and set(value) == {'bytes', 'sha256', 'dataB64'}
         and type(value['bytes']) is int and 0 <= value['bytes'] <= PRIVATE_LIMIT
         and digest(value['sha256']) and isinstance(value['dataB64'], str)
         and len(value['dataB64']) <= 4 * ((PRIVATE_LIMIT + 2) // 3), 'Exact bounded raw asset required')
    raw = base64.b64decode(value['dataB64'], validate=True)
    need(len(raw) == value['bytes'] and sha(raw) == value['sha256'], 'Raw evidence bytes differ')
    return raw

def host(value):
    if isinstance(value, dict) and value.get('kind') == 'mac-local':
        import mac_host_r15
        return mac_host_r15.validate_host(value)
    need(isinstance(value, dict) and set(value) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'}
         and all(type(value[key]) is int and value[key] > 0 for key in ('runID', 'jobID', 'attempt'))
         and isinstance(value['workflowSource'], str)
         and re.fullmatch('[a-f0-9]{40}', value['workflowSource']) is not None
         and isinstance(value['branch'], str) and value['branch'], 'Complete actual Actions host required')
    return value

def exact_hosts(restoration):
    host(restoration['executionHost'])
    if restoration['executionHost'].get('kind') == 'mac-local':
        need(restoration.get('checkpointSourceHost') == SOURCE_HOST and restoration.get('nativeProofHost') == SOURCE_HOST, 'Historical source hosts differ')
        return restoration['executionHost']
    need(restoration.get('checkpointSourceHost') == SOURCE_HOST
         and restoration.get('nativeProofHost') == SOURCE_HOST
         and restoration['executionHost']['runID'] not in (SOURCE_HOST['runID'], HISTORICAL_EXECUTION_HOST['runID'], ARCHIVED_COPY_HOST['runID']),
         'Checkpoint/native-proof origin and new execution host must remain distinct')
    return restoration['executionHost']

def checkpoint_lineage(value):
    need(all(key in value for key in LINEAGE_FIELDS), 'Complete checkpoint lineage required')
    return {key: value[key] for key in LINEAGE_FIELDS}


def no_authority_flags(value):
    need(value.get('ownerConsentCreated') is False and value.get('executionAuthorityCreated') is False
         and value.get('taskCreated') is False, 'Bridge cannot create owner consent, grant or Task')


def stopped(event):
    return event['type'] == 'session.next.step.ended.2' and event['data'].get('finish') == 'stop'


def completed_terminal_compaction(events):
    if len(events) < 3:
        return False
    terminal, start, end = events[-3:]
    if not (stopped(terminal)
            and start['type'] == 'session.next.compaction.started.1'
            and end['type'] == 'session.next.compaction.ended.1'
            and start['seq'] == terminal['seq'] + 1 and end['seq'] == start['seq'] + 1):
        return False
    first, last = start['data'], end['data']
    return (first.get('sessionID') == last.get('sessionID') == SID
            and isinstance(first.get('messageID'), str) and bool(first['messageID'])
            and first['messageID'] == last.get('messageID')
            and first.get('reason') == last.get('reason') == 'auto'
            and all(type(event['data'].get('timestamp')) is int for event in (terminal, start, end))
            and terminal['data']['timestamp'] <= first['timestamp'] <= last['timestamp'])


def native_terminal(events):
    return bool(events and (stopped(events[-1]) or completed_terminal_compaction(events)))
