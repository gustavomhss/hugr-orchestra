"""Linux integration test. No provider, registered attempt, service or model."""
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest

from site_debit_contract import TEST_COMMAND, verify_probe


SCRIPT = Path(__file__).resolve().parent


class SandboxTests(unittest.TestCase):
    def test_frozen_baseline_in_native_sandbox(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            project = root / "project"
            (project / "tests").mkdir(parents=True)
            (root / "script").mkdir()
            for name in ("site-debit-fixture.py", "site_debit_contract.py"):
                shutil.copyfile(SCRIPT / name, root / "script" / name)
            fixture = root / "script/site-debit-fixture.py"
            # From source the loader also searches the repo. A standalone bundle
            # needs the provisioned pair beside Bun or both explicit paths.
            keys = ("PATH", "HOME", "XDG_CACHE_HOME", "HUGR_FABRIC_ADDON", "HUGR_FABRIC_SUPERVISOR")
            env = {k: os.environ[k] for k in keys if k in os.environ}
            env.update(PYTHONDONTWRITEBYTECODE="1", ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD="1", ORCHESTRA_DISABLE_MODELS_FETCH="1",
                       ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER="1")
            subprocess.run([sys.executable, str(fixture)], env=env, check=True, timeout=90)
            receipt = json.loads((root / "site-task-evidence/fixture-qualification.json").read_text())
            self.assertTrue(receipt["passed"])
            self.assertEqual(receipt["testCommand"], TEST_COMMAND)
            self.assertEqual(receipt["providerCalls"], 0)
            values = runpy.run_path(str(fixture))
            (project / "tests/test_debit.py").write_text(values["TESTS"])
            (project / "debit.py").write_text(values["INITIAL"])
            probe = os.environ.get("DEBIT_PROBE_BUNDLE", str(SCRIPT / "site-proof-sandbox.ts"))
            run = subprocess.run(["bun", "--no-env-file", "--config=/dev/null", probe, str(project), "--debit-tests"],
                                 env=env, cwd=SCRIPT.parent, capture_output=True, text=True, timeout=240)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            verify_probe(json.loads(run.stdout.strip().splitlines()[-1]), run.stderr,
                         receipt["controls"][0]["expectedFailures"])


if __name__ == "__main__":
    unittest.main()
