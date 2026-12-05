"""Pure identity checks; hosted CI runs the complete native qualification."""
import copy
import unittest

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


if __name__ == '__main__':
    unittest.main()
