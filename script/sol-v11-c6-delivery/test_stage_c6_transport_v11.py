"""Synthetic framing/roster tests only; never invoke C6, SSH or native APIs."""
import ast
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import stage_c6_transport_v11 as adapter


ROOT = Path(__file__).resolve().parent


def original():
    return (ROOT / 'qualified-source' / adapter.DRIVER).read_bytes()


def bootstrap(raw, program):
    parsed = ast.parse(raw)
    main = next(node for node in parsed.body if isinstance(node, ast.FunctionDef) and node.name == 'main')
    assignment = next(node for node in main.body if isinstance(node, ast.Assign)
                      and any(isinstance(name, ast.Name) and name.id == 'bootstrap' for name in node.targets))
    namespace = {'remote_source': program, 'sha': adapter.sha}
    exec(compile(ast.Module(body=[assignment], type_ignores=[]), '<synthetic-bootstrap-expression>', 'exec'), namespace)
    return namespace['bootstrap']


class FramingTests(unittest.TestCase):
    def test_frozen_source_preserved_and_only_framing_changes(self):
        raw = original()
        self.assertEqual(adapter.sha(raw), adapter.DRIVER_SHA)
        changed = adapter.adapted_driver(raw)
        self.assertEqual(changed.replace(adapter.NEW, adapter.OLD), raw)
        self.assertEqual(changed.count(adapter.NEW), 1)
        self.assertEqual(changed.count(adapter.OLD), 0)
        ast.parse(changed)

    def test_different_source_is_refused_before_execution(self):
        with self.assertRaisesRegex(ValueError, 'Frozen documentary driver differs'):
            adapter.adapted_driver(original() + b'\n')

    def test_real_bootstrap_supports_binary_reader_and_exact_payload(self):
        program = "captured=json.load(sys.stdin.buffer)\n"
        payload = {'synthetic': 'acentuação\nsecond line', 'bytes': [0, 10, 255], 'active': {}}
        wire = json.dumps({'program': program, 'payload': payload})
        namespace = {'__name__': '__synthetic__'}
        with patch('sys.stdin', io.StringIO(wire)):
            exec(bootstrap(adapter.adapted_driver(original()), program), namespace)
        self.assertEqual(namespace['captured'], payload)

    def test_original_bootstrap_reproduces_buffer_refusal(self):
        program = "captured=json.load(sys.stdin.buffer)\n"
        wire = json.dumps({'program': program, 'payload': {'synthetic': True}})
        with patch('sys.stdin', io.StringIO(wire)):
            with self.assertRaisesRegex(AttributeError, 'buffer'):
                exec(bootstrap(original(), program), {'__name__': '__synthetic__'})


class RosterTests(unittest.TestCase):
    def helper(self):
        temporary = tempfile.TemporaryDirectory(); self.addCleanup(temporary.cleanup)
        directory = Path(temporary.name).resolve()
        members = {adapter.DRIVER: original(), 'c6_evidence_v5.py': b'# synthetic dependency\n',
                   'c6_readable_v11.py': b'# another synthetic dependency\n'}
        for name, raw in members.items():
            (directory / name).write_bytes(raw)
        manifest = {'schema': 'sol-v11-plan-operator-source-package', 'files': [
            {'file': name, 'bytes': len(raw), 'sha256': adapter.sha(raw)} for name, raw in members.items()]}
        raw = (json.dumps(manifest) + '\n').encode(); (directory / 'manifest.json').write_bytes(raw)
        return directory, adapter.sha(raw)

    def test_complete_fixture_roster_retains_original_file_placement(self):
        directory, digest = self.helper()
        with patch.object(adapter, 'PLAN_MANIFEST_SHA', digest):
            path, source = adapter.qualified_driver(directory)
        self.assertEqual(path, directory / adapter.DRIVER)
        self.assertEqual((directory / adapter.DRIVER).read_bytes(), original())
        self.assertEqual(source, adapter.adapted_driver(original()))

    def test_modified_dependency_is_refused(self):
        directory, digest = self.helper()
        (directory / 'c6_evidence_v5.py').write_bytes(b'# changed\n')
        with patch.object(adapter, 'PLAN_MANIFEST_SHA', digest):
            with self.assertRaisesRegex(ValueError, 'Frozen source member differs'):
                adapter.qualified_driver(directory)

    def test_symlinked_dependency_is_refused(self):
        directory, digest = self.helper()
        member = directory / 'c6_evidence_v5.py'; target = directory / 'other.py'
        member.rename(target); member.symlink_to(target)
        with patch.object(adapter, 'PLAN_MANIFEST_SHA', digest):
            with self.assertRaisesRegex(ValueError, 'Canonical physical source required'):
                adapter.qualified_driver(directory)


if __name__ == '__main__':
    unittest.main()
