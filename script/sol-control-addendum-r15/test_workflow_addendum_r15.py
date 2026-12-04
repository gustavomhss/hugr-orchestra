"""Acceptance tests for the pure, unpublished Relay workflow draft factory."""
import copy
import json
from pathlib import Path
import shlex
import unittest

import workflow_addendum_r15 as M


FIXTURE = Path(__file__).parent / "fixtures" / "original-relay-workflow.json"
PARAMETERS = [
    "SOL_BASE_SOURCE_BLOB",
    "SOL_BASE_TEST_BLOB",
    "SOL_GUARD_BASE",
    "SOL_PLAN_HEAD",
    "SOL_PLAN_TREE",
    "SOL_WORKTREE",
]
WRITE_PATHS = [
    "packages/tui/src/util/error.ts",
    "packages/tui/test/util/error.test.ts",
]


def valid_binding():
    # Shape-valid inputs for the pure factory; this creates no host or review evidence.
    return {
        "sourceDirectory": "/home/runner/work/_temp/sol-native-recovery/operator/source",
        "sourceManifestSHA256": "ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77f",
        "baseline": "/home/runner/work/_temp/sol-native-recovery/operator/baseline.json",
        "baselineSHA256": "a" * 64,
        "baselineBytes": 1024,
        "watchState": "/home/runner/work/_temp/sol-native-recovery/operator/watch-state.json",
        "worktree": "/home/runner/work/hugr-orchestra/hugr-orchestra",
        "executionHost": {
            "runID": 1,
            "jobID": 1,
            "attempt": 1,
            "workflowSource": "b" * 40,
            "branch": "sol-v10-transport",
        },
        "taskIntentSHA256": "ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26",
        "caseIdentity": {
            "path": "/home/runner/work/hugr-orchestra/hugr-orchestra",
            "device": 1,
            "inode": 1,
        },
    }


def controls(node):
    value = node["parameters"].get("checklist", [])
    return json.loads(value) if isinstance(value, str) else value


class WorkflowAddendumTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.original = json.loads(FIXTURE.read_text())

    def derive(self, original=None, binding=None):
        return M.derive(
            copy.deepcopy(self.original if original is None else original),
            copy.deepcopy(valid_binding() if binding is None else binding),
        )

    def test_valid_factory_returns_create_fields_without_mutating_original_case(self):
        before = copy.deepcopy(self.original)
        draft = self.derive()

        self.assertEqual(self.original, before)
        self.assertEqual(
            set(draft),
            {"name", "description", "nodes", "connections", "nodeGroups", "tags", "meta", "isArchived"},
        )
        self.assertNotIn("id", draft)
        self.assertNotIn("versionId", draft)
        self.assertNotIn("active", draft)
        self.assertNotIn("published", draft)
        self.assertNotIn("publishedVersionCanonicalJSONSHA256", draft)
        self.assertEqual(draft["description"], self.original["publishedVersion"]["description"])
        self.assertEqual(draft["connections"], self.original["publishedVersion"]["connections"])
        self.assertEqual(draft["nodeGroups"], self.original["publishedVersion"]["nodeGroups"])
        self.assertEqual(draft["tags"], self.original["publishedVersion"]["tags"])
        self.assertEqual(draft["isArchived"], self.original["publishedVersion"]["isArchived"])
        self.assertFalse(draft["meta"]["solControlAddendum"]["authorityCreated"])
        self.assertNotIn("ownerGrant", draft["meta"]["solControlAddendum"])
        self.assertNotIn("nativeApproval", draft["meta"]["solControlAddendum"])

    def test_six_parameters_and_original_rule_text_and_commands_are_preserved(self):
        draft = self.derive()
        original_version = self.original["publishedVersion"]
        original_nodes = original_version["nodes"]
        draft_nodes = draft["nodes"]

        self.assertEqual(M.parameters(draft), PARAMETERS)
        self.assertEqual([node["id"] for node in draft_nodes], [node["id"] for node in original_nodes])
        self.assertEqual(draft["meta"]["relay"]["sprint"]["brief"],
                         original_version["meta"]["relay"]["sprint"]["brief"])
        for index, original_node in enumerate(original_nodes):
            for key, value in original_node.items():
                if key != "parameters":
                    self.assertEqual(draft_nodes[index][key], value)
            for key, value in original_node.get("parameters", {}).items():
                if key != "checklist":
                    self.assertEqual(draft_nodes[index]["parameters"][key], value)

        original_checklists = [
            json.loads(node["parameters"].get("checklist", "[]"))
            for node in original_nodes[1:]
        ]
        for index, original_controls in enumerate(original_checklists):
            draft_controls = controls(draft_nodes[index + 1])
            for original_control in original_controls:
                retained = next(control for control in draft_controls if control["id"] == original_control["id"])
                self.assertEqual(retained.get("cmd"), original_control.get("cmd"))
                self.assertEqual(retained.get("assert"), original_control.get("assert"))
        self.assertEqual(len(original_checklists[0]) + len(original_checklists[1]) + len(original_checklists[2]), 4)

    def test_wp0_wp1_and_wp2_guards_wrap_the_original_pin_and_judge_in_order(self):
        draft = self.derive()
        wp0, wp1, wp2 = [controls(node) for node in draft["nodes"][1:]]

        self.assertEqual([control["id"] for control in wp0], ["ignored-baseline-verify"])
        self.assertEqual([control["id"] for control in wp1], ["ignored-overlay-verify", "git-pin-and-exact-overlay"])
        self.assertEqual(
            [control["id"] for control in wp2],
            ["tui-typecheck", "repo-guards", "ignored-before-judge", "diagnostic-regression-judge", "ignored-after-judge"],
        )
        pin = controls(self.original["publishedVersion"]["nodes"][2])[0]
        self.assertEqual(wp1[1]["cmd"], pin["cmd"])
        self.assertIsNone(wp2[3].get("cmd"))
        self.assertEqual(wp2[3]["paths"], WRITE_PATHS)

    def test_judge_still_requires_diff_and_blocking_and_has_exactly_two_write_paths(self):
        draft = self.derive()
        wp2 = controls(draft["nodes"][3])
        judges = [control for control in wp2 if control["id"] == "diagnostic-regression-judge"]

        self.assertEqual(len(judges), 1)
        self.assertIs(judges[0].get("diff"), True)
        self.assertIs(judges[0].get("blocking"), True)
        self.assertEqual(judges[0].get("paths"), WRITE_PATHS)
        self.assertEqual(len(judges[0]["paths"]), 2)

    def test_guard_controls_execute_the_pinned_bootstrap_with_manifest_and_owner_binding(self):
        binding = valid_binding()
        draft = self.derive(binding=binding)
        guards = [
            control
            for node in draft["nodes"][1:]
            for control in controls(node)
            if control["id"].startswith("ignored-")
        ]

        self.assertEqual(len(guards), 4)
        for guard in guards:
            argv = shlex.split(guard["cmd"])
            self.assertEqual(
                argv[:8],
                ["/usr/bin/bwrap", "--unshare-all", "--unshare-user", "--disable-userns",
                 "--die-with-parent", "--new-session", "--cap-drop", "ALL"],
            )
            self.assertEqual(argv[8:11], ["--ro-bind", "/", "/"])
            self.assertIn("--clearenv", argv)
            self.assertIn("--tmpfs", argv)
            self.assertIn("--", argv)
            inner = argv.index("--") + 1
            self.assertEqual(argv[inner:inner + 3], ["/usr/bin/python3", "-I", "-c"])
            self.assertEqual(argv[inner + 3], M.BOOTSTRAP)
            self.assertEqual(argv[inner + 4], binding["sourceDirectory"])
            self.assertEqual(argv[inner + 5], binding["sourceManifestSHA256"])
            self.assertEqual(argv[inner + 6], binding["baseline"])
            self.assertEqual(argv[inner + 7], binding["baselineSHA256"])
            self.assertEqual(argv[inner + 8], str(binding["baselineBytes"]))
            self.assertEqual(json.loads(argv[inner + 9])["executionHost"], binding["executionHost"])
            self.assertEqual(argv[inner + 10], binding["sourceDirectory"] + "/ignored_guard_r15.py")

    def test_bootstrap_rejects_source_mutation_and_requires_both_manifest_entrypoints_in_roster(self):
        bootstrap = M.BOOTSTRAP
        guard_source = (Path(__file__).parent / "ignored_guard_r15.py").read_text()

        # The emitted command runs this exact bootstrap, which pins manifest bytes,
        # every listed member, and the complete directory roster before execution.
        self.assertIn("hashlib.sha256(raw).hexdigest()==manifest_sha", bootstrap)
        self.assertIn("len(data)==row['bytes']", bootstrap)
        self.assertIn("hashlib.sha256(data).hexdigest()==row['sha256']", bootstrap)
        self.assertIn("actual==seen|{'source-manifest.json'}", bootstrap)
        self.assertIn("hashlib.sha256(raw).hexdigest()==expected", guard_source.replace(" ", ""))
        self.assertIn("hashlib.sha256(data).hexdigest()==row['sha256']", guard_source.replace(" ", ""))
        self.assertIn("actual == seen | {'source-manifest.json'}", guard_source)

        # `entrypoint` in the manifest must also identify a verified roster member;
        # a matching string alone must not make an omitted or substituted entrypoint valid.
        self.assertIn("manifest.get('entrypoint')=='coercion_addendum_r15.py'", bootstrap)
        self.assertIn("'coercion_addendum_r15.py'", bootstrap.split("entry==os.path.join(directory", 1)[-1].split("actual=set()", 1)[0])
        self.assertIn("'coercion_addendum_r15.py'", guard_source.split("need({'ignored_guard_r15.py'", 1)[-1].split("actual = set()", 1)[0])

    def test_rejects_original_case_with_ambiguous_control_count(self):
        changed = copy.deepcopy(self.original)
        checklist = changed["compiledSprint"]["work_packages"][2]["checklist"]
        checklist.append(copy.deepcopy(checklist[-1]))
        changed["compiledSprint"]["work_packages"][2]["checklist"] = checklist

        with self.assertRaises(ValueError):
            self.derive(original=changed)

    def test_rejects_original_case_with_missing_diff_or_blocking_gate(self):
        for field in ("diff", "blocking"):
            with self.subTest(field=field):
                changed = copy.deepcopy(self.original)
                judge = changed["compiledSprint"]["work_packages"][2]["checklist"][-1]
                judge[field] = False
                with self.assertRaises(ValueError):
                    self.derive(original=changed)

    def test_rejects_untrusted_or_noncanonical_owner_paths(self):
        for path in (
            "/home/runner/work/_temp/sol-native-recovery/operator/source with spaces",
            "/home/runner/work/_temp/sol-native-recovery/operator/../outside/source",
            "/home/runner/work/_temp/sol-native-recovery/operator/source;touch-pwned",
            "/home/runner/work/hugr-orchestra/hugr-orchestra/source",
        ):
            with self.subTest(path=path):
                binding = valid_binding()
                binding["sourceDirectory"] = path
                with self.assertRaises(ValueError):
                    self.derive(binding=binding)

    def test_rejects_missing_or_extra_owner_binding_fields(self):
        binding = valid_binding()
        binding.pop("baselineSHA256")
        with self.assertRaises(ValueError):
            self.derive(binding=binding)

        binding = valid_binding()
        binding["ownerGrant"] = True
        with self.assertRaises(ValueError):
            self.derive(binding=binding)


if __name__ == "__main__":
    unittest.main()
