"""R6 exact external validation-record identity and preserved R5 admission evidence.

This module reads supplied bytes only. It neither submits an input nor rewrites
an event, C6 result, card, prepared validation, historical receipt or source.
"""
import json
import re
from pathlib import PurePosixPath
import round_contract_r14 as c

VALIDATION_SOURCE = "d6d5056d9e12031e196ad1894e0ebfb8d7a727afc3122e4372a535061e4b967b"
PREPARATION_SHA256 = "559d54e39bbc1896068600403be8dda06d82e9b9a64470cf4db562771de6005c"
OBSERVATION_SHA256 = "62f16afff8f4ddbbcaae2fdac0ae9d363ecfa7833ca7174c6b6bcb55121a9ec0"
ATTEMPT_SHA256 = "02b7f87ad3c2327243574497627edf8fb9b3cb410ea013fb04dd2a1b164b3b40"
FAILED_OBSERVER_SHA256 = "1782b8b9580a54d0cc21933773c33b17061f0c14b83614b0d54a534bd1f788be"
VALIDATION_ID = "evt_maestro_validation_73af7daa0ab540b6aca9bd1fa405dd28484610878701a1c9b68211b04c3d324b"
VALIDATION_SEQUENCE = 7655
TERMINAL_SEQUENCE = 7704
REQUEST_SHA256 = "1c0e270431de1e971b8e8dd351689235c01984028cb91264b1321683aede67d7"
INPUT_SHA256 = "7a976ae834edaa7870d61dcee39ad262aef18035a15c1ee16ba3a3ee8baf3144"
WORK_CARD_SHA256 = "c007efd9c66affb5246fcc4b143fc4c2b1ec6d70f9a1aee8c339ea47d5786e35"
SCHEMA = "sol-native-validation-envelope-bundle-r14-r6"

def qualification(bundle, qualifier, manifest_raw):
    c.need(set(bundle) == {'jobID', 'evidence'} and type(bundle['jobID']) is int,
           'Actual original R5 qualification required')
    evidence = {key: c.unpack(value) for key, value in bundle['evidence'].items()}
    c.need(set(evidence) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'},
           'Complete original R5 qualification evidence roster required')
    evidence['manifest'] = manifest_raw
    c.need(c.sha(manifest_raw) == VALIDATION_SOURCE, 'Original R5 manifest changed')
    manifest = json.loads(manifest_raw)
    c.need(manifest['schema'] == 'sol-native-c2-round-reconciliation-source-r14-r5' and manifest['testCount'] == 22,
           'Original R5 source identity differs')
    class V:
        InvalidReturn = ValueError
        need = staticmethod(c.need)
        digest = staticmethod(c.digest)
        oid = staticmethod(lambda v: isinstance(v, str) and re.fullmatch('[a-f0-9]{40}', v) is not None)
        @staticmethod
        def relative_path(value):
            p = PurePosixPath(value)
            c.need(not p.is_absolute() and '..' not in p.parts and str(p) == value, 'Unsafe qualified source path')
    class E:
        raw = evidence
        def require(self, ref):
            c.need(ref in evidence, 'Missing original qualification evidence')
            return ref
        def hash(self, ref):
            return c.sha(evidence[self.require(ref)])
        def json(self, ref):
            return json.loads(evidence[self.require(ref)])
    refs = {key: key for key in evidence}; refs['jobID'] = bundle['jobID']
    policy = {'manifest': VALIDATION_SOURCE, 'tests': 22, 'format': 'r13-handoff-results',
        'rosterSchema': 'sol-r13-source-roster', 'workflow': '.github/workflows/sol-native-c2-round-r14-r5.yml',
        'modules': {'native_c2_round_r14.py': 'c1e1aafb810741978921ece167dcbbe364d02a267a579f1633248e41d2c7b352'}}
    return qualifier.check(V, refs, E(), policy, 'originalR5Validation')

def validate_bundle(bundle, modules, qualifier, prepare, original_manifest_raw, *, prepared):
    c.need(set(bundle) == {'schema', 'preparation', 'observation', 'attempt', 'failedObserver', 'qualification'}
           and bundle['schema'] == SCHEMA, 'Complete original R5 validation envelope bundle required')
    prepared_raw = c.encoded(prepared)
    c.need(bundle['preparation'] == {'bytes': len(prepared_raw), 'sha256': c.sha(prepared_raw)},
           'Original preparation descriptor differs from supplied exact bytes')
    raw = {key: c.unpack(bundle[key]) for key in ('observation', 'attempt', 'failedObserver')}
    raw['preparation'] = prepared_raw
    for key, expected in (('preparation', PREPARATION_SHA256), ('observation', OBSERVATION_SHA256),
                          ('attempt', ATTEMPT_SHA256), ('failedObserver', FAILED_OBSERVER_SHA256)):
        c.need(c.sha(raw[key]) == expected, 'Exact retained validation raw differs: ' + key)
    for key in ('preparation', 'observation', 'attempt'):
        c.need(raw[key] == c.encoded(json.loads(raw[key])), 'Canonical original validation JSON required')
    prepared, observed, attempt = (json.loads(raw[key]) for key in ('preparation', 'observation', 'attempt'))
    c.need(prepared['phase'] == 'validation' and prepared['sourceManifestSHA256'] == VALIDATION_SOURCE
           and prepared['state']['r14SourceManifestSHA256'] == VALIDATION_SOURCE
           and prepared['state']['workCardHash'] == WORK_CARD_SHA256,
           'Original R5 validation/card source must remain unchanged')
    prepare.validate_preparation(prepared, VALIDATION_SOURCE, modules, qualifier)
    bound = c.bind_validation(prepared, observed, modules['generate_native_finish_v11'].CHECKS)
    c.need(bound['record']['id'] == VALIDATION_ID and bound['record']['seq'] == VALIDATION_SEQUENCE
           and observed['parentHead'] == TERMINAL_SEQUENCE and 'phaseBindings' not in observed,
           'Exact original unbound validation event window required')
    c.need(observed['attemptSHA256'] == ATTEMPT_SHA256 and observed['requestSHA256'] == REQUEST_SHA256
           and observed.get('nativeInputSubmitted') is False and observed.get('executionAuthorityCreated') is False,
           'Original readonly observation attribution differs')
    c.need(attempt.get('schema') == 'sol-native-c2-round-attempt-r14' and attempt.get('phase') == 'validation'
           and attempt.get('state') == 'attempted' and attempt.get('sourceManifestSHA256') == VALIDATION_SOURCE
           and attempt.get('executionHost') == prepared['executionHost']
           and attempt.get('preparationSHA256') == PREPARATION_SHA256
           and attempt.get('requestSHA256') == REQUEST_SHA256 == prepared['request']['sha256']
           and attempt.get('inputSHA256') == INPUT_SHA256 == c.sha(c.encoded(prepared['input']))
           and attempt.get('beforeSequence') == prepared['expectedSequence']
           and attempt.get('automaticRetryAllowed') is False
           and attempt.get('baselinePrefix') == observed['guard']['baselinePrefix'],
           'Original sole R5 validation attempt differs')
    c.need(b'KeyError' in raw['failedObserver'] and b"'id'" in raw['failedObserver'],
           'Retained R5 observer refusal required')
    qualified = qualification(bundle['qualification'], qualifier, original_manifest_raw)
    return {'schema': 'sol-native-validation-envelope-evidence-r14-r6',
        'originalValidationSourceManifestSHA256': VALIDATION_SOURCE,
        'c6SourceManifestSHA256': VALIDATION_SOURCE,
        'originalValidationQualification': qualified,
        'originalValidationPreparationSHA256': PREPARATION_SHA256,
        'originalValidationAttemptSHA256': ATTEMPT_SHA256,
        'actualUnboundObservationSHA256': OBSERVATION_SHA256,
        'failedObserverSHA256': FAILED_OBSERVER_SHA256,
        'bundleSHA256': c.sha(c.encoded(bundle)), 'validationRecordID': VALIDATION_ID,
        'validationSequence': VALIDATION_SEQUENCE, 'terminalSequence': TERMINAL_SEQUENCE,
        'validationBindings': bound['bindings'], 'recordSHA256': c.sha(c.encoded(bound['record'])),
        'originalR5ObserverOutcome': 'refused-KeyError-data-id',
        'eventPayloadModified': False, 'validationResubmitted': False, 'c6Reexecuted': False}

def bundle_from_observation(observed):
    wrapper = observed.get('r14ValidationEnvelope')
    c.need(isinstance(wrapper, dict), 'Separate qualified validation observer attribution required')
    raw = c.unpack(wrapper['bundle'])
    c.need(raw == c.encoded(json.loads(raw)), 'Canonical validation envelope bundle required')
    return raw, json.loads(raw)

def validate_observation(prepared, observed, bundle, modules, qualifier, prepare, original_manifest_raw,
                         observer_manifest, *, require_wrapper=True):
    c.need(c.digest(observer_manifest) and observer_manifest != VALIDATION_SOURCE,
           'Distinct actual R6 observer source required')
    proof = validate_bundle(bundle, modules, qualifier, prepare, original_manifest_raw, prepared=prepared)
    original = json.loads(c.unpack(bundle['observation']))
    c.need(c.sha(c.encoded(prepared)) == bundle['preparation']['sha256'], 'Original validation preparation differs')
    c.observation_events(prepared, observed)
    for key in ('events', 'parentHead', 'active', 'pendingInputs', 'attemptSHA256', 'requestSHA256',
                'sourceManifestSHA256', 'preparationSHA256', 'executionHost', 'phase'):
        c.need(observed[key] == original[key], 'Actual validation observer boundary differs: ' + key)
    c.need(observed.get('nativeInputSubmitted') is False and observed.get('executionAuthorityCreated') is False
           and observed['guard']['operationSourceManifestSHA256'] == observer_manifest,
           'Actual R6 readonly guard attribution differs')
    wrapper = {'schema': 'sol-native-validation-envelope-observer-r14-r6',
        'observerSourceManifestSHA256': observer_manifest, 'bundle': c.asset(c.encoded(bundle)), 'proof': proof}
    if require_wrapper:
        c.need(observed.get('r14ValidationEnvelope') == wrapper, 'Qualified R6 observer wrapper differs')
    return proof

def observer_wrapper(prepared, observed, bundle, modules, qualifier, prepare, original_manifest_raw, observer_manifest):
    proof = validate_observation(prepared, observed, bundle, modules, qualifier, prepare, original_manifest_raw,
                                 observer_manifest, require_wrapper=False)
    return {'schema': 'sol-native-validation-envelope-observer-r14-r6',
        'observerSourceManifestSHA256': observer_manifest, 'bundle': c.asset(c.encoded(bundle)), 'proof': proof}
