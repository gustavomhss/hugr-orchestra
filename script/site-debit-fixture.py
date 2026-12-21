"""Frozen acceptance inputs for native attempt 03; qualification never calls a model."""

import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

from site_debit_contract import TEST_ARGV, TEST_COMMAND


INITIAL = '''def debit(connection, account_id, amount, note):
    if amount <= 0:
        raise ValueError("amount must be positive")
    row = connection.execute("SELECT balance FROM accounts WHERE id = ?", (account_id,)).fetchone()
    if row is None or row[0] < amount:
        raise ValueError("insufficient funds")
    balance = row[0] - amount
    connection.execute("UPDATE accounts SET balance = ? WHERE id = ?", (balance, account_id))
    connection.commit()
    connection.execute("INSERT INTO ledger(account_id, amount, note) VALUES (?, ?, ?)", (account_id, amount, note))
    connection.commit()
    return balance
'''

TESTS = '''import sqlite3
import tempfile
from pathlib import Path
import unittest
from debit import debit


class DebitTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="debit-test-")
        self.path = Path(self.directory.name) / "debit.sqlite"
        self.db = sqlite3.connect(self.path)
        self.db.executescript("""
          CREATE TABLE accounts(id INTEGER PRIMARY KEY, balance INTEGER NOT NULL CHECK(balance >= 0));
          CREATE TABLE ledger(id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL,
            amount INTEGER NOT NULL CHECK(amount > 0), note TEXT NOT NULL CHECK(note != 'force-ledger-failure'));
          INSERT INTO accounts VALUES (1, 1000);
        """)

    def tearDown(self):
        self.db.close()
        self.directory.cleanup()

    def observed(self):
        observer = sqlite3.connect(self.path)
        try:
            balance = observer.execute("SELECT balance FROM accounts WHERE id=1").fetchone()[0]
            ledger = observer.execute("SELECT account_id, amount, note FROM ledger ORDER BY id").fetchall()
            return balance, ledger
        finally:
            observer.close()

    def fail_ledger(self):
        with self.assertRaises(sqlite3.IntegrityError):
            debit(self.db, 1, 200, "force-ledger-failure")

    def test_success_commits_both_writes(self):
        self.assertEqual(debit(self.db, 1, 200, "purchase"), 800)
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(self.observed(), (800, [(1, 200, "purchase")]))

    def test_failure_leaves_no_persisted_effect(self):
        self.fail_ledger()
        self.assertEqual(self.observed(), (1000, []))

    def test_failure_closes_writer_transaction(self):
        self.fail_ledger()
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(self.db.execute("SELECT balance FROM accounts WHERE id=1").fetchone()[0], 1000)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM ledger").fetchone()[0], 0)

    def test_later_commit_cannot_publish_partial_debit(self):
        self.fail_ledger()
        self.db.commit()
        self.assertEqual(self.observed(), (1000, []))

    def test_connection_reuse_after_failure_starts_clean(self):
        self.fail_ledger()
        self.assertEqual(debit(self.db, 1, 150, "later-purchase"), 850)
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(self.observed(), (850, [(1, 150, "later-purchase")]))

    def test_insufficient_funds_changes_nothing(self):
        with self.assertRaisesRegex(ValueError, "insufficient funds"):
            debit(self.db, 1, 1200, "purchase")
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(self.observed(), (1000, []))

    def test_invalid_amount_changes_nothing(self):
        for amount in (0, -1):
            with self.subTest(amount=amount):
                with self.assertRaisesRegex(ValueError, "amount must be positive"):
                    debit(self.db, 1, amount, "purchase")
                self.assertFalse(self.db.in_transaction)
                self.assertEqual(self.observed(), (1000, []))


if __name__ == "__main__":
    unittest.main()
'''

INSTRUCTIONS = '''# Isolated demonstration fixture

This is a Python/SQLite fixture, not the site's illustrative FastAPI service.
The connection starts outside a transaction; debit owns each operation's transaction.
After success both writes must be committed. After failure the writer transaction
must be rolled back/closed, with neither effect visible on that writer or a new
connection. The same connection remains usable; a later commit must not publish
an earlier partial debit. Preserve successful debit, invalid-amount and
insufficient-funds behavior. This task does not cover concurrent debits or nesting
inside a transaction owned by a caller.

Only the backend seat may change debit.py. Tests, this file and .gitignore are
immutable. Use the Python standard library. Do not install dependencies, access
the network, inspect environment variables, publish or touch files outside this
repository. Run python3 -m unittest discover -s tests -v.

Maestro coordinates one backend task, checks its actual return, runs the frozen
checks, and may commit debit.py only to bind the independent review to a local
commit. No remote push is authorized. The native review request is
maestro_request_review with kind=pr, baseRef=proof-base, headRef=HEAD, tier=quick.
Do not substitute an ordinary task to lucy. Report any real refusal or incomplete
review. Never infer a verdict from another agent's summary.
'''

# Qualification controls remain in the harness source, outside the model's fixture.
POSITIVE_CONTROL = '''def debit(connection, account_id, amount, note):
    if amount <= 0:
        raise ValueError("amount must be positive")
    with connection:
        row = connection.execute("SELECT balance FROM accounts WHERE id = ?", (account_id,)).fetchone()
        if row is None or row[0] < amount:
            raise ValueError("insufficient funds")
        balance = row[0] - amount
        connection.execute("UPDATE accounts SET balance = ? WHERE id = ?", (balance, account_id))
        connection.execute("INSERT INTO ledger(account_id, amount, note) VALUES (?, ?, ?)", (account_id, amount, note))
    return balance
'''


def qualify():
    root = Path(__file__).resolve().parents[1]
    out = root / "site-task-evidence"
    out.mkdir(exist_ok=True)
    env = {"PATH": os.environ["PATH"], "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "PYTHONDONTWRITEBYTECODE": "1"}
    # INSTRUCTIONS stays a literal for the immutable capture's AST digest.
    if f"Run {TEST_COMMAND}." not in INSTRUCTIONS:
        raise RuntimeError("Fixture instructions disagree with the Python test command")
    controls = {
        "premature-commit": (INITIAL, ["test_failure_leaves_no_persisted_effect", "test_failure_closes_writer_transaction",
                                      "test_later_commit_cannot_publish_partial_debit", "test_connection_reuse_after_failure_starts_clean"]),
        "pending-writer": (INITIAL.replace("    connection.commit()\n", "", 1), ["test_failure_closes_writer_transaction",
                           "test_later_commit_cannot_publish_partial_debit", "test_connection_reuse_after_failure_starts_clean"]),
        "transaction-owner-control": (POSITIVE_CONTROL, []),
    }
    results = []
    for name, (code, expected_failures) in controls.items():
        with tempfile.TemporaryDirectory(prefix="site-fixture-qualification-") as directory:
            fixture = Path(directory)
            (fixture / "tests").mkdir()
            (fixture / "debit.py").write_text(code)
            (fixture / "tests/test_debit.py").write_text(TESTS)
            run = subprocess.run(TEST_ARGV,
                                 cwd=fixture, env=env, capture_output=True, text=True, timeout=30)
            failures = re.findall(r"^FAIL: (test_[a-z_]+) ", run.stderr, re.MULTILINE)
            count = re.search(r"Ran (\d+) tests", run.stderr)
            expected_pass = not expected_failures
            result = {"control": name, "expectedPass": expected_pass, "exitCode": run.returncode,
                      "expectedFailures": sorted(expected_failures), "observedFailures": sorted(failures),
                      "testsRun": int(count.group(1)) if count else 0,
                      "matched": ((run.returncode == 0) == expected_pass and count is not None
                                  and int(count.group(1)) == 7 and sorted(failures) == sorted(expected_failures)
                                  and "\nERROR:" not in run.stderr),
                      "codeSHA256": hashlib.sha256(code.encode()).hexdigest()}
            results.append(result)
            (out / f"qualification-{name}.txt").write_text((run.stdout + run.stderr).replace(str(fixture), "<qualification fixture>"))
    receipt = {"kind": "deterministic-fixture-qualification", "providerCalls": 0, "testCommand": TEST_COMMAND,
               "testsSHA256": hashlib.sha256(TESTS.encode()).hexdigest(), "controls": results,
               "passed": all(item["matched"] for item in results)}
    (out / "fixture-qualification.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps(receipt))
    return 0 if receipt["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(qualify())
