"""Synthetic regression of the real historical_evidence stdin and exact qualified binding branch."""
import ast
import copy
import json
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest import mock

import round_contract_r14 as c
import round_guard_r14 as g
import qualified_handoff_loader_r13 as loader
import qualified_qualification_r13 as qualifier
from synthetic_round_fixture import Fixture, HOST


class HistoricalPayloadTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = Path(os.environ['R14_HANDOFF_SOURCE']).resolve()
        cls.files, own = loader.bootstrap(directory, c.DEPENDENCIES['handoff'])
        cls.modules = own['handoff_source_r13'].load_qualified(cls.files, directory)

    def setUp(self):
        self.fixture = Fixture(self.modules, qualifier)
        self.addCleanup(self.fixture.close)
        self.compositions = []

    def isolated_qualified_binding_program(self, modules, host, historical_state, include_c6, mutation):
        # Extract the complete real identity branch after the exact qualified adaptation.
        # No identity predicate is rewritten or replaced by a mocked boolean.
        self.assertTrue(include_c6)
        self.assertEqual(host, HOST)
        self.assertEqual(historical_state, json.loads(self.fixture.raws['originalState']))
        self.compositions.append(copy.deepcopy(historical_state))
        adapted = modules['qualified_adapt_delta'].adapt_delta(modules['runtime_delta_v10'].REMOTE_RUNTIME_DELTA)
        functions = [n for n in ast.parse(adapted).body
                     if isinstance(n, ast.FunctionDef) and n.name == 'runtime_delta_readback']
        self.assertEqual(len(functions), 1)
        guards = [n for n in functions[0].body if isinstance(n, ast.If)
                  and ast.unparse(n.test) == "'payload' in globals()"]
        self.assertEqual(len(guards), 1)
        identities = ast.literal_eval(guards[0].body[0].iter)
        self.assertEqual(identities, (('runID', 'hostRun'), ('jobID', 'hostJob'), ('attempt', 'hostAttempt'),
                                    ('sessionID', 'sessionID'), ('projectID', 'projectID'),
                                    ('runtimeRevision', 'runtimeRevision')))
        selected = ast.parse("def runtime_delta_readback(evidence):\n"
                             "    stage = evidence['stage']\n"
                             "    return stage['bindings']\n")
        selected.body[0].body.insert(1, copy.deepcopy(guards[0]))
        branch = ast.unparse(ast.fix_missing_locations(selected))
        delta_host = modules['native_recovery_contract_r13'].DELTA_SOURCE_HOST
        bindings = {'hostRun': delta_host['runID'], 'hostJob': delta_host['jobID'],
                    'hostAttempt': delta_host['attempt'], 'sessionID': c.SID,
                    'projectID': c.PROJECT, 'runtimeRevision': c.RUNTIME}
        return (
            'import json, sys\n'
            'payload = json.load(sys.stdin)\n' + mutation +
            '_r11_execution_host = ' + repr(host) + '\n'
            '_r11_source_host = ' + repr(delta_host) + '\n'
            'def need(ok, message):\n'
            '    if not ok: raise ValueError(message)\n' + branch + '\n'
            'def report_readback(state):\n'
            '    bound = runtime_delta_readback(' + repr({'stage': {'bindings': bindings}}) + ')\n'
            "    return {'payload': payload, 'state': state, 'historicalBindings': bound}\n")

    def actual_historical_evidence(self, *, current=False, mutation=''):
        # Only the surrounding filesystem evidence program is replaced by an isolated
        # slice of its exact qualified identity guard. The production function builds
        # its real payload, frames sys.stdin, executes that branch and decodes its output.
        source = SimpleNamespace(evidence_program=lambda modules, host, state, include_c6:
            self.isolated_qualified_binding_program(modules, host, state, include_c6, mutation))
        env = {'modules': self.modules, 'source': source}
        prepared = self.fixture.review if current else self.fixture.plan
        with mock.patch('subprocess.run', side_effect=AssertionError('No process in fixture')), \
             mock.patch('subprocess.check_output', side_effect=AssertionError('No process in fixture')), \
             mock.patch('sqlite3.connect', side_effect=AssertionError('No native database in fixture')), \
             mock.patch('urllib.request.urlopen', side_effect=AssertionError('No network in fixture')):
            return g.historical_evidence(prepared, env, current=current)

    def test_real_historical_payload_binds_project_and_separate_current_host(self):
        for current in (False, True):
            with self.subTest(current=current):
                result = self.actual_historical_evidence(current=current)
                value = result['readback']
                self.assertEqual(value['payload']['projectID'], c.PROJECT)
                self.assertEqual(value['payload']['sessionID'], c.SID)
                self.assertEqual(value['payload']['runtimeRevision'], c.RUNTIME)
                self.assertEqual({k: value['payload'][k] for k in ('runID', 'jobID', 'attempt')},
                                 {k: HOST[k] for k in ('runID', 'jobID', 'attempt')})
                self.assertNotEqual(value['payload']['runID'], value['historicalBindings']['hostRun'])
                self.assertEqual(value['state'], self.fixture.review['state'] if current
                                 else json.loads(self.fixture.raws['originalState']))
                self.assertFalse(result['historicalEvidenceRelabeled'])
        self.assertEqual(len(self.compositions), 2)

    def test_exact_qualified_binding_branch_rejects_absent_project(self):
        with self.assertRaisesRegex(ValueError, 'native runtime/session/project binding differs'):
            self.actual_historical_evidence(mutation="payload.pop('projectID', None)\n")

    def test_exact_qualified_binding_branch_rejects_foreign_project(self):
        with self.assertRaisesRegex(ValueError, 'native runtime/session/project binding differs'):
            self.actual_historical_evidence(mutation="payload['projectID'] = 'f' * 40\n")
