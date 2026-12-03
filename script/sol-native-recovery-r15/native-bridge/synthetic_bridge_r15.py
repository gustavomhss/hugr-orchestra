"""Explicit synthetic cross-component evidence. No live credential, provider, process or native input."""
import ast
import builtins
import contextlib
import copy
import json
from pathlib import Path
import sys
import types
from unittest import mock

import native_bridge_r15 as entry

HERE = Path(__file__).resolve().parent

def bootstrap_for_tests():
    root = HERE.parent; shared = root / 'shared'
    raw = (HERE / 'source-manifest.json').read_bytes()
    return entry.bootstrap(HERE, entry.sha(raw), restorer_directory=root / 'restore',
        credentials_directory=root / 'credentials', native_directory=shared / 'native-round-r14-r6',
        historical_handoff_directory=shared / 'handoff-r13-r3', handoff_directory=shared / 'handoff-r14-r5',
        legacy_directory=shared / 'restorer-r13')

def isolated(name, raw, path, imports):
    module = types.ModuleType(name); module.__file__ = str(path)
    original = builtins.__import__
    def importing(key, globals=None, locals=None, fromlist=(), level=0):
        if level == 0 and key in imports:
            return imports[key]
        return original(key, globals, locals, fromlist, level)
    module.__dict__['__builtins__'] = dict(vars(builtins), __import__=importing)
    exec(compile(raw, str(path), 'exec'), module.__dict__)
    return module

class BridgeFixture:
    """Uses actual source loaders, restore/COLD validators, native binders and C6 validators."""
    def __init__(self, env):
        self.env = env; self.b = b = env['common']; self.p = p = env['prepare']
        self.manifest = env['manifestSHA256']; self.stack = contextlib.ExitStack()
        cold_path = env['directories']['credentials'] / 'synthetic_credentials_r15.py'
        cold_module = isolated('r15_cross_cold_fixture', cold_path.read_bytes(), cold_path,
                              {'credentials_r15': env['credentials'], 'credential_cold_r15': env['credentialsEntry']})
        self.cold_fixture = cold_module.CredentialFixture(); self.stack.callback(self.cold_fixture.close)
        restore_path = env['directories']['restorer'] / 'test_restore_r15.py'
        restore_imports = {'restore_r15': env['restorationContract']}
        for name in ('filesystem_r15', 'driver_r15', 'prepare_binding_r15'):
            restore_imports[name] = isolated('r15_cross_' + name, env['external']['restorer'][2][name + '.py'],
                env['directories']['restorer'] / (name + '.py'), restore_imports)
        # The sibling restore fixture deliberately uses minimal credential rows. Supply the complete
        # public synthetic rows before its real build/hash/validate calls; no production guard is mocked.
        restore_tree = ast.parse(restore_path.read_bytes())
        replacements = []
        class Rows(ast.NodeTransformer):
            def visit_Dict(self, node):
                self.generic_visit(node)
                for index, key in enumerate(node.keys):
                    if isinstance(key, ast.Constant) and key.value == 'credentials' and isinstance(node.values[index], ast.ListComp):
                        replacements.append(True)
                        node.values[index] = ast.parse(repr(copy.deepcopy(self.cold_fixture.rows)), mode='eval').body
                return node
        # Bind fixture data explicitly on the transformer instance rather than changing any sibling globals.
        transformer = Rows(); transformer.cold_fixture = self.cold_fixture
        restore_tree = transformer.visit(restore_tree)
        if len(replacements) != 1:
            raise ValueError('One public synthetic restore credential roster required')
        restore_tests = isolated('r15_cross_restore_fixture', ast.unparse(restore_tree).encode(), restore_path, restore_imports)
        self.restore_tests = restore_tests
        self.restore_fixture = self.stack.enter_context(restore_tests.fixture(contract=env['restorationContract']))
        self.restoration_bundle = copy.deepcopy(self.restore_fixture.bundle)
        self.restoration_proof = env['restore'].validate_bundle(self.restoration_bundle)
        self.stack.enter_context(mock.patch.dict(env['credentials'].CHECKPOINT,
            {key: self.restoration_proof['checkpoint'][key] for key in env['credentials'].CHECKPOINT}, clear=True))
        self.cold_fixture.rebind_restoration(self.restoration_proof, self.restore_fixture.inventory_raw)
        self.cold_bundle = self.cold_fixture.bundle
        self.current_credential = self.cold_fixture.current()
        # Run the real cross-component validators; only fixed synthetic data oracles are scoped below.
        self.cold_proof = env['credentials'].validate_bundle(self.cold_bundle, self.restoration_proof,
            source_manifest_sha=env['dependencyPins']['credentials'], qualifier=env['qualifier'])
        directory = env['directories']['handoff']
        old_entry = entry.load('r15_fixture_historical_handoff_entry', env['handoffFiles']['handoff_r14.py'],
                               directory / 'handoff_r14.py')
        files, own = old_entry.bootstrap(directory, env['dependencyPins']['handoffR14'])
        modules = own['handoff_source_r13'].load_qualified(files, directory)
        fixture_source = files['synthetic_handoff_r14.py'].decode()
        old = '        self.f = fixture_module.Fixture(self.modules, q)'
        if fixture_source.count(old) != 1:
            raise ValueError('Qualified historical fixture host anchor changed')
        fixture_source = fixture_source.replace(old,
            '        fixture_module.HOST = ' + repr(dict(b.SOURCE_HOST)) + '\n' + old, 1)
        imports = {name: own[name] for name in ('handoff_authority_r14', 'handoff_prepare_r13', 'handoff_source_r13')}
        history_module = isolated('r15_cross_historical_fixture', fixture_source.encode(),
                                  directory / 'synthetic_handoff_r14.py', imports)
        self.historical = history_module.HandoffFixture(files, modules, env['dependencyPins']['handoffR14'],
                                                        b.sha(files['handoff_r14.py']), own)
        self.stack.callback(self.historical.close)
        h = self.historical
        env.update(historicalContract=h.c, historicalPrepare=h.p, validationEnvelope=h.envelope,
                   nativeModules=h.modules, modules=h.modules, qualifier=h.qualifier)
        self.raws = h.f.raws
        self.actual_plan_raw = b.unpack(h.reconciliation_bundle['actualInput'])
        synthetic_pins = {
            'VALIDATION_PREPARATION_SHA256': b.sha(b.encoded(h.f.validation)),
            'VALIDATION_RECORD_ID': h.validation_envelope_bundle and h.envelope.VALIDATION_ID,
            'WORK_CARD_SHA256': h.f.validation['state']['workCardHash'],
            'ACTUAL_PLAN_INPUT_SHA256': b.sha(self.actual_plan_raw),
            'SOURCE_INVENTORY_SHA256': self.restoration_proof['transportPins']['sourceDatabaseInventorySHA256'],
            'SOURCE_FACTS_SHA256': self.restoration_proof['transportPins']['nativeBoundaryFactsSHA256'],
            'FIX_FIRST_SHA256': h.c.FIXED_ASSETS['fixFirst']}
        for name, value in synthetic_pins.items():
            self.stack.enter_context(mock.patch.object(b, name, value))
        self.stack.enter_context(mock.patch.dict(b.NATIVE_QUALIFICATION, {
            'runID': 991001, 'jobID': 991002, 'attempt': 1, 'sourceCommit': 'a' * 40, 'testsRun': 26}, clear=True))
        self.history_bundle = {'schema': 'sol-native-review-bridge-history-r15',
            'validationPreparation': b.asset(b.encoded(h.f.validation)),
            'validationEnvelope': b.asset(b.encoded(h.validation_envelope_bundle)),
            'nativeQualification': h.qualification()}
        self.campaign_bundle = {'schema': 'sol-native-recovery-campaign-r15',
            'history': b.asset(b.encoded(self.history_bundle)), 'actualPlanInput': b.asset(self.actual_plan_raw),
            'restoration': b.asset(b.encoded(self.restoration_bundle)), 'cold': b.asset(b.encoded(self.cold_bundle))}
        self.campaign_raw = b.encoded(self.campaign_bundle)
        self.campaign = p.campaign(self.campaign_raw, env); env['campaign'] = self.campaign
        composition = isolated('r15_cross_composition', env['files']['bridge_composition_r15.py'],
                              HERE / 'bridge_composition_r15.py', {'bridge_common_r15': b})
        env['contract'] = self.c = composition.contract(env)
        env['documents'] = composition.documents(env, self.c)
        facade = types.SimpleNamespace(documentary_plan=lambda plan, actual_env: p.documentary_plan(plan, actual_env),
            check_c6=lambda report, plan, observed, modules: p.check_c6(report, plan, observed, modules, env),
            plan_of=p.plan_of)
        env['engine'] = composition.engine(env, self.c, facade, env['guard'])
        self.plan = p.prepare_plan(self.campaign_raw, self.manifest, env)
        self.attempts = {}
        # Reuse only the old public fixture generators, with explicit synthetic sequence remapping.
        # No production predicate is changed or mocked by this fixture adaptation.
        source = ast.parse(env['nativeFiles']['historical-r4/synthetic_round_fixture.py'].decode())
        selected = next(node for node in source.body if isinstance(node, ast.ClassDef) and node.name == 'Fixture')
        names = {'make_plan_observation', 'make_c6', 'make_validation_observation', 'make_review_observation'}
        class Shift(ast.NodeTransformer):
            def visit_Constant(self, node):
                if type(node.value) is int and 7597 <= node.value <= 7609:
                    return ast.copy_location(ast.Constant(node.value + b.BASELINE - 7596), node)
                return node
        nodes = [Shift().visit(copy.deepcopy(node)) for node in selected.body
                 if isinstance(node, ast.FunctionDef) and node.name in names]
        template_c = types.SimpleNamespace(**vars(self.c))
        template_c.c2_materials = lambda plan: self.c.c2_materials(p.documentary_plan(plan, env))
        space = {'copy': copy, 'json': json, 'c': template_c, 'HOST': self.plan['executionHost'],
                 'MANIFEST': self.manifest, 'event': self.event, 'observation': self.observation}
        for node in nodes:
            if node.name == 'make_validation_observation':
                text = ast.unparse(node).replace("'4' * 64", "'9' * 64")
                node = ast.parse(text).body[0]
            if node.name == 'make_review_observation':
                text = ast.unparse(node).replace("'8' * 64", "'a' * 64")
                node = ast.parse(text).body[0]
            exec(compile(ast.fix_missing_locations(ast.Module(body=[node], type_ignores=[])),
                         '<qualified-public-fixture-generator>', 'exec'), space)
        self.template = types.SimpleNamespace(modules=env['nativeModules'], plan=self.plan, c2=self.plan['c2Qualification'])
        self.plan_observation = space['make_plan_observation'](self.template)
        self.add_attempt('plan', self.plan, self.plan_observation)
        self.template.plan_observation = self.plan_observation
        self.c6 = space['make_c6'](self.template)
        self.complete_c6()
        self.validation = p.prepare_validation(self.campaign_raw, b.encoded(self.plan),
            b.encoded(self.plan_observation), b.encoded(self.c6), self.manifest, env)
        self.template.validation = self.validation
        self.validation_observation = space['make_validation_observation'](self.template)
        record = self.validation_observation['events'][1]
        record['data'].pop('id')
        record['data'].update(projectID=b.PROJECT, actor={'synthetic': True}, grantHash='a' * 64,
            rosterHash='b' * 64, routedMemberID='backend', validatorID='maestro', validatorVersion=b.METHOD)
        self.add_attempt('validation', self.validation, self.validation_observation)
        self.review = p.prepare_review(self.campaign_raw, b.encoded(self.validation),
                                      b.encoded(self.validation_observation), self.manifest, env)
        self.template.review = self.review
        self.review_observation = space['make_review_observation'](self.template)
        self.review_observation['events'][1]['data']['projectID'] = b.PROJECT
        self.add_attempt('review', self.review, self.review_observation)
        self.authority = p.authority(self.campaign_raw, b.encoded(self.review),
                                    b.encoded(self.review_observation), self.manifest, env)

    @staticmethod
    def event(seq, kind, data, identity=None):
        return {'id': identity or 'evt_synthetic_r15_' + str(seq), 'seq': seq, 'type': kind, 'data': data}

    def observation(self, prepared, events):
        return {'schema': 'sol-native-c2-round-observation-r14', 'phase': prepared['phase'],
            'executionHost': prepared['executionHost'], 'sourceManifestSHA256': self.manifest,
            'preparationSHA256': self.b.sha(self.b.encoded(prepared)), 'parentHead': events[-1]['seq'],
            'events': events, 'active': {}, 'pendingInputs': 0}

    def guard_value(self, prepared):
        return {'schema': 'sol-native-recovery-guard-r15', 'executionHost': prepared['executionHost'],
            'checkpointSourceHost': dict(self.b.SOURCE_HOST), 'historicalNativeProofHost': dict(self.b.SOURCE_HOST),
            'sourceManifestSHA256': self.manifest, 'parentHead': prepared['expectedSequence'],
            'baselinePrefix': {'throughSequence': self.b.BASELINE, 'eventCount': self.b.BASELINE + 1,
                'lastEventID': 'evt_synthetic_source_stop', 'lastSealHash': 'a' * 64, 'rawEventsSHA256': 'b' * 64},
            'credentialCurrent': copy.deepcopy(self.current_credential), 'currentRestoration': {'proof': self.restoration_proof},
            'active': {}, 'pendingInputs': 0, 'nativeInputSubmitted': False, 'executionAuthorityCreated': False}

    def add_attempt(self, phase, prepared, observed):
        b = self.b; before = self.guard_value(prepared)
        attempt = {'schema': 'sol-native-recovery-attempt-r15', 'phase': phase, 'state': 'attempted',
            'executionHost': prepared['executionHost'], 'sourceManifestSHA256': self.manifest,
            'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
            'campaignSHA256': prepared['campaign']['sha256'], 'beforeSequence': prepared['expectedSequence'],
            'preparationSHA256': b.sha(b.encoded(prepared)), 'requestSHA256': prepared['request']['sha256'],
            'inputSHA256': b.sha(b.encoded(prepared['input'])), 'inspectionSHA256': 'c' * 64,
            'baselinePrefix': before['baselinePrefix'], 'before': before,
            'automaticRetryAllowed': False, 'executionAuthorityCreated': False}
        self.attempts[phase] = b.asset(b.encoded(attempt))
        observed.update(requestSHA256=attempt['requestSHA256'], attemptSHA256=self.attempts[phase]['sha256'],
            guard=before, nativeInputSubmitted=False, executionAuthorityCreated=False,
            r15Provenance=self.env['runtime'].provenance(prepared),
            eventPrefix={'throughSequence': observed['parentHead'], 'eventCount': observed['parentHead'] + 1,
                         'lastEventID': observed['events'][-1]['id'], 'lastSealHash': 'd' * 64,
                         'rawEventsSHA256': 'e' * 64})

    def complete_c6(self):
        b = self.b; report = self.c6
        process = {key: self.current_credential['process'][key] for key in self.env['launch'].IDENTITY}
        process['startTimeTicks'] = str(process['startTimeTicks'])
        environment = {'GITHUB_ACTIONS': 'true', 'RUNNER_OS': 'Linux',
            'GITHUB_RUN_ID': str(self.plan['executionHost']['runID']),
            'GITHUB_RUN_ATTEMPT': str(self.plan['executionHost']['attempt'])}
        launch = {'schema': 'sol-c6-launch-environment-r14',
            'derivedFromQualifiedHelperSHA256': '89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55',
            'executionHost': self.plan['executionHost'], 'processBefore': process, 'processAfter': process,
            'environment': environment, 'environmentSHA256': b.sha(self.env['launch'].canonical(environment)),
            'keyFileRead': False, 'nativeInputSubmitted': False}
        report.update(campaign=self.plan['campaign'], checkpointSourceHost=dict(b.SOURCE_HOST),
            historicalNativeProofHost=dict(b.SOURCE_HOST), launchEnvironment=b.asset(b.encoded(launch)),
            launchEnvironmentHelperSHA256=b.C6_ENVIRONMENT_HELPER_SHA256,
            before=self.guard_value(self.plan), after=self.guard_value(self.plan))
        attempt = b.parsed(b.unpack(report['attempt']))
        attempt['launchEnvironmentSHA256'] = report['launchEnvironment']['sha256']
        report['attempt'] = b.asset(b.encoded(attempt))
        stage = b.parsed(b.unpack(report['stage']))
        row = next(row for row in stage['manifest']['files'] if row['file'].endswith('.attempt.json'))
        row.update(sha256=report['attempt']['sha256'], bytes=report['attempt']['bytes'])
        manifest_raw = self.env['nativeModules']['c6_evidence_v5'].encoded(stage['manifest'])
        stage['manifestFile'].update(sha256=b.sha(manifest_raw), bytes=len(manifest_raw))
        report['stage'] = b.asset(self.env['nativeModules']['c6_evidence_v5'].encoded(stage))
        report['bindings']['c6StageManifestSHA256'] = stage['manifestFile']['sha256']

    def close(self):
        self.stack.close()
