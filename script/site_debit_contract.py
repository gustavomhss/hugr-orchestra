"""Linux debit exercise. Keep the model's command and the evaluator's argv identical."""

import re

TEST_ARGV = ("python3", "-m", "unittest", "discover", "-s", "tests", "-v")
TEST_COMMAND = " ".join(TEST_ARGV)


def verify_baseline(exit_code, stderr, expected):
    failures = sorted(re.findall(r"^FAIL: (test_[a-z_]+) ", stderr, re.MULTILINE))
    if (exit_code != 1 or len(expected) != 4 or failures != expected
            or not re.search(r"^Ran 7 tests in [\d.]+s\s+FAILED \(failures=4\)\s*$", stderr, re.MULTILINE)
            or "ERROR:" in stderr):
        raise RuntimeError("Expected the four frozen failures from seven tests")


def verify_probe(record, stderr, expected):
    if (not isinstance(record, dict) or "signal" not in record
            or record.get("status") != "ready" or record.get("providerCalls") != 0
            or record.get("probe") != TEST_COMMAND or record.get("signal") is not None):
        raise RuntimeError("Unexpected debit sandbox probe")
    verify_baseline(record.get("exitCode"), stderr, expected)
