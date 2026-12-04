"""Acceptance tests for the pure, unpublished Relay workflow draft factory."""
import copy
import json
from pathlib import Path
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
GETTER_SHA256 = "d65770b50b2975067a2a8d4a634a70e5a96a47b0d4163d70534cc67016ba1c82"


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


def node_by_id(document, node_id):
    return next(node for node in document["nodes"] if node["id"] == node_id)


def work_package_by_id(document, package_id):
    return next(package for package in document["meta"]["relay"]["sprint"]["work_packages"]
                if package["id"] == package_id)


class WorkflowAddendumTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.original = json.loads(FIXTURE.read_text())

    def derive(self, original=None, binding=None):
        return M.derive(
            copy.deepcopy(self.original if original is None else original),
            copy.deepcopy(valid_binding() if binding is None else binding),
        )

    def test_valid_factory_returns_source_only_draft_without_mutating_original_case(self):
        before = copy.deepcopy(self.original)
        fixture_before = FIXTURE.read_bytes()
        draft = self.derive()

        self.assertEqual(self.original, before)
        self.assertEqual(FIXTURE.read_bytes(), fixture_before)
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
        addendum = draft["meta"]["solControlAddendum"]
        self.assertFalse(addendum["authorityCreated"])
        self.assertTrue(addendum["sourceEvidenceOnly"])
        self.assertFalse(addendum["productGuardChecksAdded"])
        self.assertNotIn("ownerGrant", addendum)
        self.assertNotIn("nativeApproval", addendum)

    def test_six_parameters_and_original_rules_commands_and_judge_are_preserved(self):
        draft = self.derive()
        original_version = self.original["publishedVersion"]
        original_nodes = original_version["nodes"]
        draft_nodes = draft["nodes"]

        self.assertEqual(M.parameters(draft), PARAMETERS)
        self.assertEqual([node["id"] for node in draft_nodes], [node["id"] for node in original_nodes])
        self.assertEqual(draft["meta"]["relay"]["sprint"]["brief"],
                         original_version["meta"]["relay"]["sprint"]["brief"])
        for index, original_node in enumerate(original_nodes):
            draft_node = draft_nodes[index]
            for key, value in original_node.items():
                if key != "parameters":
                    self.assertEqual(draft_node[key], value)
            for key, value in original_node.get("parameters", {}).items():
                if key == "checklist":
                    continue
                if original_node["id"] == "candidate.contract" and key == "text":
                    self.assertTrue(draft_node["parameters"][key].startswith(value))
                    continue
                if original_node["id"] == "acceptance.verify" and key == "instructions":
                    self.assertTrue(draft_node["parameters"][key].startswith(value))
                    continue
                self.assertEqual(draft_node["parameters"][key], value)

        original_sprint = self.original["publishedVersion"]["meta"]["relay"]["sprint"]["work_packages"]
        for package_id in ("candidate.contract", "candidate.prepare", "acceptance.verify"):
            original_package = next(package for package in original_sprint if package["id"] == package_id)
            draft_package = work_package_by_id(draft, package_id)
            for key, value in original_package.items():
                if key == "checklist":
                    continue
                if package_id == "candidate.contract" and key == "text":
                    self.assertTrue(draft_package[key].startswith(value))
                    continue
                if package_id == "acceptance.verify" and key == "instructions":
                    self.assertTrue(draft_package[key].startswith(value))
                    continue
                self.assertEqual(draft_package[key], value)

        for index, package_id in enumerate(("candidate.contract", "candidate.prepare", "acceptance.verify")):
            self.assertEqual(controls(node_by_id(draft, package_id)),
                             work_package_by_id(draft, package_id).get("checklist", []))

        original_acceptance = next(package for package in self.original["compiledSprint"]["work_packages"]
                                   if package["id"] == "acceptance.verify")
        original_judge = original_acceptance["checklist"][-1]
        draft_judge = controls(node_by_id(draft, "acceptance.verify"))[-1]
        self.assertTrue(draft_judge["judge"].startswith(original_judge["judge"]))
        self.assertIs(draft_judge.get("blocking"), True)
        self.assertIs(draft_judge.get("diff"), True)
        self.assertEqual(draft_judge.get("paths"), WRITE_PATHS)
        self.assertEqual(len(draft_judge["paths"]), 2)

    def test_wp_checklists_retain_only_original_controls_in_original_order(self):
        draft = self.derive()
        wp0 = controls(node_by_id(draft, "candidate.contract"))
        wp1 = controls(node_by_id(draft, "candidate.prepare"))
        wp2 = controls(node_by_id(draft, "acceptance.verify"))

        self.assertEqual(wp0, [])
        self.assertEqual([control["id"] for control in wp1], ["git-pin-and-exact-overlay"])
        self.assertEqual(
            [control["id"] for control in wp2],
            ["tui-typecheck", "repo-guards", "diagnostic-regression-judge"],
        )
        for control in [*wp0, *wp1, *wp2]:
            self.assertFalse(control["id"].startswith("ignored-"))
        self.assertNotIn("cmd", wp2[2])
        original_controls = [
            *controls(self.original["publishedVersion"]["nodes"][2]),
            *controls(self.original["publishedVersion"]["nodes"][3]),
        ]
        draft_controls = {control["id"]: control for control in [*wp1, *wp2]}
        for original_control in original_controls:
            control = draft_controls[original_control["id"]]
            self.assertEqual(control.get("cmd"), original_control.get("cmd"))
            self.assertEqual(control.get("assert"), original_control.get("assert"))

    def test_c1_judge_and_c2_policy_cover_coercion_and_both_publication_gates(self):
        draft = self.derive()
        original_judge = controls(self.original["publishedVersion"]["nodes"][3])[-1]["judge"]
        judge = controls(node_by_id(draft, "acceptance.verify"))[-1]["judge"]
        self.assertTrue(judge.startswith(original_judge))
        for clause in (
            "Symbol.toPrimitive",
            "presence or absence of named toString/valueOf methods",
            "coerces more than once per invocation",
            "discards a successful custom conversion result",
            "thrown getter value",
            "identical TypeError object",
            "zero generic coercion attempts",
        ):
            self.assertIn(clause, judge)

        contract = node_by_id(draft, "candidate.contract")["parameters"]["text"]
        acceptance = node_by_id(draft, "acceptance.verify")["parameters"]["instructions"]
        contract_addendum = contract[len(node_by_id(self.original["publishedVersion"], "candidate.contract")["parameters"]["text"]):]
        acceptance_addendum = acceptance[len(node_by_id(self.original["publishedVersion"], "acceptance.verify")["parameters"]["instructions"]):]
        self.assertEqual(contract_addendum, acceptance_addendum)
        for policy in (contract, acceptance):
            for clause in (
                "beforeSigningC AND beforePublicationC",
                "original non-Error-sentinel C2 gate",
                "qualified additive TypeError getter gate",
                "CandidateC2WithGetter",
                "state.additiveC2",
                "getterSourceQualification",
                GETTER_SHA256,
                "original and TypeError probe PASS receipts",
                "fresh H3",
                "before-publication gate",
                "zero coercion attempts",
            ):
                self.assertIn(clause, policy)

    def test_metadata_marks_authority_and_product_guards_as_not_created(self):
        addendum = self.derive()["meta"]["solControlAddendum"]
        self.assertIs(addendum["authorityCreated"], False)
        self.assertIs(addendum["sourceEvidenceOnly"], True)
        self.assertIs(addendum["productGuardChecksAdded"], False)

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

        # The manifest entrypoint must be a verified roster member, not just a matching string.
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
