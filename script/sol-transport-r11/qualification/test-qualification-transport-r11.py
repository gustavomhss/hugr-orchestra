"""Synthetic qualification transport guards. Run only in Linux GitHub Actions."""
import ast
import copy
import hashlib
import importlib.util
import os
from pathlib import Path
import platform
import re
import sys
import tempfile
import types
import unittest
from unittest import mock

P = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("qualification_owner_r11", P / "candidate-c-r11.py")
q = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = q
spec.loader.exec_module(q)

def fixture():
    execution = {"runID":50000000000,"jobID":150000000000,"attempt":1,
                 "workflowSource":"a"*40,"branch":"sol-v10-transport"}
    host = {key:execution[key] for key in ("runID","jobID","attempt")}
    host["runtimeRevision"] = q.RUNTIME
    args = types.SimpleNamespace(run=execution["runID"],job=execution["jobID"],attempt=1,
                                 workflow_source=execution["workflowSource"],branch=execution["branch"])
    ctx = types.SimpleNamespace(execution_host=copy.deepcopy(execution),host=copy.deepcopy(host))
    tree = "b"*40
    held = {"host":copy.deepcopy(host),"artifact":{"baseSHA":q.CASE,"headSHA":tree,
            "worktree":"/home/runner/work/hugr-orchestra/hugr-orchestra"},
            "hold":{"id":"fixture-current-hold","type":"maestro.task.workflow_review_held.3",
                    "data":{"target":{"resultTree":tree},"challenge":"c"*32}}}
    return args,ctx,tree,held

class CurrentTransportGuards(unittest.TestCase):
    def test_actual_verified_host_and_exact_agreed_branch(self):
        args,ctx,tree,held = fixture()
        self.assertEqual(q.current_host(args,ctx),ctx.host)
        self.assertEqual(q.BRANCH,"sol-v10-transport")
    def test_wrong_actual_coordinates_or_workflow_source_refused(self):
        for name,value in (("run",1),("job",2),("attempt",2),("workflow_source","f"*40),("branch","sol-r11-transport")):
            args,ctx,tree,held = fixture()
            setattr(args,name,value)
            with self.subTest(name=name):
                with self.assertRaises(SystemExit):q.current_host(args,ctx)
    def test_missing_positive_coordinate_or_wrong_runtime_refused(self):
        args,ctx,tree,held = fixture()
        args.run = True
        with self.assertRaises(SystemExit):q.current_host(args,ctx)
        args,ctx,tree,held = fixture()
        ctx.host["runtimeRevision"] = "0"*40
        with self.assertRaises(SystemExit):q.current_host(args,ctx)
    def test_old_source_host_cannot_become_current_host(self):
        args,ctx,tree,held = fixture()
        args.run = q.SOURCE_HOST["runID"]
        ctx.execution_host["runID"] = args.run
        ctx.host["runID"] = args.run
        with self.assertRaises(SystemExit):q.current_host(args,ctx)

class ExplicitMappingGuards(unittest.TestCase):
    def fixture(self):
        args,ctx,tree,held = fixture()
        value = {"schema":"sol-transport-recovery-map-r11","executionHost":ctx.execution_host}
        raw = q.json.dumps(value,sort_keys=True).encode()
        ctx.mapping = value
        ctx.mapping_raw = raw
        ctx.mapping_descriptor = {"path":"/fixture-only/remote/map.json","bytes":len(raw),"sha256":q.sha(raw),
                                  "base64":q.base64.b64encode(raw).decode()}
        return ctx,raw
    def test_explicit_local_map_must_equal_verified_remote_descriptor(self):
        ctx,raw = self.fixture()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory).resolve()/"map.json"
            path.write_bytes(raw)
            self.assertEqual(q.current_mapping(path,q.sha(raw),ctx),raw)
    def test_other_digest_or_remote_host_refused(self):
        ctx,raw = self.fixture()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory).resolve()/"map.json"
            path.write_bytes(raw)
            with self.assertRaises(SystemExit):q.current_mapping(path,"0"*64,ctx)
            ctx.execution_host = {**ctx.execution_host,"jobID":1}
            with self.assertRaises(SystemExit):q.current_mapping(path,q.sha(raw),ctx)

class ActualCandidateGuards(unittest.TestCase):
    def test_actual_held_candidate_matches_explicit_tree(self):
        args,ctx,tree,held = fixture()
        self.assertEqual(q.candidate_identity(held,tree,ctx.host),tree)
    def test_different_or_missing_candidate_refused(self):
        args,ctx,tree,held = fixture()
        for value in ("d"*40,"","0"*39):
            with self.subTest(value=value):
                with self.assertRaises(SystemExit):q.candidate_identity(held,value,ctx.host)
    def test_other_host_or_other_hold_target_refused(self):
        for field in ("host","target","challenge","type","base","directory"):
            args,ctx,tree,held = fixture()
            if field=="host":held["host"]["jobID"] += 1
            elif field=="target":held["hold"]["data"]["target"]["resultTree"] = "d"*40
            elif field=="challenge":held["hold"]["data"]["challenge"] = ""
            elif field=="type":held["hold"]["type"] = "fixture-other"
            elif field=="base":held["artifact"]["baseSHA"] = "d"*40
            else:held["artifact"]["worktree"] = "/tmp/other"
            with self.subTest(field=field):
                with self.assertRaises(SystemExit):q.candidate_identity(held,tree,ctx.host)

class QualifiedBodyGuards(unittest.TestCase):
    def test_original_remote_and_config_and_owner_sources_are_exact(self):
        for name,expected in q.QUALIFIED.items():
            with self.subTest(name=name):
                self.assertEqual(hashlib.sha256((P/"qualified"/name).read_bytes()).hexdigest(),expected)
    def test_composition_preserves_entire_qualified_body_and_capture(self):
        remote = (P/"qualified/candidate_c_remote.py").read_text()
        prefix = "payload = json.load(sys.stdin)\n# verified current transport\n"
        capture = "# exact capture fixture\n"
        operation = q.compose_operation(prefix,capture,remote,"b"*40)
        self.assertEqual(operation.count("payload = _sol_payload"),1)
        self.assertTrue(operation.endswith(remote))
        self.assertIn(capture,operation)
        self.assertIn("payload['candidateTree']",operation)
    def test_changed_remote_or_ambiguous_framing_refused(self):
        remote = (P/"qualified/candidate_c_remote.py").read_text()
        with self.assertRaises(SystemExit):q.compose_operation("payload = json.load(sys.stdin)","",remote+"\n","b"*40)
        for prefix in ("", "payload = json.load(sys.stdin)\npayload = json.load(sys.stdin)"):
            with self.subTest(prefix=prefix):
                with self.assertRaises(SystemExit):q.compose_operation(prefix,"",remote,"b"*40)
    def test_signing_and_owner_auth_logic_preserved_except_explicit_current_host(self):
        old = ast.parse((P/"qualified/candidate-c-v10.py").read_text())
        new = ast.parse((P/"candidate-c-r11.py").read_text())
        def function(tree,name):
            return next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name==name)
        class HostBinding(ast.NodeTransformer):
            def visit_Name(self,node):
                if node.id=="HOST":
                    return ast.copy_location(ast.Attribute(value=ast.Name(id="args",ctx=ast.Load()),attr="current_host",ctx=ast.Load()),node)
                return node
        for name in ("owner_token","sign_request"):
            original = copy.deepcopy(function(old,name))
            if name=="sign_request":original = HostBinding().visit(original)
            self.assertEqual(ast.dump(original,include_attributes=False),ast.dump(function(new,name),include_attributes=False))

class OfficialNamedCasesGuards(unittest.TestCase):
    def reader(self):
        source = ast.parse((P/"qualified/candidate_c_remote.py").read_text())
        function = next(node for node in source.body if isinstance(node,ast.FunctionDef) and node.name=="named_cases")
        namespace = {"re":re,"need":q.need}
        code = compile(ast.Module(body=[function],type_ignores=[]),"<exact-qualified-named-cases>","exec")
        exec(code,namespace)
        return namespace["named_cases"]
    def fixture(self):
        expected = [{"file":"packages/tui/test/util/error.test.ts","name":"fixture case "+str(i)} for i in range(5)]
        log = ("test/util/error.test.ts:\n"+"\n".join("(pass) "+row["name"]+" [1.0ms]" for row in expected)+"\n5 pass\n0 fail\n").encode()
        return log,expected
    def test_five_exact_named_cases_are_required(self):
        log,expected = self.fixture()
        self.assertEqual(self.reader()(log,expected),expected)
    def test_failed_skipped_extra_or_missing_cases_refused(self):
        log,expected = self.fixture()
        for changed in (log+b"(skip) other\n",log.replace(b"(pass) fixture case 1",b"(fail) fixture case 1"),
                        log.replace(b"(pass) fixture case 2 [1.0ms]\n",b""),log+b"(pass) unbound case [1.0ms]\n"):
            with self.subTest(log=changed):
                with self.assertRaises(SystemExit):self.reader()(changed,expected)

class EvidencePreservationGuards(unittest.TestCase):
    def test_different_or_symlinked_evidence_cannot_be_overwritten(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            file = root/"receipt.json"
            q.save_exact(file,b"preserved",raw=True)
            with self.assertRaises(SystemExit):q.save_exact(file,b"changed",raw=True)
            self.assertEqual(file.read_bytes(),b"preserved")
            link = root/"alias.json"
            link.symlink_to(file)
            with self.assertRaises(SystemExit):q.save_exact(link,b"preserved",raw=True)
    def test_import_performs_no_ssh_api_signing_or_native_work(self):
        with mock.patch.object(q.subprocess,"run",side_effect=AssertionError("No operation permitted")), \
             mock.patch.object(q.subprocess,"Popen",side_effect=AssertionError("No operation permitted")):
            spec = importlib.util.spec_from_file_location("qualification_import_fixture",P/"candidate-c-r11.py")
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            self.assertIsNone(module.PUBLIC_CONFIG)
            self.assertIsNone(module.REMOTE_CAPTURE)

if __name__ == "__main__":
    if platform.system() != "Linux" or os.environ.get("GITHUB_ACTIONS") != "true":
        raise SystemExit("Linux GitHub Actions only; no local or Mac tests.")
    unittest.main()
