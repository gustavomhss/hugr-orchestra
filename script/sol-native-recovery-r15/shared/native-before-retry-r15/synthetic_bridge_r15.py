"""Explicit synthetic cross-component evidence. No live credential, provider, process or native input."""
import ast
import builtins
import contextlib
import copy
import json
from pathlib import Path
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
            '        fixture_module.HOST = ' + repr(dict(b.HISTORICAL_VALIDATION_HOST)) + '\n' + old, 1)
        imports = {name: own[name] for name in ('handoff_authority_r14', 'handoff_prepare_r13', 'handoff_source_r13')}
        history_module = isolated('r15_cross_historical_fixture', fixture_source.encode(),
                                  directory / 'synthetic_handoff_r14.py', imports)
        self.historical = history_module.HandoffFixture(files, modules, env['dependencyPins']['handoffR14'],
                                                        b.sha(files['handoff_r14.py']), own)
        self.stack.callback(self.historical.close)
        h = self.historical
        self.raws = h.f.raws
        self.actual_plan_raw = b.unpack(h.reconciliation_bundle['actualInput'])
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
        self.observer_stderr = b'ValueError: Complete native plan input differs (synthetic observer)\n'
        restorer = env['restorationContract']
        self.archive_assets = self.make_archived_plan(restorer)
        diagnostic = b.parsed(b.unpack(self.archive_assets['diagnostic']))
        archived_rows = {event['id']: event for event in diagnostic['events']}
        record_pins = [dict(row, rawDataSHA256=b.sha(archived_rows[row['id']]['rawData'].encode()))
                       for row in restorer.PLAN_AND_CURRENT]
        self.getter_bundle, getter_pin = self.make_getter_qualification()
        self.stack.enter_context(mock.patch.dict(env['manifest'], {'additiveC2ManifestSHA256': getter_pin}))
        getter = p.additive.check_qualification(self.getter_bundle, env, p.qualified_source)
        prior = {'reviewerSessionID': 'ses_synthetic_refused_review',
                 'recorderRefusalEventID': 'evt_synthetic_recorder_refusal', 'recorderRefusalSequence': 728,
                 'recorderRefusalSHA256': p.additive.PINS['recorderRefusal'],
                 'validationRecordID': p.additive.VALIDATION_ID, 'validationSequence': p.additive.VALIDATION_SEQUENCE,
                 'reviewTerminalSequence': p.additive.HEAD, 'reviewOutcome': 'terminal-without-review-receipt',
                 'evidenceSHA256': 'a' * 64, 'findings': [],
                 'reviewTerminalPrefix': {'throughSequence': p.additive.HEAD, 'eventCount': p.additive.HEAD + 1,
                    'lastEventID': 'evt_synthetic_refused_terminal', 'lastSealHash': 'a' * 64,
                    'rawEventsSHA256': 'b' * 64}}
        closed_state = {'authority': dict(p.additive.CLOSED_AUTHORITY), 'additiveC2': getter, 'priorNativeRound': prior}
        self.additive_evidence = {'schema': p.additive.SUCCESSOR_SCHEMA,
            'previousAuthoritySHA256': closed_state['authority']['sha256'], 'qualification': self.getter_bundle}
        if 'archived7851DocumentarySHA256' in env['manifest']:
            archive = self.make_archived_copy_refusal()
            self.additive_evidence['archived7851'] = b.asset(p.additive.archived_copy_bytes(archive))
            self.stack.enter_context(mock.patch.dict(env['manifest'],
                {'archived7851DocumentarySHA256': self.additive_evidence['archived7851']['sha256']}))
        self.stack.enter_context(mock.patch.multiple(restorer,
            ORIGINAL_OBSERVER_STDERR_SHA256=b.sha(self.observer_stderr), PLAN_AND_CURRENT=record_pins,
            CLOSED_EXECUTOR_STATE=closed_state))
        self.restore_fixture = self.stack.enter_context(restore_tests.fixture(contract=restorer))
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
        env.update(historicalContract=h.c, historicalPrepare=h.p, validationEnvelope=h.envelope,
                   nativeModules=h.modules, modules=h.modules, qualifier=h.qualifier)
        synthetic_pins = {
            'VALIDATION_PREPARATION_SHA256': b.sha(b.encoded(h.f.validation)),
            'VALIDATION_RECORD_ID': h.validation_envelope_bundle and h.envelope.VALIDATION_ID,
            'WORK_CARD_SHA256': h.f.validation['state']['workCardHash'],
            'FIX_FIRST_SHA256': h.c.FIXED_ASSETS['fixFirst']}
        for name, value in synthetic_pins.items():
            self.stack.enter_context(mock.patch.object(b, name, value))
        self.stack.enter_context(mock.patch.dict(b.NATIVE_QUALIFICATION, {
            'runID': 991001, 'jobID': 991002, 'attempt': 1, 'sourceCommit': 'a' * 40, 'testsRun': 26}, clear=True))
        self.history_bundle = {'schema': 'sol-native-review-bridge-history-r15',
            'validationPreparation': b.asset(b.encoded(h.f.validation)),
            'validationEnvelope': b.asset(b.encoded(h.validation_envelope_bundle)),
            'nativeQualification': h.qualification()}
        self.stack.enter_context(mock.patch.dict(p.archived.PINS,
            {name: asset['sha256'] for name, asset in self.archive_assets.items()}, clear=True))
        self.campaign_bundle = {'schema': 'sol-native-recovery-campaign-r15',
            'history': b.asset(b.encoded(self.history_bundle)),
            'archivedPlan': b.asset(b.encoded(self.archive_assets)),
            'restoration': b.asset(b.encoded(self.restoration_bundle)), 'cold': b.asset(b.encoded(self.cold_bundle))}
        self.campaign_raw = b.encoded(self.campaign_bundle)
        self.campaign = p.campaign(self.campaign_raw, env); env['campaign'] = self.campaign
        composition = isolated('r15_cross_composition', env['files']['bridge_composition_r15.py'],
                              HERE / 'bridge_composition_r15.py',
                              {'bridge_common_r15': b, 'bridge_archived_plan_r15': p.archived})
        env['contract'] = self.c = composition.contract(env)
        env['documents'] = composition.documents(env, self.c)
        facade = types.SimpleNamespace(documentary_plan=lambda plan, actual_env: p.documentary_plan(plan, actual_env),
            check_c6=lambda report, plan, observed, modules: p.check_c6(report, plan, observed, modules, env),
            plan_of=p.plan_of, phase_dir=p.phase_dir)
        env['engine'] = composition.engine(env, self.c, facade, env['guard'])
        self.plan = p.prepare_plan(self.campaign_raw, self.manifest, env)
        self.attempts = {}
        # Reuse only the old public fixture generators, with explicit synthetic sequence remapping.
        # No production predicate is changed or mocked by this fixture adaptation.
        source = ast.parse(env['nativeFiles']['historical-r4/synthetic_round_fixture.py'].decode())
        selected = next(node for node in source.body if isinstance(node, ast.ClassDef) and node.name == 'Fixture')
        names = {'make_c6', 'make_validation_observation', 'make_review_observation'}
        sequences = {7597: self.catalog_seq, 7598: self.catalog_seq + 1, 7600: 7734, 7602: b.BASELINE}
        sequences.update({seq: b.BASELINE + seq - 7602 for seq in range(7603, 7610)})

        class Shift(ast.NodeTransformer):
            def visit_Constant(self, node):
                if type(node.value) is int and node.value in sequences:
                    return ast.copy_location(ast.Constant(sequences[node.value]), node)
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
        self.plan_observation = p.archived.observation(self.campaign['archivedPlan'])
        self.template.plan_observation = self.plan_observation
        self.c6 = space['make_c6'](self.template)
        self.complete_c6()
        self.validation = p.prepare_validation(self.campaign_raw, b.encoded(self.plan),
            b.encoded(self.plan_observation), b.encoded(self.c6), self.manifest, env,
            additive_round_raw=b.encoded(self.additive_evidence))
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

    def make_archived_copy_refusal(self):
        b, additive = self.b, self.p.additive
        validated, submitted = 'synthetic exact card\n', 'synthetic copied card\n'
        validation_id, call_id, checkpoint_id = 'evt_synthetic_closed_valid', 'call_synthetic_copy', 'f' * 32
        args = {'validationRecordID': validation_id, 'reviewMethodVersion': 'review-v1',
                'stage': 'plan', 'profile': 'plan', 'tier': 'standard'}

        def row(identity, sequence, event_type, data):
            return [identity, sequence, event_type, json.dumps(dict(data, sessionID=b.SID)), 'a' * 64]

        base = {'callID': call_id, 'assistantMessageID': 'msg_synthetic_copy'}
        evidence = {'validation': row(validation_id, 7768, 'maestro.validation.recorded.3',
                                      {'outcome': 'VALID', 'workCard': validated, 'workCardHash': b.sha(validated.encode())}),
                    'calls': [row('evt_synthetic_copy_call', 7840, 'session.next.tool.called.1',
                        dict(base, timestamp=100, tool='maestro_request_review', input=dict(args, workCard=submitted)))],
                    'failures': [row('evt_synthetic_copy_refusal', 7844, 'session.next.tool.failed.1',
                        dict(base, timestamp=110, error={'message': additive.COPY_REFUSAL}))],
                    'terminal': row('evt_synthetic_copy_stop', 7851, 'session.next.step.ended.2',
                                    {'finish': 'stop', 'timestamp': 120}), 'pendingInputs': 0}
        summary = {'validationEventID': validation_id, 'toolCallID': call_id, 'toolCallSeq': 7840,
                   'receivedNonCardArgs': args, 'workCardIdentical': False,
                   'expectedCardBytes': len(validated.encode()), 'receivedCardBytes': len(submitted.encode()),
                   'expectedCardSHA256': b.sha(validated.encode()), 'receivedCardSHA256': b.sha(submitted.encode()),
                   'pendingInputs': 0, 'terminalHead': 7851}
        values = {'artifactAcquisition': {'runID': b.ARCHIVED_COPY_HOST['runID'], 'jobID': b.ARCHIVED_COPY_HOST['jobID'],
                     'sha256': 'b' * 64, 'bytes': 1000, 'artifactID': 99, 'verified': True},
                  'encryptedCheckpointReceipt': {'checkpointID': checkpoint_id, 'ciphertextBytes': 900,
                      'ciphertextSHA256': 'c' * 64, 'ciphertextReadback': True, 'decryptedReadback': False,
                      'format': 'orchestra-native-checkpoint-v1', 'qualificationReceipt': False},
                  'mismatchSummary': summary, 'rawNativeRecords': evidence}
        return {'schema': additive.ARCHIVED_COPY_SCHEMA, 'executionHost': dict(b.ARCHIVED_COPY_HOST),
                'checkpointID': checkpoint_id, 'parentSessionID': b.SID, 'terminalHead': 7851,
                'historicalOnly': True, 'currentExecutionAuthority': False, 'pendingInputs': 0,
                'reviewChildren': 0, 'reviewReceipts': 0, 'disposition': 'Historical synthetic safety fixture',
                'assets': {key: b.asset(b.encoded(data)) for key, data in values.items()}}

    def make_getter_qualification(self):
        b, module = self.b, self.p.additive
        source = b'def synthetic_fixture(): pass\n'
        source_manifest = {'entrypoint': module.ENTRYPOINT, 'testCount': 6, 'qualificationWorkflow': module.WORKFLOW,
            'frozenSourceManifestSHA256': 'f' * 64,
            'files': [{'path': module.ENTRYPOINT, 'bytes': len(source), 'sha256': b.sha(source)}]}
        manifest_raw = b.encoded(source_manifest); pin = b.sha(manifest_raw)
        metadata = {'schema': 'sol-github-qualification-context-r13', 'runID': 91500, 'jobID': 91501,
                    'attempt': 1, 'headSHA': 'c' * 40, 'workflow': module.WORKFLOW}
        outcome = {'schema': 'sol-c2-typeerror-qualification-results-r15', 'sourceManifestSHA256': pin,
            'frozenSourceManifestSHA256': source_manifest['frozenSourceManifestSHA256'], 'executionContext': metadata,
            'outcome': 'PASS', 'historicalBNExecuted': False, 'liveCandidateClaimed': False,
            'controls': {name: {'oracle': expected[0], 'expectedReturnCode': expected[1], 'subjectSHA256': '1' * 64,
                'evidence': {kind: b.asset(b'synthetic bytes') for kind in ('observation', 'attempt', 'stdout', 'stderr')}}
                for name, expected in module.CONTROLS.items()}}
        readback = b.encoded(outcome)
        run = {'id': 91500, 'run_attempt': 1, 'path': module.WORKFLOW, 'head_sha': metadata['headSHA'],
               'head_branch': 'sol-v11-operators', 'repository': {'full_name': 'gustavomhss/hugr-orchestra'},
               'status': 'completed', 'conclusion': 'success'}
        jobs = {'jobs': [dict(id=91501, run_id=91500, run_attempt=1, head_sha=metadata['headSHA'],
                             status='completed', conclusion='success', labels=['ubuntu-24.04'])]}
        roster = {'schema': 'sol-r13-source-roster', 'status': 'PASS', 'sourceManifestSHA256': pin,
                  'files': source_manifest['files']}
        results = {'schema': 'sol-r13-unittest-results', 'expectedTests': 6, 'discoveredTests': 6, 'testsRun': 6,
                   'successful': True, **{key: [] for key in
                    ('failures', 'errors', 'skipped', 'expectedFailures', 'unexpectedSuccesses')}}
        evidence = {name: b.asset(b.encoded(value)) for name, value in
            (('run', run), ('jobs', jobs), ('roster', roster), ('results', results),
             ('runMetadata', dict(metadata, qualificationResultsSHA256=b.sha(readback))))}
        evidence['log'] = b.asset(b'Ran 6 tests in 0.001s\n\nOK\n')
        return {'manifest': b.asset(manifest_raw), 'source': b.asset(source),
                'qualification': {'jobID': 91501, 'evidence': evidence},
                'reviewerReadback': b.asset(readback)}, pin

    def make_archived_plan(self, restorer):
        b = self.b
        archived = self.p.archived
        origin = dict(b.PLAN_SOURCE_HOST)
        self.catalog_seq = b.CATALOG_BASELINE + 1
        actual = b.parsed(self.actual_plan_raw)
        expected = b.parsed(b.unpack(self.historical.reconciliation_bundle['expectedInput']))
        for value in (actual, expected):
            value['methodVersion'] = b.METHOD
            value['constraints'].append({'source': 'maestro', 'value': 'Synthetic archived work-card scope'})
        self.actual_plan_raw = b.encoded(actual)
        self.expected_plan_raw = b.encoded(expected)
        catalog = self.event(self.catalog_seq, 'session.next.tool.called.1',
            {'tool': 'maestro_workflows', 'callID': 'synthetic_catalog', 'input': {'workflow': actual['workflow']['documentID']}})
        success = self.event(self.catalog_seq + 1, 'session.next.tool.success.1', {'callID': 'synthetic_catalog'})
        call = self.event(7731, 'session.next.tool.called.1',
            {'tool': 'maestro_record_plan_revision', 'input': actual}, archived.PLAN_CALL)
        historical_events = self.historical.f.plan_observation['events']
        native_plan = copy.deepcopy(next(row['data'] for row in historical_events
                                         if row['type'] == 'maestro.plan_revision.recorded.3'))
        native_plan.update(id=b.SOURCE_PLAN_ID, revisionHash=b.SOURCE_PLAN_ID.rsplit('_', 1)[1],
                           methodVersion=actual['methodVersion'], constraints=actual['constraints'])
        revision = self.event(7734, 'maestro.plan_revision.recorded.3', native_plan, b.SOURCE_PLAN_ID)
        native_context = copy.deepcopy(next(row['data'] for row in historical_events
                                            if row['type'] == 'maestro.context.recorded.2'))
        native_context.update(id=b.SOURCE_CONTEXT_ID, planRevisionID=revision['id'],
                              planRevisionHash=native_plan['revisionHash'],
                              contextHash=b.SOURCE_CONTEXT_ID.rsplit('_', 1)[1])
        current = self.event(7747, 'maestro.context.recorded.2', native_context, b.SOURCE_CONTEXT_ID)
        terminal = self.event(b.PLAN_BASELINE, 'session.next.step.ended.2', {'finish': 'stop'}, archived.TERMINAL)
        selected = {event['seq']: event for event in (catalog, success, call, revision, current, terminal)}
        events = [selected.get(seq) or self.event(seq, 'session.next.step.started.1', {})
                  for seq in range(b.CATALOG_BASELINE + 1, b.PLAN_BASELINE + 1)]
        diagnostic = {'executionHost': origin, 'readOnly': True, 'nativeInputSubmittedByReadback': False,
                      'afterSequence': b.CATALOG_BASELINE, 'parentHead': b.PLAN_BASELINE,
                      'events': [{'id': event['id'], 'type': event['type'], 'seq': event['seq'],
                                  'rawData': b.encoded(event['data']).decode()} for event in events]}
        request_digest = b.sha(b.encoded({'syntheticExpectedPlan': expected}))
        preparation = {'executionHost': origin, 'request': {'sha256': request_digest}, 'input': expected}
        admission = {'executionHost': origin, 'httpStatus': 200, 'state': 'admitted',
                     'preparationSHA256': b.sha(b.encoded(preparation)), 'requestSHA256': request_digest,
                     'inputSHA256': b.sha(self.expected_plan_raw)}
        receipt = {'executionHost': origin, 'disposition': 'archived-plan-and-current-reconciled-for-evidence',
                   'nativeInputResubmitted': False, 'nativeRecordsRewritten': False,
                   'currentExecutionAuthorityCreated': False, 'originalObserverVerdict': restorer.ORIGINAL_OBSERVER_VERDICT,
                   'originalExpectedInputSHA256': b.sha(self.expected_plan_raw),
                   'actualNativeInputSHA256': b.sha(self.actual_plan_raw),
                   'planBindings': {'sessionID': b.SID, 'projectID': b.PROJECT, 'runtimeRevision': b.RUNTIME,
                       'hostRun': origin['runID'], 'hostJob': origin['jobID'], 'hostAttempt': origin['attempt'],
                       'planRevisionID': revision['id'], 'revisionHash': revision['data']['revisionHash'],
                       'contextRecordID': current['id'], 'contextHash': current['data']['contextHash'],
                       'catalogAfterSeq': b.CATALOG_BASELINE, 'catalogCallEventID': catalog['id'],
                       'catalogSuccessEventID': success['id'], 'nativePlanSequence': revision['seq'],
                       'nativeContextSequence': current['seq'], 'observedPlanTurnHead': b.PLAN_BASELINE,
                       'reviewerReadableOutputDirectory': b.ROOT + '/data/orchestra/tool-output'}}
        boundary = {'historicalExecutionHost': origin, 'historicalClosedCheckpointID': b.PLAN_CHECKPOINT_ID,
                    'originalFinalCustodyFailureRetained': True, 'reconciliationSHA256': b.sha(b.encoded(receipt)),
                    'terminalPrefix': copy.deepcopy(restorer.SHARED_SEALED_ANCESTOR)}
        return {'observerStderr': b.asset(self.observer_stderr),
                **{name: b.asset(b.encoded(value)) for name, value in
                   (('preparation', preparation), ('admission', admission), ('diagnostic', diagnostic),
                    ('receipt', receipt), ('boundary', boundary))}}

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
            **self.b.checkpoint_lineage(prepared),
            'baselinePrefix': copy.deepcopy(self.restoration_proof['terminalPrefix']),
            'credentialCurrent': copy.deepcopy(self.current_credential), 'currentRestoration': {'proof': self.restoration_proof},
            'active': {}, 'pendingInputs': 0, 'nativeInputSubmitted': False, 'executionAuthorityCreated': False}

    def add_attempt(self, phase, prepared, observed):
        b = self.b; before = self.guard_value(prepared)
        attempt = {'schema': 'sol-native-recovery-attempt-r15', 'phase': phase, 'state': 'attempted',
            'executionHost': prepared['executionHost'], 'sourceManifestSHA256': self.manifest,
            'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
            'campaignSHA256': prepared['campaign']['sha256'], 'beforeSequence': prepared['expectedSequence'],
            **b.checkpoint_lineage(prepared),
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
            historicalNativeProofHost=dict(b.SOURCE_HOST), planCurrentOrigin=dict(b.PLAN_SOURCE_HOST),
            launchEnvironment=b.asset(b.encoded(launch)),
            launchEnvironmentHelperSHA256=b.C6_ENVIRONMENT_HELPER_SHA256,
            before=self.guard_value(self.plan), after=self.guard_value(self.plan), **b.checkpoint_lineage(self.plan))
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
