"""Mac C2 qualification rejects historical and outside-profile delivery paths."""
import hashlib
from pathlib import Path
import types
import unittest

import bridge_composition_r15 as composition

ROOT = Path(__file__).resolve().parents[1]
CONTRACT = (ROOT / 'shared/native-round-r14-r6/round_contract_r14.py').read_bytes()
EVIDENCE = (ROOT / 'shared/handoff-r14-r5/qualified/c6_evidence_v5.py').read_bytes()


def need(ok, message):
    if not ok:
        raise ValueError(message)


class MacC2Tests(unittest.TestCase):
    def test_c2_delivery_rejects_linux_and_outside_mac_profile(self):
        raw = b'qualified evidence'
        name = 'source.json'
        root = '/Users/owner/private-profile'
        qualification = {'sourceManifestSHA256': 'manifest'}
        plan = {'c2Qualification': qualification}
        space = {'ROOT': root, 'C2_MANIFEST': 'manifest', 'FIXED_ASSETS': {'fixFirst': 'fix'},
                 'need': need, 'c2_materials': lambda _: {name: raw},
                 'sha': lambda value: hashlib.sha256(value).hexdigest()}
        check, _ = composition.compile_function(CONTRACT, 'check_c2_delivery', space)
        row = {'file': name, 'path': root + '/data/orchestra/tool-output/' + name,
               'sha256': space['sha'](raw), 'bytes': len(raw), 'regular': True,
               'mode': '0400', 'nlink': 1, 'ownerUID': 501}
        delivery = {'schema': 'sol-c2-reviewer-delivery-r14', 'sourceManifestSHA256': 'manifest',
                    'qualification': qualification, 'originalFixFirstSHA256': 'fix',
                    'permissionChanges': False, 'nativeEventsCreated': False, 'files': [row]}
        self.assertEqual(check(delivery, plan), delivery)
        for wrong in ('/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/' + name,
                      '/Users/owner/other/data/orchestra/tool-output/' + name):
            row['path'] = wrong
            with self.assertRaises(ValueError):
                check(delivery, plan)

    def test_registered_permissions_requires_exact_mac_membership(self):
        case = Path('/Users/owner/case')
        root = Path('/Users/owner/private-profile')
        rules = [{'action': 'external_directory', 'resource': str(root / 'data/orchestra/tool-output') + '/*', 'effect': 'allow'}]
        response = {'location': {'directory': str(case)}, 'data': [{'id': 'lucy', 'permissions': rules}]}
        space = {'ROOT': root, 'CASE': case, 'Path': Path, 'need': need,
                 'urllib': __import__('urllib'), 'get_api': lambda _: response}
        __import__('urllib.parse')
        registered, _ = composition.compile_function(EVIDENCE, 'registered_permissions', space)
        self.assertEqual(registered()[0], root / 'data/orchestra/tool-output')
        rules[0]['resource'] = '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/*'
        with self.assertRaises(ValueError):
            registered()
        rules[0]['resource'] = '/Users/owner/other/data/orchestra/tool-output/*'
        with self.assertRaises(ValueError):
            registered()


if __name__ == '__main__':
    unittest.main()
