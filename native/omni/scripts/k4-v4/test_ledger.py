"""Synthetic first-attempt inventories. No API calls or measured workloads."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from ledger import REPO, collect, normalize
from vacancy import FAILURE

RUN = 101
SHA = "a" * 40
LANE = "K4 darwin-arm64-node-parallel"
LINUX = "ubuntu-24.04"
REFUSAL = [{"annotation_level": "failure", "message": FAILURE}]


def at(t):
    return f"2026-01-01T00:{t // 60:02d}:{t % 60:02d}Z"


def inventory(phase="control", slot=1, finished=False):
    jobs, annotations = {}, {}
    control = phase == "control"

    def add(name, label, t, state="success"):
        n = len(jobs) + 500
        j = dict(id=n, run_id=RUN, run_attempt=1, head_sha=SHA, name=name, labels=[label],
                 check_run_url=f"https://api.github.com/repos/{REPO}/check-runs/{n}",
                 runner_id=n + 1, runner_group_id=1, runner_name="host", runner_group_name="GitHub Actions",
                 created_at=at(t), started_at=at(t), completed_at=at(t + 1), status="completed",
                 conclusion=state, steps=[dict(status="completed", conclusion="success")])
        if state == "skipped":
            j.update(runner_id=None, runner_group_id=None, runner_name=None, runner_group_name=None,
                     steps=[], completed_at=at(t - 1))
        elif state == "cancelled":
            j.update(runner_id=0, runner_group_id=0, runner_name="", runner_group_name="", steps=[])
            annotations[str(n)] = REFUSAL
        elif state is None:
            j.update(status="in_progress", completed_at=None)
        jobs[name] = j

    if control:
        add("validate", LINUX, 0)
    else:
        add("preflight", LINUX, 0)
        add("review", LINUX, 2)
    for target, label in (("win32-x64-msvc", "windows-2022"), ("win32-arm64-msvc", "windows-11-arm"),
                          ("linux-x64-gnu", LINUX), ("darwin-x64", "macos-15-intel"), ("darwin-arm64", "macos-15")):
        if control and target.startswith("darwin"):
            for i in (1, 2, 3):
                state = "success" if i == slot else "cancelled" if i < slot else "skipped"
                add(f"Build {target} / measure {i}", label, 2*i, state)
                if i < 3:
                    add(f"Build {target} / vacancy {i}", LINUX, 2*i+1, "success" if i < slot else "skipped")
        elif control:
            add("Build " + target, label, 2)
        prefixes = [""] if control else ["A-", "B-"]
        t = 10
        for suffix in ("node-series", "node-parallel", "rust-series", "rust-parallel", None):
            for prefix in prefixes:
                if suffix:
                    name = ("K4 " if control else "Margin ") + prefix + target + "-" + suffix
                    add(name + " / prepare", LINUX, t)
                else:
                    name = "Lean " + prefix + target
                if target.startswith("darwin"):
                    for index in (1, 2, 3):
                        state = "success" if index == slot else "cancelled" if index < slot else "skipped"
                        add(f"{name} / measure {index}", label, t + 4 * index, state)
                        if index != 3:
                            add(f"{name} / vacancy {index}", LINUX, t + 4 * index + 2,
                                "success" if index < slot else "skipped")
                else:
                    add(name + " / measure" if suffix else name, label, t + 4)
                if suffix:
                    add(name + " / audit", LINUX, t + 15)
                t += 20
    add("join", LINUX, 300, "success" if finished else None)
    return jobs, annotations


class LedgerTests(unittest.TestCase):
    def test_all_slots_and_replicas_project_the_actual_winner(self):
        for phase, raw, count, replica in (("control", 120, 71, ""), ("margin", 213, 133, "B-")):
            for slot in (1, 2, 3):
                with self.subTest(phase=phase, slot=slot):
                    jobs, notices = inventory(phase, slot)
                    self.assertEqual(len(jobs), raw)
                    result = normalize(list(reversed(jobs.values())), notices, RUN, SHA, phase, False)
                    self.assertEqual(len(result), count)
                    self.assertEqual(len({j["id"] for j in result}), count)
                    keyed = {j["name"]: j for j in result}
                    self.assertNotIn("validate", keyed)
                    for name in ("Lean " + replica + "darwin-x64",
                                 ("K4 " if not replica else "Margin B-") + "darwin-arm64-node-parallel"):
                        winner = f"{name} / measure {slot}"
                        key = name if name.startswith("Lean ") else name + " / measure"
                        self.assertEqual(keyed[key]["id"], jobs[winner]["id"])
                        self.assertEqual(keyed[key]["original_name"], winner)
                        self.assertEqual(jobs[winner]["name"], winner)

    def test_missing_duplicate_unknown(self):
        jobs, notices = inventory()
        rows = list(jobs.values())
        for modified in (rows[1:], rows + [rows[0]], rows[1:] + [dict(rows[0], name="surprise")],
                         rows[1:] + [dict(rows[0], id=rows[1]["id"])],
                         [j for j in rows if j["name"] != LANE + " / vacancy 2"]):
            with self.assertRaises(ValueError):
                normalize(modified, notices, RUN, SHA, "control", False)

    def test_wrong_provenance_or_incomplete_hosted_jobs(self):
        for name in ("validate", "Build darwin-x64 / measure 1", "Lean win32-x64-msvc", LANE + " / measure 1",
                     "K4 linux-x64-gnu-rust-series / audit", "K4 win32-arm64-msvc-node-series / measure"):
            for key, value in dict(head_sha="f" * 40, run_id=RUN + 1, run_attempt=2, runner_id=0,
                                   runner_group_name="private", status="in_progress", conclusion="failure",
                                   labels=["other"], steps=[], completed_at=None).items():
                with self.subTest(name=name, key=key), self.assertRaises(ValueError):
                    jobs, notices = inventory()
                    jobs[name][key] = value
                    normalize(jobs.values(), notices, RUN, SHA, "control", False)

    def test_vacancy_requires_positive_proof_and_no_started_work(self):
        for name, change in [
            ("measure 1", dict(runner_id=7)), ("measure 1", dict(steps=[{"name": "started"}])),
            ("measure 1", dict(conclusion="failure")), ("measure 1", dict(completed_at=at(37))),
            ("vacancy 1", dict(conclusion="skipped")), ("vacancy 1", dict(labels=["macos-15"])),
            ("measure 2", dict(created_at=at(34))), ("measure 2", dict(conclusion="cancelled")),
            ("measure 2", dict(completed_at=at(50))), ("measure 3", dict(steps=[{"name": "partial"}])),
            ("measure 3", dict(conclusion="success")), ("vacancy 2", dict(runner_id=10)),
        ]:
            with self.subTest(name=name, change=change), self.assertRaises(ValueError):
                jobs, notices = inventory(slot=2)
                jobs[LANE + " / " + name].update(change)
                normalize(jobs.values(), notices, RUN, SHA, "control", False)
        jobs, notices = inventory(slot=2)
        for bad in ({}, {**notices, "9999": REFUSAL}, dict.fromkeys(notices, [])):
            with self.assertRaises(ValueError):
                normalize(jobs.values(), bad, RUN, SHA, "control", False)

    def test_double_measurement_and_overlap(self):
        jobs, notices = inventory()
        first = jobs[LANE + " / measure 1"]
        second = jobs[LANE + " / measure 2"]
        second.update(first, name=second["name"], id=second["id"])
        with self.assertRaises(ValueError):
            normalize(jobs.values(), notices, RUN, SHA, "control", False)
        jobs, notices = inventory()
        jobs["K4 darwin-arm64-node-series / measure 1"]["completed_at"] = at(36)
        jobs["K4 darwin-arm64-node-series / audit"].update(started_at=at(37), completed_at=at(38))
        with self.assertRaises(ValueError):
            normalize(jobs.values(), notices, RUN, SHA, "control", False)

    def test_join_requires_the_exact_expected_state(self):
        for finished in (True, False):
            jobs, notices = inventory(finished=finished)
            normalize(jobs.values(), notices, RUN, SHA, "control", finished)
            with self.assertRaises(ValueError):
                normalize(jobs.values(), notices, RUN, SHA, "control", not finished)

    @patch("ledger.fetch_annotations", return_value=REFUSAL)
    @patch("ledger.page")
    def test_paginated_evidence_and_fail_closed(self, page, fetch):
        names, _ = inventory("margin", 2)
        rows = list(names.values())
        pages = [dict(total_count=len(rows), jobs=rows[i:i+100]) for i in range(0, len(rows), 100)]
        page.side_effect = pages
        with TemporaryDirectory() as folder:
            root = Path(folder)
            result = collect(RUN, SHA, "margin", root, False)
            self.assertEqual(page.call_count, 3)
            self.assertEqual(fetch.call_count, 20)
            raw = json.loads((root / "ledger.json").read_text())
            self.assertEqual(raw["jobs"], rows)
            self.assertEqual(len(raw["notices"]), 20)
            self.assertEqual(json.loads((root / "jobs.json").read_text()), result)
        page.side_effect = [pages[0], dict(total_count=len(rows), jobs=rows[100:152])]
        with TemporaryDirectory() as folder:
            root = Path(folder)
            with self.assertRaises(ValueError):
                collect(RUN, SHA, "margin", root, False)
            self.assertTrue((root / "ledger.json").exists())
            self.assertFalse((root / "jobs.json").exists())


if __name__ == "__main__":
    unittest.main()
