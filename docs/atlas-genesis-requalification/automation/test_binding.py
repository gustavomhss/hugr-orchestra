"""Exercise real submission assembly on Linux without publishing changes."""
import json
import unittest
from pathlib import Path
from assemble import bind, encode

root = Path(__file__).parent / "submission"
lane = json.loads((root / "ratification.json").read_bytes())["changed"][0]
request = (root / f"genesis-bindings/requests/{lane}.json").read_bytes()
votes = [(root / f"genesis-bindings/responses/{k}/{lane}.json").read_bytes() for k in "AB"]


class Binding(unittest.TestCase):
    def test_current(self):
        files, _ = bind(request, votes, lane)
        for name, raw in files.items():
            self.assertEqual(raw, (root / "genesis-bindings" / name).read_bytes())

    def test_reject(self):
        first, second = map(json.loads, votes)
        for key, value in [("reviewer", first["reviewer"]), ("verdict", "HOLD"),
                           ("blockers", ["unresolved"]), ("criteria", second["criteria"][:-1]),
                           ("entries", second["entries"][::-1]), ("candidate_id", "stale"),
                           ("scope", "mismatch"), ("request_sha256", "wrong"),
                           ("purpose", "different"), ("contract", "wrong")]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                bind(request, [votes[0], encode(dict(second, **{key: value}))], lane)
        with self.assertRaises(ValueError):
            bind(request, votes[:1], lane)
        with self.assertRaises(ValueError):
            bind(request, [votes[0], votes[0]], lane)


if __name__ == "__main__":
    unittest.main(verbosity=2)
