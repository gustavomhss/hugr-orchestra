"""Exercise archive rotation without accepting a changed installation or repacked baseline."""
import io
import unittest
import zipfile
import genesis_baseline as baseline
from genesis_prepare import OPERATOR


def row(i, expired=False, branch="dev"):
    return dict(id=i, created_at=str(i), expired=expired, name=baseline.NAME, workflow_run=dict(head_branch=branch))


class Retention(unittest.TestCase):
    def test_contract(self):
        self.assertEqual(baseline.EXPECTED, OPERATOR)
        self.assertEqual(list(baseline.candidates([row(1), row(2, True), row(3, branch="other"), row(4)], True)),
                         [(4, True), (1, True), (baseline.SEED, False)])

    def test_expired_seed(self):
        self.assertEqual(list(baseline.candidates([row(1)], False)), [(1, True)])
        with self.assertRaises(RuntimeError):
            baseline.restore([], lambda _: self.fail("seed must be excluded"), False)

    def test_bad_bytes(self):
        for data in (b"", b"\0" * baseline.SIZE):
            with self.assertRaises(ValueError):
                baseline.verified(data, False)
        with self.assertRaises(RuntimeError):
            baseline.restore([row(1)], lambda _: b"not a valid artifact")

    def test_malformed_envelope(self):
        for key in ["operator.zip", "../operator.zip", "different.zip"]:
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, "w") as archive:
                archive.writestr(key, b"changed")
            with self.assertRaises(ValueError):
                baseline.verified(buffer.getvalue(), True)


if __name__ == "__main__":
    unittest.main()
