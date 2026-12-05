"""Fresh R15 plan/C6/VALID/review; prior R14 authority remains immutable history."""
import copy
import json
import re
from pathlib import PurePosixPath

import bridge_additive_r15 as additive
import bridge_archived_plan_r15 as archived
import bridge_common_r15 as b

def qualified_source(value, env, raw_manifest, manifest_sha, identity, workflow, modules, label):
    b.need(isinstance(value, dict) and set(value) == {'jobID', 'evidence'}
           and value['jobID'] == identity['jobID'], 'Actual pinned Linux source job required')
    raws = {key: b.unpack(item) for key, item in value['evidence'].items()}
    b.need(set(raws) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'},
           'Complete qualified R6 evidence required')
    raws['manifest'] = raw_manifest
    b.need(b.sha(raw_manifest) == manifest_sha, 'Frozen qualified manifest differs')
    class V:
        InvalidReturn = ValueError
        need = staticmethod(b.need)
        digest = staticmethod(b.digest)
        oid = staticmethod(lambda value: isinstance(value, str) and re.fullmatch('[a-f0-9]{40}', value) is not None)
        @staticmethod
        def relative_path(value):
            p = PurePosixPath(value)
            b.need(not p.is_absolute() and '..' not in p.parts and str(p) == value, 'Unsafe source path')
    class E:
        raw = raws
        def require(self, ref):
            b.need(ref in raws, 'Missing original qualification evidence')
            return ref
        def hash(self, ref):
            return b.sha(raws[self.require(ref)])
        def json(self, ref):
            return json.loads(raws[self.require(ref)])
    refs = {key: key for key in raws}; refs['jobID'] = value['jobID']
    policy = {'manifest': manifest_sha, 'tests': identity['testsRun'], 'format': 'r13-handoff-results',
              'rosterSchema': 'sol-r13-source-roster', 'workflow': workflow, 'modules': modules}
    result = env['qualifier'].check(V, refs, E(), policy, label)
    b.need(result['sourceManifestSHA256'] == manifest_sha
           and all(result[key] == expected for key, expected in identity.items()),
           'Original real Linux qualification identity differs')
    return result

def native_qualification(value, env):
    return qualified_source(value, env, env['nativeManifestRaw'], b.NATIVE_MANIFEST, b.NATIVE_QUALIFICATION,
        '.github/workflows/sol-native-c2-round-r14-r6.yml',
        {'native_c2_round_r14.py': 'abf83ffdc8da3d7b3417f22c9355bb19a0fbf0dd44376391ab35173a4d21c6dc'},
        'historicalR6ValidationVerifier')


def historical(bundle, env):
    b.need(isinstance(bundle, dict) and set(bundle) ==
           {'schema', 'validationPreparation', 'validationEnvelope', 'nativeQualification'}
           and bundle['schema'] == 'sol-native-review-bridge-history-r15',
           'Exact retained native-history bundle required')
    validation_raw = b.unpack(bundle['validationPreparation'])
    b.need(b.sha(validation_raw) == b.VALIDATION_PREPARATION_SHA256,
           'Original admitted validation preparation changed')
    validation = b.parsed(validation_raw)
    envelope_raw = b.unpack(bundle['validationEnvelope'])
    envelope = b.parsed(envelope_raw)
    qualified = native_qualification(bundle['nativeQualification'], env)
    p, c, ve, modules = (env[key] for key in ('historicalPrepare', 'historicalContract', 'validationEnvelope', 'nativeModules'))
    proof = ve.validate_bundle(envelope, modules, env['qualifier'], p,
                               modules['r14ValidationManifest'], prepared=validation)
    observed_raw = b.unpack(envelope['observation'])
    observed = b.parsed(observed_raw)
    bound = c.bind_validation(validation, observed, modules['generate_native_finish_v11'].CHECKS)
    plan = p.plan_of(validation)
    c6_raw = b.unpack(validation['sources']['c6']); c6 = b.parsed(c6_raw)
    state = validation['state']
    b.need(validation['executionHost'] == plan['executionHost'] == c6['executionHost'] == b.HISTORICAL_VALIDATION_HOST
           and validation['sourceManifestSHA256'] == state['r14SourceManifestSHA256'] == b.VALIDATION_MANIFEST
           and plan['sourceManifestSHA256'] == b.PLAN_MANIFEST,
           'Native source/proof hosts or original operation generations changed')
    b.need(bound['record']['id'] == b.VALIDATION_RECORD_ID
           and bound['record']['seq'] == b.VALIDATION_SEQUENCE
           and observed['parentHead'] == b.TERMINAL_SEQUENCE
           and state['workCardHash'] == b.WORK_CARD_SHA256
           and b.sha(bound['record']['data']['workCard'].encode()) == b.WORK_CARD_SHA256,
           'Exact current native VALID/card/terminal boundary required')
    b.need((state['hostRun'], state['hostJob'], state['hostAttempt']) ==
           tuple(b.HISTORICAL_VALIDATION_HOST[key] for key in ('runID', 'jobID', 'attempt')),
           'Historical state was relabeled as the new execution host')
    value = {'validationRecordID': bound['record']['id'],
             'workCard': bound['record']['data']['workCard'],
             'reviewMethodVersion': 'review-v1', 'stage': 'plan', 'profile': 'plan', 'tier': 'standard'}
    return {'validation': validation, 'validationRaw': validation_raw, 'envelope': envelope,
            'envelopeRaw': envelope_raw, 'observation': observed, 'validationBound': bound,
            'plan': plan, 'c6': c6, 'c6Raw': c6_raw, 'state': state,
            'input': value, 'requestRaw': c.request('review', value),
            'proof': {'schema': 'sol-native-review-bridge-history-proof-r15',
                      'nativeVerifierSourceManifestSHA256': b.NATIVE_MANIFEST,
                      'nativeVerifierQualification': qualified,
                      'originalPlanSourceManifestSHA256': b.PLAN_MANIFEST,
                      'c6SourceManifestSHA256': b.VALIDATION_MANIFEST,
                      'validationAdmissionSourceManifestSHA256': b.VALIDATION_MANIFEST,
                      'validationEnvelope': proof, 'validationPreparationSHA256': b.sha(validation_raw),
                      'validationObservationSHA256': b.sha(observed_raw),
                      'c6ResponseSHA256': b.sha(c6_raw), 'historicalStateSHA256': b.sha(b.encoded(state)),
                      'workCardSHA256': b.WORK_CARD_SHA256, 'nativeProofHost': dict(b.HISTORICAL_VALIDATION_HOST),
                      'historicalFixFirstSHA256': b.FIX_FIRST_SHA256,
                      'historicalEvidenceRelabeled': False, 'planResubmitted': False,
                      'validationResubmitted': False, 'c6Reexecuted': False}}

def restoration(bundle, env):
    proof = env['restore'].validate_bundle(bundle)
    return validate_restoration_proof(proof, env)


def validate_restoration_proof(proof, env):
    b.need(proof.get('schema') == 'sol-transport-restoration-proof-r15',
           'Qualified R15 restoration proof required')
    b.exact_hosts(proof)
    ancestor = proof['sharedSealedAncestor']
    b.need(proof['checkpoint']['checkpointID'] == env['restorationContract'].CHECKPOINT['checkpointID']
           and proof['activeSourceCheckpoint'] == proof['checkpoint']
           and proof['terminalPrefix'] == ancestor
           and ancestor['throughSequence'] == b.BASELINE
           and ancestor['rawEventsSHA256'] == proof['sealedParentPrefixSHA256'] == archived.PREFIX_SHA256,
           'Exact active 7756 checkpoint and shared sealed ancestor required')
    historical = proof['historicalExecutionCheckpoint']
    closed = proof['closedExecutorRound']
    b.need(type(historical) is dict and set(historical) ==
           {'checkpointSourceHost', 'checkpoint', 'terminalPrefix', 'sourceDatabaseInventorySHA256',
            'nativeBoundaryFactsSHA256', 'streamingProvenanceSHA256', 'historicalOnly'}
           and historical['checkpointSourceHost'] == closed['executionHost'] == b.HISTORICAL_EXECUTION_HOST
           and historical['checkpoint']['checkpointID'] != proof['checkpoint']['checkpointID']
           and historical['terminalPrefix'] == closed['terminalPrefix']
           and historical['terminalPrefix']['throughSequence'] == b.HISTORICAL_EXECUTION_BASELINE
           and all(b.digest(historical[key]) for key in ('sourceDatabaseInventorySHA256',
               'nativeBoundaryFactsSHA256', 'streamingProvenanceSHA256'))
           and historical['historicalOnly'] is True
           and proof['originalReviewAbsent'] is True and proof['archivedReviewObserved'] is True
           and proof['historicalAuthorityPortable'] is False
           and closed['authority'] == additive.CLOSED_AUTHORITY
           and closed['historicalOnly'] is True
           and closed['validation']['id'] == additive.CLOSED_VALIDATION
           and closed['approvedReview']['id'] == additive.CLOSED_APPROVE
           and closed['approvedReview']['seq'] == 7832,
           'Closed executor authority is eligible only as exact archival evidence')
    pins = proof.get('transportPins')
    b.need(isinstance(pins, dict) and set(pins) ==
           {'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256',
            'sourceDatabaseInventorySHA256', 'nativeBoundaryFactsSHA256'}
           and all(b.digest(value) for value in pins.values()), 'Full current restoration pins required')
    return proof


def campaign(campaign_raw, env):
    value = b.parsed(campaign_raw)
    b.need(isinstance(value, dict) and set(value) ==
           {'schema', 'history', 'archivedPlan', 'restoration', 'cold'}
           and value['schema'] == 'sol-native-recovery-campaign-r15', 'Complete successor campaign bundle required')
    history = historical(b.parsed(b.unpack(value['history'])), env)
    restoration_value = b.parsed(b.unpack(value['restoration']))
    mac = None
    if restoration_value.get('schema') == 'sol-mac-restoration-bundle-r15-v1':
        b.need('macCampaign' in env, 'Qualified Mac campaign adapter required')
        mac = env['macCampaign'].bind(value, env,
            lambda proof: validate_restoration_proof(proof, env))
        restored, cold = mac['restoration'], mac['cold']
    else:
        restored = restoration(restoration_value, env)
        cold = env['credentials'].validate_bundle(b.parsed(b.unpack(value['cold'])), restored,
            source_manifest_sha=env['dependencyPins']['credentials'], qualifier=env['qualifier'])
    pins = restored['transportPins']
    if mac is None:
        restore_contract = env['restorationContract']
        b.need(pins['sourceDatabaseInventorySHA256'] == restore_contract.INVENTORY_SHA256
               and pins['nativeBoundaryFactsSHA256'] == restore_contract.FACTS_SHA256,
               'Exact active 7756 inventory and native boundary facts required')
    else:
        b.need(mac['macExecution']['schema'] == 'sol-mac-execution-state-r15-v1',
               'Current Mac execution evidence required')
    archived_plan = archived.bind_assets(b.parsed(b.unpack(value['archivedPlan'])),
        restored, env['contract'].no_execution)
    b.need(cold['executionHost'] == restored['executionHost'] and b.digest(cold['gateSHA256']),
           'Successor executor requires fresh COLD evidence')
    return {'raw': campaign_raw, 'bundle': value, 'history': history, 'archivedPlan': archived_plan,
            'restoration': restored, 'cold': cold,
            **({'macExecution': mac['macExecution'], 'macSources': mac['macSources']} if mac else {}),
            'descriptor': {'bytes': len(campaign_raw), 'sha256': b.sha(campaign_raw)}}


def base_preparation(phase, native_input, bound, manifest, expected, sources, env):
    b.need(phase in b.PHASES and b.digest(manifest) and type(expected) is int and expected >= b.BASELINE,
           'Explicit current source, phase and real native boundary required')
    return {'schema': b.PREPARATION_SCHEMA, 'phase': phase,
            'executionHost': copy.deepcopy(bound['restoration']['executionHost']),
            'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
            'sourceManifestSHA256': manifest, 'qualifiedDependencies': dict(env['dependencyPins']),
            'campaign': bound['descriptor'],
            **b.checkpoint_lineage(bound['restoration']),
            'transportPins': dict(bound['restoration']['transportPins'], coldGateSHA256=bound['cold']['gateSHA256']),
            'expectedSequence': expected, 'input': native_input,
            **({'request': b.asset(env['contract'].request(phase, native_input))} if phase != 'plan' else {}),
            'sources': sources,
            'nativeInputSubmitted': False, 'ownerConsentCreated': False,
            'executionAuthorityCreated': False, 'taskCreated': False,
            **({'macExecution': copy.deepcopy(bound['macExecution'])} if 'macExecution' in bound else {})}

def prepare_plan(campaign_raw, manifest, env):
    bound = campaign(campaign_raw, env)
    env['campaign'] = bound
    result = base_preparation('plan', bound['archivedPlan']['actualInput'], bound, manifest, b.BASELINE, {}, env)
    result['planCurrentOrigin'] = dict(b.PLAN_SOURCE_HOST)
    result['c2Qualification'] = copy.deepcopy(bound['history']['plan']['c2Qualification'])
    return result


def documentary_plan(plan, env):
    bound = env['campaign']
    history = bound['history']['plan']
    return {'input': plan['input'], 'sources': history['sources'],
            'c2Qualification': history['c2Qualification']}

def validation_of(prepared):
    return prepared if prepared['phase'] == 'validation' else b.parsed(
        b.unpack(prepared['sources']['validationPreparation']))


def plan_of(prepared):
    if prepared['phase'] == 'plan':
        return prepared
    return b.parsed(b.unpack(validation_of(prepared)['sources']['planPreparation']))


def phase_dir(prepared):
    if 'controlAddendum' in prepared.get('state', {}):
        b.need(prepared['phase'] in ('validation', 'review'), 'Only fresh control VALID/review use the new namespace')
        return 'control-addendum-' + prepared['phase']
    return additive.phase_directory(prepared)

def check_launch(report, plan, env):
    raw = b.unpack(report['launchEnvironment'])
    launch = b.parsed(raw)
    attempt = b.parsed(b.unpack(report['attempt']))
    b.need(report['launchEnvironmentHelperSHA256'] == b.C6_ENVIRONMENT_HELPER_SHA256
           and attempt['launchEnvironmentSHA256'] == b.sha(raw)
           and launch['schema'] == 'sol-c6-launch-environment-r14'
           and launch['derivedFromQualifiedHelperSHA256'] ==
               '89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55'
           and launch['executionHost'] == plan['executionHost']
           and launch['processBefore'] == launch['processAfter']
           and launch['environment']['GITHUB_RUN_ID'] == str(plan['executionHost']['runID'])
           and launch['environment']['GITHUB_RUN_ATTEMPT'] == str(plan['executionHost']['attempt'])
           and launch['environment']['GITHUB_ACTIONS'] == 'true' and launch['environment']['RUNNER_OS'] == 'Linux'
           and launch['keyFileRead'] is False and launch['nativeInputSubmitted'] is False,
           'Fresh C6 must retain the actual new-host launch evidence')
    canonical = env['launch'].canonical(launch['environment'])
    b.need(launch['environmentSHA256'] == b.sha(canonical), 'Current C6 environment digest differs')
    for guard in (report['before'], report['after']):
        process = guard['credentialCurrent']['process']
        expected = {key: process[key] for key in env['launch'].IDENTITY}
        b.need(type(expected['startTimeTicks']) is int and expected['startTimeTicks'] > 0,
               'Current process stat field must be a positive integer')
        expected['startTimeTicks'] = str(expected['startTimeTicks'])
        b.need(expected == launch['processBefore'] and guard['executionHost'] == plan['executionHost'],
               'Actual C6 process does not match both current guard observations')
    return launch

def check_c6(report, plan, observed, modules, env):
    if plan['executionHost'].get('kind') == 'mac-local':
        b.need('controlProof' in plan.get('sources', {}) and 'macControl' in env
               and 'controlC6Adapter' in env,
               'Actual Mac plan proof and qualified control adapter required')
        proof_raw = b.unpack(plan['sources']['controlProof'])
        b.need(b.encoded(observed) == proof_raw, 'Mac C6 must use the exact qualified control continuation')
        checked = env['macControl'].check(proof_raw, env)
        return env['controlC6Adapter'].validate_mac_composite(report, checked, env['nativeModules'])
    result = env['documents'].check_c6(report, plan, observed, modules)
    check_launch(report, plan, env)
    b.need(report['campaign'] == plan['campaign'] and report['planCurrentOrigin'] == b.PLAN_SOURCE_HOST
           and report['checkpointSourceHost'] == report['historicalNativeProofHost'] == b.SOURCE_HOST
           and b.checkpoint_lineage(report) == b.checkpoint_lineage(plan)
           and all(guard['parentHead'] == plan['expectedSequence']
                   and guard['baselinePrefix'] == plan['sharedSealedAncestor']
                   and b.checkpoint_lineage(guard) == b.checkpoint_lineage(plan)
                   for guard in (report['before'], report['after'])),
           'Fresh C6 source, current parent and historical evidence origins differ')
    return result

PRIOR_C6_MANIFEST = '643c477f3bed2923e826bd5e44e1c44f1eac8ef3ec2e6263d123f07d4c2627ac'
PRIOR_C6_JOB = {'runID': 47108458625, 'jobID': 144260457076, 'attempt': 1,
                'sourceCommit': 'dfd54fc3e451b005281ec77c33ba5d2113dff5f3', 'testsRun': 48}
PRIOR_C6_ASSETS = (
    '3e961cec62f8f4dfc71ffa19063c0497fa5be7dcd141cfe737b3aafc070cfee7',
    '863a44728ae757725b49f8eb38568c6025db8a5911968fd9a228ac3cdbd7d058',
    '8d873a211b6ed27cf764fd1ec7142a7de63526fd7e6a7f95f98729cfc7396a87',
    'a17018317c421664a35e07a61942b31d5deef40658c66b6d705d0d4bf8674bbe',
)


def c6_source_qualification(plan_raw, observed_raw, c6_raw, qualification_raw, env):
    b.need(qualification_raw is not None
           and tuple(b.sha(raw) for raw in (plan_raw, observed_raw, c6_raw, qualification_raw)) == PRIOR_C6_ASSETS,
           'Only the exact already qualified C6 from this successor is portable across validation source revisions')
    raw = env['ownFiles']['prior-c6-source-manifest.json']
    b.need(b.sha(raw) == PRIOR_C6_MANIFEST, 'Exact earlier C6 source manifest required')
    modules = {row['path']: row['sha256'] for row in json.loads(raw)['files']}
    return qualified_source(b.parsed(qualification_raw), env, raw, PRIOR_C6_MANIFEST, PRIOR_C6_JOB,
                            b.WORKFLOW, modules, 'exactSameHostC6')


def historical_v11_state(plan, env):
    raw = b.unpack(plan['sources']['originalState'])
    b.need(b.sha(raw) == env['contract'].FIXED_ASSETS['originalState'],
           'Exact archived V11 state is required')
    value = json.loads(raw)
    b.need(isinstance(value, dict)
           and (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode() == raw,
           'Exact legacy V11 state encoding is required')
    return value


def additive_round(raw, campaign_raw, plan_raw, observed_raw, c6_raw, bound, env):
    new = b.parsed(raw)
    prior = additive.prior_round(new)
    validation = b.parsed(prior['validationPreparation'])
    review = b.parsed(prior['reviewPreparation'])
    valid_observed = b.parsed(prior['validationObservation'])
    review_observed = b.parsed(prior['reviewObservation'])
    b.need(bound['restoration']['executionHost'] == validation['executionHost'] == review['executionHost']
           == additive.HOST and validation['state']['workCardID'] == b.CARD,
           'Additive round must preserve the same executor and the original work card')
    b.need(all(b.unpack(validation['sources'][name]) == data for name, data in
               (('planPreparation', plan_raw), ('planObservation', observed_raw), ('c6', c6_raw)))
           and b.unpack(review['sources']['validationPreparation']) == prior['validationPreparation']
           and b.unpack(review['sources']['validationObservation']) == prior['validationObservation']
           and 'additiveRound' not in validation['sources'], 'Prior VALID and refused review must bind the same plan, CURRENT and C6')
    validate_preparation(campaign_raw, review, review['sourceManifestSHA256'], env)
    checked_observation(validation, valid_observed, env)
    checked_observation(review, review_observed, env)
    contract = env['contract']
    valid = contract.bind_validation(validation, valid_observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
    result = contract.bind_review(review, review_observed)
    b.need(valid['record']['id'] == additive.VALIDATION_ID and valid['record']['seq'] == additive.VALIDATION_SEQUENCE
           and review['input']['validationRecordID'] == valid['record']['id']
           and review_observed['parentHead'] == additive.HEAD
           and result['state'] == 'terminal-without-review-receipt' and result['review'] is None,
           'Prior VALID or terminal failed Standard review differs')
    additive.check_attempt(prior['validationAttempt'], prior['validationPreparation'], validation, valid_observed)
    additive.check_attempt(prior['reviewAttempt'], prior['reviewPreparation'], review, review_observed)
    refusal = additive.check_refusal(prior['recorderRefusal'], review, review_observed, additive.HOST)
    return {
        'priorNativeRound': dict(refusal, validationRecordID=valid['record']['id'],
            validationSequence=valid['record']['seq'], reviewTerminalSequence=review_observed['parentHead'],
            reviewTerminalPrefix=review_observed['eventPrefix'],
            reviewOutcome=result['state'], evidenceSHA256=b.sha(raw)),
        'additiveC2': additive.check_qualification(new['qualification'], env, qualified_source),
    }


def credential_renewal_descriptor(value, env):
    keys = {'sourceManifestSHA256', 'receiptSHA256', 'qualificationSHA256'}
    b.need(type(value) is dict and set(value) == keys and all(b.digest(item) for item in value.values()),
           'Exact retained renewal source, receipt and qualification digests required')
    b.need(value['sourceManifestSHA256'] == env['manifest'].get('credentialRenewalManifestSHA256'),
           'Renewal source differs from the qualified native bridge pin')
    return value


WORK_CARD_LIMIT = 6000


def compact_work_card(plan, bindings, c2, full_card, checks, archived_copy):
    first, second = plan['workflow']['writePaths']
    host = '/'.join(str(bindings[key]) for key in ('hostRun', 'hostJob', 'hostAttempt'))
    retained = c2['qualification']
    hosted = [check for check in checks if check['id'] == '06-hosted-plan-payload']
    b.need(len(checks) == 6 and len(hosted) == 1 and hosted[0]['status'] == 'PASS'
           and b.digest(hosted[0]['detail']), 'Original six checks and the exact hosted-plan pin required')
    check_lines = '\n'.join(f"{check['id']}: {check['detail']}" for check in checks)
    page_lines = '\n'.join(f"- {page['path']} ({page['bytes']} bytes)" for page in full_card['reviewerPages'])
    archive_line = ''
    if archived_copy is not None:
        summary = archived_copy['reviewerFiles'][2]
        archive_line = ('Closed executor 7851 copied the card incorrectly and created no review. '
                        f"Historical refusal summary {summary['path']} "
                        f"(SHA-256 {summary['sha256']}).\n")
    card = (
        f"Work card {additive.SUCCESSOR_CARD}. Method {b.METHOD}. Routed seat backend.\n"
        f"Native Plan {bindings['planRevisionID']} (SHA-256 {bindings['revisionHash']}).\n"
        f"Grounded CURRENT {bindings['contextRecordID']} (SHA-256 {bindings['contextHash']}).\n"
        f"Fresh Actions executor {host}. C6 SHA-256 {bindings['c6ReadbackSHA256']}. "
        f"C6 stage manifest SHA-256 {bindings['c6StageManifestSHA256']}.\n"
        f"Exact complete documentary card {full_card['path']} ({full_card['bytes']} bytes, SHA-256 {full_card['sha256']}). "
        "Independently read every complete page below before the Standard verdict. The pages preserve the full "
        "document with extra line breaks for read-tool limits. Use the committed diff to cite findings.\n"
        f"{page_lines}\n{archive_line}\n"
        "## Definition of Done\n\n"
        f"The only authorized ordered product writes are first {first}, then {second}. Repair the generic "
        "String(error) fallback. Add the exact literal frozen null-prototype regression with its final LF. "
        "Preserve the original four cases, explicit top-level and nested message precedence, successful custom "
        "coercion, native Error names/messages/stacks and formatted causes. A null-prototype Symbol.toPrimitive "
        "works without toString or valueOf. String(error) coerces once without inferring from named methods. "
        "Fallback applies only to throwing generic coercion. Preserve opaque and empty diagnostics and the raw "
        "record implementation. Frozen test blob d5acaeaed47de9a5500bd62c9887c506f7180ba8 is 1995 bytes with final LF.\n\n"
        "## Invariants\n\n"
        "Preserve the original native Session and Atlas 14-unit closure, current checkout and workflow binding, "
        "six parameters, runtime, permissions and Plan/CURRENT. C4 remains OPEN/P2 outside both writes. C22 "
        "remains deferred. C5/P2 cleanup remains open. Native evidence and signed receipts are required for each "
        "gate. No deployment is authorized. Actual native Standard APPROVE, owner consent and the original native "
        "grant must precede any product edit, push, merge or Task.\n\n"
        "## Quality Standards\n\n"
        "Keep these six exact previously verified Linux checks and their signed hosted-plan pin.\n"
        f"{check_lines}\n"
        "Run the original frozen non-Error sentinel probe and the additive TypeError probe against top-level "
        "and nested nonenumerable message getters at the exact held tree. The identical thrown object must escape "
        "with zero coercion attempts. Both the baseline and narrow catch control pass. TypeError-only and Error-only "
        "broad catch mutants fail the TypeError probe even though the original sentinel probe accepts them. "
        f"Qualified getter source {retained['sourceManifestSHA256']}, Actions {retained['runID']}/{retained['jobID']}/"
        f"{retained['attempt']}. These controls establish oracle coverage only.\n\n"
        "## Completeness Criteria\n\n"
        "Require fresh native VALID and independent Standard plan review on this executor. After consent and the "
        "original native grant, preserve exact official Linux B/N and literal frozen N before judge-free prepare. "
        "Observe first durable hold on the original Task with a fresh challenge before any result-tree C lookup. "
        "Use the trusted read-only diagnostic checkout at the exact held tree, exact unchanged e599 diagnostic, "
        "raw source/test/helper parity, retained JUnit, current H3 and ordered deterministic controls. Both original "
        "and additive C2 held-tree gates must pass before signing and publishing only the exact eligible official C.\n\n"
        "## Success Criteria\n\n"
        "Require independent native code review APPROVE of the exact C after the hold and before the original "
        "authorized Task resume. Settlement rechecks C and the current code APPROVE. Require the blocking product "
        "judge, settlement, exact integration CI on dev, actual Atlas-after consumption for the landed case, "
        "and the verified 24-key, 20-stage ZIP under original signing and custody. A missing, refused or uncertain "
        "gate stops the round. No candidate, verdict, landing or return is claimed in this review.\n"
    )
    b.need(len(card.encode()) <= WORK_CARD_LIMIT, 'Compact native work card exceeds 6000 bytes')
    return card


def prepare_validation(campaign_raw, plan_raw, observed_raw, c6_raw, manifest, env, *,
                       prior_c6_qualification=None, additive_round_raw=None, credential_renewal_raw=None):
    bound = campaign(campaign_raw, env)
    env['campaign'] = bound
    plan = b.parsed(plan_raw)
    b.need(plan['sourceManifestSHA256'] == manifest and prior_c6_qualification is None,
           'Fresh 7756 restart VALID requires C6 produced by this executor and qualified source')
    b.need(additive_round_raw is not None and credential_renewal_raw is None,
           'Fresh 7756 restart VALID requires qualified additive C2 and fresh COLD')
    plan = validate_preparation(campaign_raw, plan, plan['sourceManifestSHA256'], env)
    b.need(plan['phase'] == 'plan', 'Current R15 plan preparation required')
    observed = b.parsed(observed_raw); report = b.parsed(c6_raw)
    checked_observation(plan, observed, env)
    bindings, delivery, readable, c6_text = check_c6(report, plan, observed, env['nativeModules'], env)
    env['campaign'] = bound
    card = env['documents'].card_text(documentary_plan(plan, env), bindings, c6_text, report['c2Delivery'])
    card += ('\n\n## Original Plan/CURRENT and fresh execution from checkpoint 7756\n\n'
             'The original plan and grounded CURRENT were recorded on Actions '
             + '/'.join(str(b.PLAN_SOURCE_HOST[key]) for key in ('runID', 'jobID', 'attempt')) +
             ' before checkpoint ' + b.PLAN_CHECKPOINT_ID + '. Their exact native records and catalog are preserved. '
             'The original complete-input observer refusal remains recorded with its exact six-byte reconciliation '
             + archived.PINS['receipt'] + '. The current host above produced fresh C6. '
             'The live COLD gate ' + bound['cold']['gateSHA256'] +
             ' and the exact active 7756 restoration establish its execution identity. '
             'VALID and independent Standard review must be produced on this executor. '
             'The earlier R14 card ' + b.WORK_CARD_SHA256 + ' and VALID ' + b.VALIDATION_RECORD_ID +
             ' are archival evidence. Product scope and native permission rules carry forward.\n')
    expected_sequence = report['parentHead']
    addition = additive.successor_round(additive_round_raw, bound['restoration']['closedExecutorRound'], env, qualified_source)
    retained = addition['priorNativeRound']
    c2 = addition['additiveC2']
    review = addition['closedExecutorRound']['approvedReview']
    work_card_id = additive.SUCCESSOR_CARD
    old_label = 'Work card: ' + b.CARD + '.'
    b.need(card.count(old_label) == 1, 'Exactly one current work-card label required')
    card = card.replace(old_label, 'Work card: ' + work_card_id + '.', 1)
    card += ('\n\nThe separate archived executor reached 7911 and shares the sealed 7756 ancestor. '
             'Its VALID and Standard APPROVE ' + review['id'] + ' at sequence ' + str(review['seq']) +
             ' remain historical evidence. This restart requires fresh VALID and an independent Standard review.\n')
    card += ('\n\n## Additive C2 evidence for independent Standard review\n\n'
                 'The original plan, grounded CURRENT, Linux C6, frozen C2 source and original six checks are retained. '
                 'Earlier native VALID ' + retained['validationRecordID'] + ' preceded a terminal Standard review '
                 'without a receipt at parent sequence ' + str(retained['reviewTerminalSequence']) + '. Its recorder refusal (SHA-256 '
                 + retained['recorderRefusalSHA256'] + ') reported C1/P1 on the original non-Error sentinel oracle '
                 'and refused the external finding path. All submitted findings remain in that frozen evidence. '
                 'The exact six original check lines and the signed hosted-plan pin remain binding.\n\n'
                 'The new separately qualified TypeError object must escape unchanged with zero coercion calls. '
                 'The current baseline and a narrow-path control pass, both broad catch mutants (TypeError-only and '
                 'Error-only) are rejected, and the original sentinel oracle still accepts those two mutants. '
                 'This closes the coverage gap in the qualification controls. The held result must independently '
                 'pass both the original and additive read-only gates before C publication; the source controls are '
                 'not a held candidate result. The independent reviewer owns all finding dispositions.\n\n'
                 'Additive Linux qualification run ' + str(c2['qualification']['runID']) + ', job '
                 + str(c2['qualification']['jobID']) + ', source '
                 + c2['qualification']['sourceManifestSHA256'] + '. Reviewer-readable evidence:\n')
    card += ''.join('- ' + row['path'] + ' ; SHA256 ' + row['sha256'] + ' ; ' + str(row['bytes']) + ' bytes.\n'
                    for row in c2['reviewerFiles'])
    full_card = card.encode()
    full_card_evidence = additive.full_card_delivery(additive.full_card_materials(full_card),
                                                     b.ROOT + '/data/orchestra/tool-output')
    checks = copy.deepcopy(env['nativeModules']['generate_native_finish_v11'].CHECKS)
    card = compact_work_card(plan['input'], bindings, c2, full_card_evidence, checks, addition.get('archived7851'))
    old = historical_v11_state(bound['history']['plan'], env)
    state = copy.deepcopy(old)
    state.update(bindings)
    artifact_dir = '/validation-c2-additive'
    state.update(workCardID=work_card_id, workCardHash=b.sha(card.encode()), methodVersion=b.METHOD,
        nativeArtifactDirectory=b.NAMESPACE + artifact_dir, c6EvidenceDelivery=delivery,
        c6ReadableEvidence=readable, fullCardEvidence=full_card_evidence,
        historicalV11StateSHA256=env['contract'].FIXED_ASSETS['originalState'],
        historicalV11WorkCardSHA256=env['contract'].FIXED_ASSETS['originalCard'],
        historicalV11C6ReadbackSHA256=old['c6ReadbackSHA256'],
        historicalFixFirstSHA256=b.FIX_FIRST_SHA256,
        historicalR14StateSHA256=b.sha(b.encoded(bound['history']['state'])),
        historicalR14WorkCardSHA256=b.WORK_CARD_SHA256,
        historicalR14ValidationRecordID=b.VALIDATION_RECORD_ID,
        planCurrentOrigin=dict(b.PLAN_SOURCE_HOST),
        archivedPlanReceiptSHA256=archived.PINS['receipt'],
        archivedObserverStderrSHA256=archived.PINS['observerStderr'],
        checkpointSourceHost=dict(b.SOURCE_HOST), historicalNativeProofHost=dict(b.SOURCE_HOST),
        r15SourceManifestSHA256=manifest, campaignSHA256=bound['descriptor']['sha256'],
        c2SupplementQualification=plan['c2Qualification'], c2ReviewerDelivery=report['c2Delivery'])
    state.update(b.checkpoint_lineage(bound['restoration']))
    if 'macExecution' in bound:
        state['macExecution'] = copy.deepcopy(bound['macExecution'])
    state.update(addition)
    value = {'planRevisionID': bindings['planRevisionID'], 'contextRecordID': bindings['contextRecordID'],
             'contextHash': bindings['contextHash'], 'projectID': b.PROJECT, 'workCardID': work_card_id,
             'workCard': card, 'routedMemberID': 'backend', 'validatorVersion': b.METHOD,
             'checks': checks}
    sources = {'planPreparation': b.asset(plan_raw), 'planObservation': b.asset(observed_raw), 'c6': b.asset(c6_raw),
               'additiveRound': b.asset(additive_round_raw), 'fullCard': b.asset(full_card)}
    result = base_preparation('validation', value, bound, manifest, expected_sequence, sources, env)
    result.update(state=state, c2Qualification=plan['c2Qualification'])
    return result

PRIOR_VALIDATION_MANIFEST = 'e934680a9b94cc8b78c48c4cd3fabb27ed66553ed759df7bd60426f3f85d36da'
PRIOR_VALIDATION_JOB = {'runID': 47114359803, 'jobID': 144281243998, 'attempt': 1,
                        'sourceCommit': 'e7e7628fcf02039cd8294ddf447d026f8fb2b1de', 'testsRun': 50}
PRIOR_VALIDATION_ASSETS = (
    '87f27fbab56ae7cc90063dd4e347a03ecab7f39c22ded0beaed963906b408f25',
    'ff69d99cbba3ab4e9fd0062df57aca644f205d4a9d2ec0c3f970be42a8e41cc5',
    '873cc724d0cb32569282f5840c91fffb32e80550348c30d643e7e3bcfd9fac39',
)


def validation_source_qualification(prepared_raw, observed_raw, qualification_raw, env):
    b.need(qualification_raw is not None
           and tuple(b.sha(raw) for raw in (prepared_raw, observed_raw, qualification_raw)) == PRIOR_VALIDATION_ASSETS,
           'Only the exact already admitted and observed same-host VALID may cross source revisions')
    raw = env['ownFiles']['prior-validation-source-manifest.json']
    b.need(b.sha(raw) == PRIOR_VALIDATION_MANIFEST, 'Exact prior validation source manifest required')
    modules = {row['path']: row['sha256'] for row in json.loads(raw)['files']}
    return qualified_source(b.parsed(qualification_raw), env, raw, PRIOR_VALIDATION_MANIFEST,
                            PRIOR_VALIDATION_JOB, b.WORKFLOW, modules, 'exactSameHostValidation')


def prepare_review(campaign_raw, validation_raw, observed_raw, manifest, env, *, prior_validation_qualification=None):
    bound = campaign(campaign_raw, env)
    state = b.parsed(validation_raw)
    validation_manifest = state['sourceManifestSHA256']
    b.need(validation_manifest == manifest and prior_validation_qualification is None,
           'Fresh 7756 restart review requires VALID produced by this executor and qualified source')
    validation = validate_preparation(campaign_raw, state, validation_manifest, env)
    b.need(validation['phase'] == 'validation', 'Actual new-host R15 validation preparation required')
    observed = b.parsed(observed_raw)
    checked_observation(validation, observed, env)
    valid = env['contract'].bind_validation(validation, observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
    b.need(valid['record']['id'] != additive.CLOSED_VALIDATION,
           'Archived VALID cannot be used for a fresh Standard review')
    value = {'validationRecordID': valid['record']['id'], 'workCard': valid['record']['data']['workCard'],
             'reviewMethodVersion': 'review-v1', 'stage': 'plan', 'profile': 'plan', 'tier': 'standard'}
    result = base_preparation('review', value, bound, manifest, observed['parentHead'],
        {'validationPreparation': b.asset(validation_raw), 'validationObservation': b.asset(observed_raw)}, env)
    result.update(state=copy.deepcopy(validation['state']), c2Qualification=validation['c2Qualification'],
                  validationBindings=valid['bindings'],
                  activeReview={'schema': 'sol-native-c2-round-active-review-r15',
                    'validationRecordID': valid['record']['id'], 'workCardID': validation['state']['workCardID'],
                    'workCardHash': validation['state']['workCardHash'], 'runtimeRevision': b.RUNTIME,
                    'historicalCardSHA256': b.WORK_CARD_SHA256, 'sourceManifestSHA256': manifest})
    return result

def validate_preparation(campaign_raw, value, manifest, env):
    b.need(isinstance(value, dict) and value.get('schema') == b.PREPARATION_SCHEMA
           and value.get('phase') in b.PHASES and value.get('sourceManifestSHA256') == manifest,
           'Exact current R15 prepared phase required')
    sources = value.get('sources')
    b.need(isinstance(sources, dict), 'Explicit phase source roster required')
    if value['phase'] == 'plan' and 'controlProof' in sources:
        b.need(set(sources) == {'controlProof'}, 'Exact control plan proof required')
        rebuilt = env['controlAddendum'].prepare_control_plan(campaign_raw, b.unpack(sources['controlProof']),
                                                              env, manifest, value['expectedSequence'])
        b.need(rebuilt == value, 'Control plan differs from exact actual native proof')
        return value
    if value['phase'] == 'validation' and 'controlAddendum' in value.get('state', {}):
        b.need(set(sources) == {'planPreparation', 'planObservation', 'c6', 'additiveRound', 'fullCard'},
               'Fresh control VALID requires the exact current evidence roster')
        rebuilt = env['controlAddendum'].prepare_control_validation(campaign_raw,
            *(b.unpack(sources[key]) for key in ('planPreparation', 'planObservation', 'c6')),
            manifest, env, additive_round_raw=b.unpack(sources['additiveRound']))
        b.need(rebuilt == value, 'Control VALID differs from exact actual source and evidence')
        b.no_authority_flags(value)
        return value
    if value['phase'] == 'plan':
        b.need(not sources, 'Plan cannot contain fabricated prior R15 phases')
        rebuilt = prepare_plan(campaign_raw, manifest, env)
    elif value['phase'] == 'validation':
        keys = {'planPreparation', 'planObservation', 'c6', 'fullCard'}
        b.need(keys <= set(sources) <= keys | {'priorC6Qualification', 'additiveRound', 'renewalProof'},
               'Validation source roster differs')
        rebuilt = prepare_validation(campaign_raw, *(b.unpack(sources[key]) for key in
            ('planPreparation', 'planObservation', 'c6')), manifest, env,
            prior_c6_qualification=b.unpack(sources['priorC6Qualification']) if 'priorC6Qualification' in sources else None,
            additive_round_raw=b.unpack(sources['additiveRound']) if 'additiveRound' in sources else None,
            credential_renewal_raw=b.unpack(sources['renewalProof']) if 'renewalProof' in sources else None)
    else:
        keys = {'validationPreparation', 'validationObservation'}
        b.need(set(sources) in (keys, keys | {'priorValidationQualification'}), 'Review source roster differs')
        rebuilt = prepare_review(campaign_raw, b.unpack(sources['validationPreparation']),
                                 b.unpack(sources['validationObservation']), manifest, env,
                                 prior_validation_qualification=b.unpack(sources['priorValidationQualification'])
                                     if 'priorValidationQualification' in sources else None)
    b.need(rebuilt == value, 'Prepared phase differs from exact native evidence and current host bindings')
    b.no_authority_flags(value)
    return value

def checked_observation(prepared, observed, env, *, terminal=True):
    if prepared['phase'] == 'plan':
        if 'controlProof' in prepared.get('sources', {}):
            env['controlAddendum'].bind_control_plan(prepared, observed, env)
            return observed
        archived.c6_bindings(prepared, observed, env['campaign'])
        return observed
    env['contract'].observation_events(prepared, observed, terminal=terminal)
    expected = {'schema': 'sol-native-recovery-observation-provenance-r15',
                'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
                'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
                'campaign': prepared['campaign'], **b.checkpoint_lineage(prepared),
                'oldPlanC6ValidationRelabeled': False,
                'nativeInputSubmittedByObserver': False}
    b.need(observed.get('r15Provenance') == expected
           and observed['nativeInputSubmitted'] is False
           and observed['executionAuthorityCreated'] is False
           and observed['requestSHA256'] == prepared['request']['sha256']
           and b.digest(observed['attemptSHA256']), 'Actual R15 observer provenance differs')
    guard = observed['guard']
    b.need(guard['schema'] == 'sol-native-recovery-guard-r15'
           and guard['executionHost'] == prepared['executionHost']
           and guard['sourceManifestSHA256'] == prepared['sourceManifestSHA256']
           and guard['baselinePrefix'] == prepared['sharedSealedAncestor']
           and b.checkpoint_lineage(guard) == b.checkpoint_lineage(prepared)
           and guard['credentialCurrent']['gateSHA256'] == prepared['transportPins']['coldGateSHA256'],
           'Current observer guard differs')
    renewal = prepared['state'].get('credentialRenewal')
    live_renewal = guard.get('credentialEvidence', {}).get('renewal')
    if renewal is not None:
        b.need(live_renewal == dict(renewal, executionHost=prepared['executionHost'],
                   originalColdGateSHA256=prepared['transportPins']['coldGateSHA256']),
               'Observed credential differs from the exact prepared renewal')
    else:
        b.need(live_renewal is None, 'Historical or unrenewed phase cannot claim a renewal')
    prefix = observed['eventPrefix']
    b.need(type(prefix['throughSequence']) is int and prefix['throughSequence'] == observed['parentHead']
           and type(prefix['eventCount']) is int and prefix['eventCount'] == observed['parentHead'] + 1
           and b.digest(prefix['rawEventsSHA256']) and b.digest(prefix['lastSealHash']),
           'Current complete native event/seal prefix required')
    if observed['events']:
        b.need(prefix['lastEventID'] == observed['events'][-1]['id'], 'Observed terminal event and prefix differ')
    return observed


def authority(campaign_raw, prepared_raw, observed_raw, manifest, env):
    prepared = validate_preparation(campaign_raw, b.parsed(prepared_raw), manifest, env)
    b.need(prepared['phase'] == 'review', 'Only an actual R15 review can be exported')
    observed = b.parsed(observed_raw)
    checked_observation(prepared, observed, env)
    result = env['contract'].bind_review(prepared, observed)
    b.need(result['review'] is None or result['review']['id'] != additive.CLOSED_APPROVE,
           'Archived APPROVE cannot establish successor authority')
    bound = campaign(campaign_raw, env)
    validation_raw = b.unpack(prepared['sources']['validationPreparation'])
    validation = b.parsed(validation_raw)
    plan_raw = b.unpack(validation['sources']['planPreparation'])
    plan_observed_raw = b.unpack(validation['sources']['planObservation'])
    plan = b.parsed(plan_raw); plan_observed = b.parsed(plan_observed_raw)
    bindings = (env['controlAddendum'].bind_control_plan(plan, plan_observed, env)
                if 'controlAddendum' in prepared['state'] else env['contract'].bind_plan(plan, plan_observed))
    valid = env['contract'].bind_validation(validation,
        b.parsed(b.unpack(prepared['sources']['validationObservation'])),
        env['nativeModules']['generate_native_finish_v11'].CHECKS)
    return {'schema': b.AUTHORITY_SCHEMA, 'sourceManifestSHA256': manifest,
        'qualifiedDependencies': dict(env['dependencyPins']),
        'executionHost': prepared['executionHost'], 'checkpointSourceHost': dict(b.SOURCE_HOST),
        'historicalNativeProofHost': dict(b.SOURCE_HOST), 'transportPins': prepared['transportPins'],
        'campaign': bound['descriptor'], 'historyProof': bound['history']['proof'],
        'restorationProof': bound['restoration'], 'coldProof': bound['cold'],
        'state': prepared['state'], 'stateSHA256': b.sha(b.encoded(prepared['state'])),
        'bindings': dict(bindings, **valid['bindings']), 'activeReview': prepared['activeReview'],
        'c2Qualification': prepared['c2Qualification'], 'result': result,
        'readyForPresentation': result['state'] == 'actual-approve',
        'parentTerminalSequence': observed['parentHead'],
        'parentNativeStopSequence': observed['events'][-3 if b.completed_terminal_compaction(observed['events']) else -1]['seq'],
        'validationSourceManifestSHA256': validation['sourceManifestSHA256'],
        'priorValidationSourceQualification': prepared.get('priorValidationSourceQualification'),
        'sources': {'campaign': b.asset(campaign_raw), 'reviewPreparation': b.asset(prepared_raw),
                    'reviewObservation': b.asset(observed_raw)},
        'rawInputSHA256': {'plan': b.sha(b.encoded(plan['input'])),
            'validation': b.sha(b.encoded(validation['input'])), 'review': b.sha(b.encoded(prepared['input'])),
            'workerIntent': env['contract'].INTENT_SHA, 'taskIntent': env['contract'].TASK_INTENT,
            'frozenN': env['contract'].FIXED_ASSETS['frozenN']},
        'historicalFixFirstSHA256': b.FIX_FIRST_SHA256,
        'planCurrentOrigin': dict(prepared['state']['planCurrentOrigin']),
        **b.checkpoint_lineage(bound['restoration']),
        'closedExecutorRound': bound['restoration']['closedExecutorRound'],
        'c6ValidationReviewHost': prepared['executionHost'],
        'archivedPlanReceiptSHA256': archived.PINS['receipt'],
        'archivedObserverStderrSHA256': archived.PINS['observerStderr'],
        'historicalR14PlanC6ValidationReusedAsCurrent': False,
        'ownerConsentCreated': False, 'executionAuthorityCreated': False, 'taskCreated': False}

def check_authority(value, manifest, env):
    b.need(value.get('schema') == b.AUTHORITY_SCHEMA
           and set(value.get('sources', {})) == {'campaign', 'reviewPreparation', 'reviewObservation'},
           'Complete actual R15 authority export required')
    raw = {key: b.unpack(asset) for key, asset in value['sources'].items()}
    b.need(value == authority(raw['campaign'], raw['reviewPreparation'], raw['reviewObservation'], manifest, env),
           'Authority differs from actual current native records and preserved history')
    return value
