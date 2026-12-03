"""Pure reconstruction of fresh R14 native authority; historical V11 evidence stays separate."""
import base64
import builtins
import copy
import hashlib
import json
from pathlib import PurePosixPath
import re
import types

ROUND_MANIFEST = '348a3889409d8828c43f2e8bedf3818f7416791adfae9b0edf5a6930baadc972'
ROUND_WORKFLOW = '.github/workflows/sol-native-c2-round-r14-r6.yml'
ROUND_TESTS = 26
VALIDATION_MANIFEST = 'd6d5056d9e12031e196ad1894e0ebfb8d7a727afc3122e4372a535061e4b967b'
ROUND_PREFIX = 'native-round-r14/'
HISTORICAL_HANDOFF = '5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be'
ROOT = '/home/runner/work/_temp/sol-native-recovery'
ROUND_DIRECTORY = ROOT + '/operator/native-c2-round-r14'
NAMESPACE = ROOT + '/operator/native-c2-handoff-r14'
CURRENT_SOURCE_DIRECTORY = NAMESPACE + '/native-inputs'
ACTIVE_REVIEW_PATH = ROUND_DIRECTORY + '/review/active-review.json'
BUNDLE_SCHEMA = 'sol-native-handoff-authority-bundle-r14'

def need(ok, message):
    if not ok:
        raise ValueError('R14 handoff authority: ' + message)

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + '\n').encode()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None

def asset(raw):
    need(isinstance(raw, bytes), 'exact raw evidence required')
    return {'sha256': sha(raw), 'bytes': len(raw), 'dataB64': base64.b64encode(raw).decode()}

def unpack(value):
    need(isinstance(value, dict) and set(value) == {'sha256', 'bytes', 'dataB64'}
         and type(value['bytes']) is int and value['bytes'] >= 0 and digest(value['sha256']),
         'exact raw descriptor required')
    raw = base64.b64decode(value['dataB64'], validate=True)
    need(len(raw) == value['bytes'] and sha(raw) == value['sha256'], 'raw evidence bytes differ')
    return raw

def relative_path(value):
    need(isinstance(value, str), 'source path must be text')
    path = PurePosixPath(value)
    need(not path.is_absolute() and '..' not in path.parts and str(path) == value and value not in ('', '.'),
         'unsafe source path')

def round_files(files):
    selected = {name[len(ROUND_PREFIX):]: raw for name, raw in files.items() if name.startswith(ROUND_PREFIX)}
    raw = selected['source-manifest.json']
    need(sha(raw) == ROUND_MANIFEST, 'qualified native round manifest differs')
    manifest = json.loads(raw)
    need(manifest['schema'] == 'sol-native-c2-round-validation-envelope-source-r14-r6'
         and manifest['entrypoint'] == 'native_c2_round_r14.py' and manifest['testCount'] == ROUND_TESTS,
         'native round source identity differs')
    rows = manifest['files']
    need(len(rows) == len({row['path'] for row in rows})
         and set(selected) == {'source-manifest.json', *(row['path'] for row in rows)},
         'complete native round source roster required')
    for row in rows:
        relative_path(row['path'])
        member = selected[row['path']]
        need(type(row['bytes']) is int and len(member) == row['bytes'] and sha(member) == row['sha256'],
             'native round source bytes changed: ' + row['path'])
    return selected, manifest

def load_round(files, *, live=False):
    """Source-bound isolated imports. The default exposes only data reconstruction."""
    selected, manifest = round_files(files)
    loaded = {}
    original_import = builtins.__import__
    def importing(name, globals=None, locals=None, fromlist=(), level=0):
        if level == 0 and name in loaded:
            return loaded[name]
        return original_import(name, globals, locals, fromlist, level)
    names = ['credential_renewal_evidence_r14', 'round_contract_r14', 'plan_reconciliation_r14',
             'validation_envelope_r14', 'round_prepare_r14', 'qualified_qualification_r13']
    if live:
        names.append('round_guard_r14')
    for name in names:
        module = types.ModuleType('handoff_qualified_' + name)
        module.__file__ = '<qualified-native-round-r14/' + name + '.py>'
        module.__dict__['__builtins__'] = dict(vars(builtins), __import__=importing)
        exec(compile(selected[name + '.py'], module.__file__, 'exec'), module.__dict__)
        loaded[name] = module
    return loaded

def qualification(value, files, qualifier):
    need(isinstance(value, dict) and set(value) == {'jobID', 'evidence'}
         and type(value['jobID']) is int, 'actual native round qualification required')
    selected, manifest = round_files(files)
    evidence = {name: unpack(item) for name, item in value['evidence'].items()}
    need(set(evidence) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'},
         'complete actual Linux qualification evidence required')
    evidence['manifest'] = selected['source-manifest.json']
    class V:
        InvalidReturn = ValueError
        need = staticmethod(need)
        digest = staticmethod(digest)
        relative_path = staticmethod(relative_path)
        oid = staticmethod(lambda x: isinstance(x, str) and re.fullmatch('[a-f0-9]{40}', x) is not None)
    class E:
        raw = evidence
        def require(self, name):
            need(name in evidence, 'missing qualification evidence')
            return name
        def hash(self, name):
            return sha(evidence[self.require(name)])
        def json(self, name):
            return json.loads(evidence[self.require(name)])
    policy = {'manifest': ROUND_MANIFEST, 'tests': ROUND_TESTS, 'format': 'r13-handoff-results',
              'workflow': ROUND_WORKFLOW, 'rosterSchema': 'sol-r13-source-roster',
              'modules': {name: sha(selected[name]) for name in (
                  'native_c2_round_r14.py', 'round_contract_r14.py', 'round_prepare_r14.py',
                  'round_guard_r14.py', 'credential_renewal_evidence_r14.py', 'validation_envelope_r14.py')}}
    refs = {name: name for name in evidence}; refs['jobID'] = value['jobID']
    result = qualifier.check(V, refs, E(), policy, 'nativeC2Round')
    return dict(result, workflow=ROUND_WORKFLOW, rawEvidence={name: sha(raw) for name, raw in evidence.items()})

def checked_current_state(state):
    """Structural current boundary; callers also reconstruct its complete authority."""
    need(isinstance(state, dict), 'current R14 state required')
    for name, value in (
        ('sessionID', 'ses_ddcdd167effe1eV28PIu3oGtEJ'),
        ('projectID', '6d2de99a197af9c167f4291bc31321b4dd341c0c'),
        ('runtimeRevision', '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'),
        ('workCardID', 'sol-native-scope-recovery-r14-c2'),
        ('methodVersion', 'sol-recovery-20261202-r14-c2'),
        ('r14SourceManifestSHA256', VALIDATION_MANIFEST)):
        need(state.get(name) == value, 'current R14 state differs: ' + name)
    for name in ('hostRun', 'hostJob', 'hostAttempt'):
        need(type(state.get(name)) is int and state[name] > 0, 'actual current host required')
    need(state.get('catalogAfterSeq') == 7596 and digest(state.get('workCardHash'))
         and digest(state.get('contextHash')) and digest(state.get('revisionHash')),
         'fresh current R14 bindings required')
    need(re.fullmatch('evt_maestro_plan_revision_[a-f0-9]{64}', state.get('planRevisionID', ''))
         and re.fullmatch('evt_maestro_context_[a-f0-9]{64}', state.get('contextRecordID', '')),
         'actual fresh native plan/context IDs required')
    return state

def reconstruct(bundle, files, modules):
    """Pure: verify source/CI, rebuild all phases, and bind all three durable attempts."""
    need(isinstance(bundle, dict) and set(bundle) == {'schema', 'authority', 'qualification', 'phaseAttempts'}
         and bundle['schema'] == BUNDLE_SCHEMA, 'complete independent authority bundle required')
    round_modules = load_round(files)
    c = round_modules['round_contract_r14']; p = round_modules['round_prepare_r14']
    q = round_modules['qualified_qualification_r13']
    qualified = qualification(bundle['qualification'], files, q)
    raw = unpack(bundle['authority']); value = json.loads(raw)
    need(raw == encoded(value) and value.get('schema') == 'sol-native-c2-round-authority-r14',
         'canonical actual authority export required')
    sources = value['sources']
    need(set(sources) == {'reviewPreparation', 'reviewObservation', 'planReconciliation', 'validationEnvelope'}, 'authority source roster differs')
    selected, _ = round_files(files)
    need(sha(selected['historical-r5/source-manifest.json']) == VALIDATION_MANIFEST,
         'Original R5 C6 and validation source manifest changed')
    modules = dict(modules, r14OriginalManifest=selected['historical-r4/source-manifest.json'],
                   r14ValidationManifest=selected['historical-r5/source-manifest.json'], r14Qualifier=q)
    review_raw = unpack(sources['reviewPreparation']); review_observed_raw = unpack(sources['reviewObservation'])
    rebuilt = p.authority(review_raw, review_observed_raw, ROUND_MANIFEST, modules, q)
    need(rebuilt == value, 'authority differs from complete qualified deterministic reconstruction')
    need(value['readyForPresentation'] is True and value['result']['state'] == 'actual-approve'
         and value['result']['review']['data']['verdict'] == 'APPROVE',
         'fresh actual native Standard APPROVE required')
    state = checked_current_state(value['state'])
    host = value['executionHost']
    need(all(state[key] == host[name] for key, name in (
         ('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt'))),
         'new state and actual execution host differ')
    review = json.loads(review_raw); review_observed = json.loads(review_observed_raw)
    validation_raw = unpack(review['sources']['validationPreparation']); validation = json.loads(validation_raw)
    validation_observed_raw = unpack(review['sources']['validationObservation'])
    validation_observed = json.loads(validation_observed_raw)
    plan_raw = unpack(validation['sources']['planPreparation']); plan = json.loads(plan_raw)
    plan_observed_raw = unpack(validation['sources']['planObservation']); plan_observed = json.loads(plan_observed_raw)
    preparations = {'plan': plan, 'validation': validation, 'review': review}
    preparation_raws = {'plan': plan_raw, 'validation': validation_raw, 'review': review_raw}
    observations = {'plan': plan_observed, 'validation': validation_observed, 'review': review_observed}
    need(set(bundle['phaseAttempts']) == set(preparations), 'all three actual native attempts required')
    attempts = {}; baseline = None
    for phase in ('plan', 'validation', 'review'):
        prepared = preparations[phase]; observed = observations[phase]
        attempt_raw = unpack(bundle['phaseAttempts'][phase]); attempt = json.loads(attempt_raw)
        need(attempt_raw == encoded(attempt) and attempt.get('schema') == 'sol-native-c2-round-attempt-r14'
             and attempt.get('phase') == phase and attempt.get('state') == 'attempted'
             and attempt.get('sourceManifestSHA256') == (value['originalPlanSourceManifestSHA256'] if phase == 'plan'
                 else VALIDATION_MANIFEST if phase == 'validation' else ROUND_MANIFEST)
             and attempt.get('executionHost') == host
             and attempt.get('beforeSequence') == prepared['expectedSequence']
             and attempt.get('preparationSHA256') == sha(preparation_raws[phase])
             and attempt.get('requestSHA256') == prepared['request']['sha256'] == observed.get('requestSHA256')
             and attempt.get('inputSHA256') == sha(encoded(prepared['input']))
             and attempt.get('automaticRetryAllowed') is False
             and attempt.get('executionAuthorityCreated') is False
             and digest(attempt.get('inspectionSHA256'))
             and observed.get('attemptSHA256') == sha(attempt_raw),
             'actual phase attempt/preparation/observation differs: ' + phase)
        prefix = attempt['baselinePrefix']
        need(prefix == attempt['before']['baselinePrefix'] == observed['guard']['baselinePrefix']
             and prefix.get('throughSequence') == c.BASELINE and type(prefix.get('eventCount')) is int
             and prefix['eventCount'] > 0 and digest(prefix.get('rawEventsSHA256')),
             'complete original terminal prefix differs: ' + phase)
        if baseline is None:
            baseline = prefix
        need(prefix == baseline, 'pre-R14 native prefix changed between admissions')
        attempts[phase] = attempt
    reconciliation_raw = unpack(sources['planReconciliation'])
    reconciliation_bundle = json.loads(reconciliation_raw)
    need(bundle['phaseAttempts']['plan'] == reconciliation_bundle['attempt']
         and value['planReconciliation'] == state['planReconciliation']
         and value['operationSourceManifestSHA256'] == ROUND_MANIFEST
         and value['originalPlanSourceManifestSHA256'] == round_modules['plan_reconciliation_r14'].PLAN_SOURCE_MANIFEST
         and value['planReconciliation']['operationSourceManifestSHA256'] == VALIDATION_MANIFEST
         and value['c6SourceManifestSHA256'] == value['validationAdmissionSourceManifestSHA256'] == VALIDATION_MANIFEST
         and value['validationObservationSourceManifestSHA256'] == ROUND_MANIFEST,
         'Original plan, C6, validation admission and current observer/review origins differ')
    validation_envelope_raw = unpack(sources['validationEnvelope'])
    validation_envelope_bundle = json.loads(validation_envelope_raw)
    need(validation_envelope_raw == encoded(validation_envelope_bundle)
         and sources['validationEnvelope'] == validation_observed['r14ValidationEnvelope']['bundle']
         and bundle['phaseAttempts']['validation'] == validation_envelope_bundle['attempt']
         and value['validationEnvelope'] == review['validationEnvelope'] ==
             validation_observed['r14ValidationEnvelope']['proof'],
         'Actual retained R5 validation admission and R6 observation proof differ')
    valid = c.bind_validation(validation, validation_observed, modules['generate_native_finish_v11'].CHECKS)
    records = {
        'native-plan.json': c.one([e for e in plan_observed['events'] if e['id'] == state['planRevisionID']],
                                  'one actual plan record required'),
        'native-context.json': c.one([e for e in plan_observed['events'] if e['id'] == state['contextRecordID']],
                                     'one actual CURRENT record required'),
        'native-validation.json': valid['record'], 'native-review.json': value['result']['review']}
    current_raws = {'preparation-state.json': encoded(state), 'work-card.txt': validation['input']['workCard'].encode(),
                   'execution-intent.txt': unpack(plan['sources']['originalIntent']),
                   'frozen-test.ts': unpack(plan['sources']['frozenN']),
                   'active-review.json': encoded(value['activeReview']),
                   **{name: encoded(event) for name, event in records.items()}}
    need(sha(current_raws['preparation-state.json']) == value['stateSHA256']
         and sha(current_raws['work-card.txt']) == state['workCardHash'],
         'current source material does not match authority')
    return {'authority': value, 'authorityRaw': raw, 'qualification': qualified, 'state': state,
            'records': records, 'currentRaws': current_raws, 'plan': plan, 'validation': validation,
            'review': review, 'preparations': preparations, 'preparationRaws': preparation_raws,
            'observations': observations, 'attempts': attempts, 'baselinePrefix': baseline,
            'c6': json.loads(unpack(validation['sources']['c6'])),
            'planReconciliation': {'raw': reconciliation_raw, 'bundle': reconciliation_bundle,
                                   'summary': value['planReconciliation']},
            'validationEnvelope': {'raw': validation_envelope_raw, 'bundle': validation_envelope_bundle,
                                   'summary': value['validationEnvelope']},
            'historicalState': json.loads(unpack(plan['sources']['originalState'])),
            'renewalBundle': json.loads(unpack(plan['sources']['credentialRenewal']))
                if 'credentialRenewal' in plan['sources'] else None}

def validate(bundle, files, modules):
    bound = reconstruct(bundle, files, modules)
    value = bound['authority']
    return {'schema': 'sol-native-handoff-authority-verification-r14',
            'sourceManifestSHA256': ROUND_MANIFEST, 'qualification': bound['qualification'],
            'bundleSHA256': sha(encoded(bundle)),
            'authoritySHA256': sha(bound['authorityRaw']), 'authorityBytes': len(bound['authorityRaw']),
            'stateSHA256': value['stateSHA256'], 'executionHost': value['executionHost'],
            'transportPins': value['transportPins'], 'bindings': value['bindings'],
            'parentTerminalSequence': value['parentTerminalSequence'],
            'reviewRecordID': bound['records']['native-review.json']['id'],
            'reviewRecordSHA256': sha(encoded(bound['records']['native-review.json'])),
            'historicalFixFirstSHA256': value['historicalFixFirstSHA256'],
            'historicalV11StateSHA256': bound['state']['historicalV11StateSHA256'],
            'historicalAdmissionSourceManifestSHA256': value['historicalAdmissionSourceManifestSHA256'],
            'c2Qualification': value['c2Qualification'],
            'originalPlanSourceManifestSHA256': value['originalPlanSourceManifestSHA256'],
            'planReconciliation': value['planReconciliation'],
            'validationEnvelope': value['validationEnvelope'],
            'c6SourceManifestSHA256': value['c6SourceManifestSHA256'],
            'validationAdmissionSourceManifestSHA256': value['validationAdmissionSourceManifestSHA256'],
            'validationObservationSourceManifestSHA256': value['validationObservationSourceManifestSHA256'],
            'credentialRenewalEvidence': value.get('credentialRenewalEvidence'),
            'phaseAttemptSHA256': {name: bundle['phaseAttempts'][name]['sha256'] for name in ('plan','validation','review')},
            'nativeInputsCreatedByConsumer': False, 'ownerConsentCreatedByConsumer': False,
            'historicalEvidenceRelabeled': False}

def review_guard(state, pointer_raw, authority):
    checked_current_state(state)
    pointer = json.loads(pointer_raw)
    need(pointer_raw == encoded(authority['activeReview']) and pointer == authority['activeReview']
         and pointer['validationRecordID'] == authority['bindings']['validationRecordID']
         and pointer['workCardID'] == state['workCardID'] and pointer['workCardHash'] == state['workCardHash'],
         'actual separate R14 review pointer differs')
    return {'historicalBackupPath': ROOT + '/operator/active-review.json',
            'current': {'path': ACTIVE_REVIEW_PATH, 'bytes': len(pointer_raw), 'sha256': sha(pointer_raw), 'mode': 0o600},
            'expectedValue': pointer, 'validationID': pointer['validationRecordID'],
            'contextRecordID': state['contextRecordID'], 'contextHash': state['contextHash'],
            'historicalPointerRewritten': False}

def report_readback(state, guard_readback, bundle, files, modules):
    """Retained actual C6 with a new live guard; never claim C6 reexecution."""
    bound = reconstruct(bundle, files, modules)
    expected = dict(bound['state'])
    if 'validationRecordID' in state:
        expected['validationRecordID'] = bound['authority']['bindings']['validationRecordID']
    need(state == expected and guard_readback.get('executionHost') == bound['authority']['executionHost']
         and guard_readback.get('sourceStateSHA256') == bound['authority']['stateSHA256'],
         'current evidence report has another state or live guard')
    c6 = bound['c6']; raw = unpack(c6['readback'])
    return {'schema': 'sol-native-handoff-evidence-readback-r14',
            'executionHost': bound['authority']['executionHost'],
            'sourceStateSHA256': bound['authority']['stateSHA256'],
            'r14AuthoritySHA256': sha(bound['authorityRaw']),
            'nativeRoundQualification': bound['qualification'],
            'planReconciliation': bound['authority']['planReconciliation'],
            'validationEnvelope': bound['authority']['validationEnvelope'],
            'validationAdmissionSourceManifestSHA256': VALIDATION_MANIFEST,
            'validationObservationSourceManifestSHA256': ROUND_MANIFEST,
            'currentC6': {'readbackSHA256': sha(raw), 'readbackBytes': len(raw),
                          'readback': json.loads(raw), 'bindings': c6['bindings'],
                          'sourceManifestSHA256': VALIDATION_MANIFEST, 'c6Reexecuted': False},
            'historicalV11StateSHA256': bound['state']['historicalV11StateSHA256'],
            'historicalV11C6ReadbackSHA256': bound['state']['historicalV11C6ReadbackSHA256'],
            'historicalFixFirstSHA256': bound['authority']['historicalFixFirstSHA256'],
            'c2Qualification': bound['authority']['c2Qualification'],
            'liveGuard': guard_readback, 'historicalEvidenceRelabeled': False,
            'c6Reexecuted': False}
