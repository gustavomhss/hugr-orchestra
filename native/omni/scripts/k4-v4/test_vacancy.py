"""Synthetic evidence only. Running these tests never needs a runner or GitHub token."""
import unittest
from unittest.mock import patch

from vacancy import FAILURE, NOTICE, REPOSITORY, denied, identity, pages, prove

LANE = "K4 darwin-arm64-node-parallel"
LABEL = "macos-15"
ARTIFACT = "k4-wire-control-darwin-arm64-node-parallel"
SHA = "b" * 40
REFUSAL = [{"annotation_level": "failure", "message": FAILURE}]
CAPACITY = [{"annotation_level": "notice", "message": NOTICE}]


def job(slot=1, lane=LANE, label=LABEL):
    number = 400 + slot
    return dict(id=number, run_id=250, run_attempt=1, name=f"{lane} / measure {slot}",
                check_run_url=f"https://api.github.com/repos/{REPOSITORY}/check-runs/{number}",
                head_sha=SHA, labels=[label], runner_id=0, runner_name="", runner_group_id=0,
                runner_group_name="", status="completed", conclusion="cancelled", steps=[],
                created_at=f"2026-12-15T0{slot}:00:00Z", started_at=f"2026-12-15T0{slot}:00:00Z",
                completed_at=f"2026-12-15T0{slot}:15:00Z")


def proof(jobs, slot=1, artifacts=(), name=ARTIFACT, read=lambda _: REFUSAL):
    return prove(LANE, slot, LABEL, 250, SHA, name, jobs, artifacts, read)


class VacancyTests(unittest.TestCase):
    def test_real_shapes_and_order(self):
        for marks in (REFUSAL, REFUSAL + CAPACITY, CAPACITY + REFUSAL):
            self.assertTrue(denied(job(), LANE, 1, LABEL, 250, SHA, marks))
        lane = "Lean darwin-x64"
        self.assertTrue(denied(job(1, lane, "macos-15-intel"), lane, 1, "macos-15-intel", 250, SHA, REFUSAL))
        self.assertEqual(identity(lane, "macos-15-intel"), "k4-lean-darwin-x64")
        self.assertEqual(identity("Lean A-darwin-arm64", LABEL), "margin-lean-A-darwin-arm64")
        self.assertEqual(identity("Margin B-darwin-arm64-node-series", LABEL), "margin-wire-B-darwin-arm64-node-series")
        self.assertEqual(proof([job(2), job()], 2, [{"name": "unrelated"}]), [401, 402])

    def test_no_runner_no_steps_and_exact_origin(self):
        for field, value in dict(id=402, run_id=251, run_attempt=2, head_sha="c" * 40,
                                 name="other / measure 1", labels=["macos-latest"], runner_id=3, runner_name="host",
                                 runner_group_id=1, runner_group_name="GitHub Actions", status="queued",
                                 conclusion="failure", steps=[{"status": "skipped"}], completed_at=None,
                                 created_at="2026-12-15T20:00:00Z", check_run_url="wrong").items():
            with self.subTest(field=field):
                with self.assertRaises(ValueError):
                    denied({**job(), field: value}, LANE, 1, LABEL, 250, SHA, REFUSAL)
                empty = job()
                del empty[field]
                with self.assertRaises(ValueError):
                    denied(empty, LANE, 1, LABEL, 250, SHA, REFUSAL)
        with self.assertRaises(ValueError):
            proof([{**job(), "runner_id": False}])

    def test_capacity_notice_or_other_cancellation_never_suffices(self):
        for marks in (None, [], CAPACITY, REFUSAL * 2, REFUSAL + [{"annotation_level": "failure", "message": "timeout"}],
                      [{"annotation_level": "notice", "message": FAILURE}],
                      [{"annotation_level": "failure", "message": "Cancelled by user"}]):
            with self.assertRaises(ValueError):
                denied(job(), LANE, 1, LABEL, 250, SHA, marks)

    def test_all_history_must_be_disjoint_and_eligible(self):
        for jobs, slot in (([], 1), ([job(), job()], 1), ([job(2)], 2), ([job(), job(2)], 1),
                           ([job(), job(2), job(3)], 3), ([job(), {**job(2), "created_at": job()["created_at"]}], 2)):
            with self.assertRaises(ValueError):
                proof(jobs, slot)
        for missing in (401, 402):
            with self.assertRaises(ValueError):
                proof([job(), job(2)], 2, read=lambda number: [] if number == missing else REFUSAL)

    def test_artifact_and_label_must_match_lane(self):
        with self.assertRaises(ValueError):
            proof([job()], name="wrong")
        for record in ({"name": ARTIFACT, "expired": True}, {"name": ARTIFACT.upper()}, {}):
            with self.assertRaises(ValueError):
                proof([job()], artifacts=[record])
        with self.assertRaises(ValueError):
            identity(LANE, "macos-15-intel")

    @patch("vacancy.subprocess.check_output")
    def test_missing_or_duplicate_pages_are_not_proof(self, mock):
        for data in (b'[]', b'[{"total_count":2,"jobs":[{"id":1}]}]',
                     b'[{"total_count":2,"jobs":[{"id":1}]},{"total_count":2,"jobs":[{"id":1}]}]'):
            mock.return_value = data
            with self.assertRaises(ValueError):
                pages("ignored", "jobs")
        mock.return_value = b'[{"total_count":2,"jobs":[{"id":1}]},{"total_count":2,"jobs":[{"id":2}]}]'
        self.assertEqual(pages("ignored", "jobs"), [{"id": 1}, {"id": 2}])


if __name__ == "__main__":
    unittest.main()
