"""Pure identity checks; hosted CI runs the complete native qualification."""
import copy
import unittest
from pathlib import Path

import bridge_control_addendum_r15 as control

import bridge_common_r15 as b
import mac_control_r15 as mac


class MacControlPrefixTests(unittest.TestCase):
    def setUp(self):
        self.original = {'throughSequence': 7756, 'eventCount': 7757, 'lastEventID': 'old',
                         'lastSealHash': 'a' * 64, 'rawEventsSHA256': 'b' * 64}
        self.baseline = {'throughSequence': 8186, 'eventCount': 8187, 'lastEventID': 'actual-boundary',
                         'lastSealHash': 'e58c35d5a6eef7c34d952a241688700b289518b32661b37c97c75594356c9a40',
                         'rawEventsSHA256': '8ea0cb66a1577281d49d4414a0a50777a312e20fffeef65cc4adbffc04c460fc'}
        self.history = {'campaign': {'restoration': {'sharedSealedAncestor': self.original}}}
        self.binding = {'preservedPrefixes': [dict(aggregateID=b.SID, **self.original),
                                               dict(aggregateID=b.SID, **self.baseline)]}

    def test_exact_old_and_mac_prefixes_are_distinct(self):
        mac.check_prefixes(self.original, self.baseline, self.binding, self.history)
        changed = dict(self.baseline, rawEventsSHA256='c' * 64)
        with self.assertRaises(ValueError):
            mac.check_prefixes(self.original, changed, self.binding, self.history)
        with self.assertRaises(ValueError):
            mac.check_prefixes(self.original, self.original, self.binding, self.history)

    def test_missing_or_relabelled_mac_prefix_is_rejected(self):
        binding = copy.deepcopy(self.binding)
        binding['preservedPrefixes'].pop()
        with self.assertRaises(ValueError):
            mac.check_prefixes(self.original, self.baseline, binding, self.history)
        binding = copy.deepcopy(self.binding)
        binding['preservedPrefixes'][1]['aggregateID'] = 'other-session'
        with self.assertRaises(ValueError):
            mac.check_prefixes(self.original, self.baseline, binding, self.history)

    def test_different_proof_schema_cannot_fall_through(self):
        with self.assertRaises(ValueError):
            mac.check(b.encoded({'schema': 'unrelated'}), {})


class RuntimeQualificationTests(unittest.TestCase):
    def setUp(self):
        self.host = {'kind': 'mac-local', 'bootID': '00000000-0000-0000-0000-000000000001',
                     'hostname': 'mac', 'operatorUID': 501, 'runtimePID': 52909, 'runtimeStartedAt': 'actual-ps',
                     'runtimeRoot': '/Users/owner/runtime', 'profileRoot': '/Users/owner/profile',
                     'caseWorktree': '/Users/owner/case',
                     'runtimeCommit': 'f' * 40, 'runtimeTree': 'a' * 40}
        self.host['hostID'] = mac.digest(self.host)
        self.run = {'id': 12345, 'run_attempt': 1, 'head_sha': self.host['runtimeCommit'],
                    'head_branch': 'sol-mac-native', 'event': 'push', 'path': '.github/workflows/sol-mac-source.yml',
                    'repository': {'id': 1405035578}, 'status': 'completed', 'conclusion': 'success'}
        names = ('Typecheck Core', 'Typecheck Maestro coordination', 'Run Core workflow and execution fixtures',
                 'Run Maestro workflow and package fixtures')
        self.job = {'id': 67890, 'name': 'qualify-mac-runtime-contracts', 'run_id': self.run['id'],
                    'run_attempt': 1, 'head_sha': self.run['head_sha'], 'status': 'completed',
                    'conclusion': 'success', 'labels': ['ubuntu-24.04'],
                    'steps': [{'name': name, 'status': 'completed', 'conclusion': 'success'} for name in names]}

    def proof(self, run, job):
        return b.encoded({'schema': 'sol-mac-runtime-qualification-r15-v1', 'run': b.asset(b.encoded(run)),
                          'jobs': b.asset(b.encoded({'jobs': [job]})), 'log': b.asset(b'actual retained test log\n')})

    def test_exact_separate_runtime_job(self):
        checked = mac.check_runtime_qualification(self.proof(self.run, self.job), self.host)
        self.assertEqual(checked['sourceCommit'], self.host['runtimeCommit'])
        self.assertEqual(checked['jobID'], self.job['id'])

    def test_helper_and_runtime_require_the_same_qualified_source(self):
        qualification = {'sourceCommit': self.host['runtimeCommit'], 'sourceManifestSHA256': 'd' * 64}
        reference = {'sourceManifestSHA256': 'd' * 64}
        env = {'manifestSHA256': 'd' * 64}
        value = mac.check_source_runtime_binding(qualification, reference, env, self.host)
        self.assertEqual(value['helperSourceCommit'], value['runtimeSourceCommit'])
        with self.assertRaises(ValueError):
            mac.check_source_runtime_binding(qualification, dict(reference, sourceManifestSHA256='e' * 64), env, self.host)
        with self.assertRaises(ValueError):
            mac.check_source_runtime_binding(qualification, reference, env, dict(self.host, runtimeCommit='e' * 40))

    def test_manifest_pins_separately_qualified_application_runtime(self):
        qualification = {'sourceCommit': 'b' * 40, 'sourceManifestSHA256': 'd' * 64}
        reference = {'sourceManifestSHA256': 'd' * 64}
        env = {'manifestSHA256': 'd' * 64, 'manifest': {'macRuntimeSourceCommit': self.host['runtimeCommit']}}
        mac.check_source_runtime_binding(qualification, reference, env, self.host)
        with self.assertRaises(ValueError):
            mac.check_source_runtime_binding(qualification, reference, env, dict(self.host, runtimeCommit='c' * 40))

    def test_rejects_branch_source_job_and_step_failures(self):
        changed_run = [dict(self.run, head_branch='mac-tail-fix'), dict(self.run, head_sha='b' * 40)]
        for run in changed_run:
            with self.subTest(run=run), self.assertRaises(ValueError):
                mac.check_runtime_qualification(self.proof(run, self.job), self.host)
        changed = [dict(self.job, id=0), dict(self.job, conclusion='failure'), dict(self.job, run_attempt=2)]
        failed_step = copy.deepcopy(self.job)
        failed_step['steps'][0]['conclusion'] = 'failure'
        changed.append(failed_step)
        for job in changed:
            with self.subTest(job=job), self.assertRaises(ValueError):
                mac.check_runtime_qualification(self.proof(self.run, job), self.host)


class QualifierBranchTests(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).parents[1] / 'shared/native-round-r14-r6/qualified_qualification_r13.py'
        self.raw = root.read_bytes()
        self.base = {'nativeFiles': {'qualified_qualification_r13.py': self.raw},
                     'manifest': {'controlAddendumSourceManifestSHA256': 'a' * 64}}
        class V:
            @staticmethod
            def need(ok, message):
                if not ok:
                    raise ValueError(message)
            @staticmethod
            def digest(value):
                return isinstance(value, str) and len(value) == 64
            @staticmethod
            def oid(value):
                return isinstance(value, str) and len(value) == 40
            @staticmethod
            def relative_path(value):
                if value != 'module.py':
                    raise ValueError('path differs')
        self.verifier = V
        class E:
            branch = ''
            def hash(self, name):
                return 'a' * 64
            def json(self, name):
                if name == 'manifest':
                    return {'files': [{'path': 'module.py', 'bytes': 1, 'sha256': 'a' * 64}]}
                if name == 'roster':
                    return {}
                if name == 'run':
                    return {'status': 'completed', 'conclusion': 'success', 'path': 'workflow',
                            'head_branch': self.branch, 'repository': {'full_name': 'gustavomhss/hugr-orchestra'},
                            'id': 1, 'run_attempt': 1, 'head_sha': 'a' * 40}
                if name == 'jobs':
                    return {'jobs': []}
                raise ValueError('unexpected evidence')
        self.evidence = E()
        self.refs = {'manifest': 'manifest', 'roster': 'roster', 'run': 'run', 'jobs': 'jobs', 'jobID': 42}
        self.policy = {'manifest': 'a' * 64, 'tests': 1, 'modules': {}, 'workflow': 'workflow'}

    def check_branch(self, module, branch, message):
        self.evidence.branch = branch
        with self.assertRaisesRegex(ValueError, message):
            module.check(self.verifier, self.refs, self.evidence, self.policy, 'qualification')

    def test_mac_manifest_allows_only_pinned_branches_plus_historical_control(self):
        env = copy.deepcopy(self.base)
        env['manifest']['macQualificationBranches'] = ['sol-mac-native', 'mac-tail-fix', 'mac-operator-fix']
        module = control.current_qualifier(env)
        for branch in ('sol-mac-native', 'mac-tail-fix', 'mac-operator-fix', 'sol-control-adendo'):
            self.check_branch(module, branch, 'job identity')
        for branch in ('sol-v11-operators', 'mac-operator-fix-evil', 'main'):
            self.check_branch(module, branch, 'source qualification did not succeed')
        self.assertEqual(set(module.adapterProvenance['allowedBranches']),
                         {'sol-mac-native', 'mac-tail-fix', 'mac-operator-fix', 'sol-control-adendo'})

    def test_legacy_stays_strict_and_extra_manifest_branch_is_rejected(self):
        module = control.current_qualifier(self.base)
        self.check_branch(module, 'sol-control-adendo', 'job identity')
        self.check_branch(module, 'sol-mac-native', 'source qualification did not succeed')
        env = copy.deepcopy(self.base)
        env['manifest']['macQualificationBranches'] = ['sol-mac-native', 'mac-tail-fix', 'mac-operator-fix', 'main']
        with self.assertRaises(ValueError):
            control.current_qualifier(env)


if __name__ == '__main__':
    unittest.main()

class BoundMacEvidenceTests(unittest.TestCase):
    def test_rejects_missing_or_refused_trusted_binding(self):
        value = {'kind':'mac-local','bootID':'00000000-0000-0000-0000-000000000001','hostname':'mac',
                 'operatorUID':501,'runtimePID':42,'runtimeStartedAt':'start','runtimeRoot':'/runtime',
                 'profileRoot':'/profile','caseWorktree':'/case','runtimeCommit':'a'*40,'runtimeTree':'b'*40}
        value['hostID'] = mac.digest(value)
        proof = {'schema':mac.SCHEMA,'executionHost':value,**{name:b.asset(b.encoded({})) for name in mac.ASSETS}}
        with self.assertRaises(ValueError): mac.check(b.encoded(proof),{})
        seen = []
        def refuse(binding_raw, runtime_raw):
            seen.append((binding_raw,runtime_raw))
            raise ValueError('untrusted binding')
        with self.assertRaisesRegex(ValueError,'untrusted binding'):
            mac.check(b.encoded(proof),{'checkMacBoundEvidence':refuse})
        self.assertEqual(seen,[(b.encoded({}),b.encoded({}))])
