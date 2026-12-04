"""Bind the separate TypeError getter result to the existing C2 publication gates."""
from pathlib import Path, PurePosixPath

PROBE_NAME = "candidate-typeerror-readback.json"
PUBLICATION_SCHEMA = "sol-tail-typeerror-publication-r15"
GATE_SCHEMA = "sol-tail-typeerror-publication-boundary-r15"
STAGES = (("before-signing", "beforeSigningHeld"), ("before-publication", "beforePublicationHeld"))


def need(value, message):
    if not value:
        raise ValueError("Tail TypeError addendum: " + message)


def qualified(state, qualification_raw, getter_context, getter_entry):
    """Associate the separately hosted oracle qualification with the accepted work card."""
    addition = state.get("additiveC2")
    need((addition is None) == (qualification_raw is None), "qualification and work card must agree")
    if addition is None:
        return None
    support = getter_context["support"]
    readback = getter_entry.bound_qualification(getter_context, support.exact_json(qualification_raw))
    recorded = addition["qualification"]
    reviewers = [item for item in addition["reviewerFiles"]
                 if PurePosixPath(item["path"]).name.endswith("-qualification-results.json")]
    need(len(reviewers) == 1 and reviewers[0]["sha256"] == readback["readbackSHA256"]
         and all(recorded[key] == readback[key] for key in
                 ("sourceManifestSHA256", "sourceCommit", "runID", "jobID", "attempt"))
         and recorded["testsRun"] == readback["controlCount"], "original work card qualification differs")
    return readback


def gate_record(stage, legacy, verified, receipt_raw, support):
    return {"schema": GATE_SCHEMA, "stage": stage, "outcome": "PASS", "getterProof": verified,
            "getterReceiptSHA256": support.sha(receipt_raw),
            "originalC2GateSHA256": support.sha(support.encoded(legacy)),
            "originalHeldSHA256": legacy["originalHeldSHA256"], "currentHeldSHA256": legacy["currentHeldSHA256"],
            "attestationSHA256": legacy["attestationSHA256"], "payloadDigest": legacy["payloadDigest"],
            "envelopeSHA256": legacy["envelopeSHA256"], "custody": legacy["custody"]}


def check_publication(value, publication, original_held_raw, qualification_raw, original_sidecar,
                      getter_context, getter_entry, legacy_c2):
    """Replay the addendum against the exact original C2 gate inputs and installed C."""
    support = getter_context["support"]
    need(publication.get("installed") is True and value.get("schema") == PUBLICATION_SCHEMA
         and value["payloadDigest"] == publication["payloadDigest"] == original_sidecar["payloadDigest"]
         and value["envelopeSHA256"] == publication["envelopeSHA256"] == original_sidecar["envelopeSHA256"]
         and value["envelopePath"] == publication["envelopePath"] == original_sidecar["envelopePath"]
         and value["originalC2PublicationSHA256"] == support.sha(support.encoded(original_sidecar))
         and value["qualificationSHA256"] == support.sha(qualification_raw),
         "published C, frozen C2 sidecar or getter qualification differs")
    qualification = support.exact_json(qualification_raw)
    receipt_raw = getter_entry.unasset(value["candidateReceipt"])
    receipt = support.exact_json(receipt_raw)
    attestation_raw = legacy_c2.unasset(original_sidecar["evidence"]["attestation"], support)
    need(len(value["gates"]) == len(original_sidecar["gates"]) == len(STAGES),
         "both original and additive signing boundaries required")
    for i, (stage, name) in enumerate(STAGES):
        old = original_sidecar["gates"][i]
        current_raw = legacy_c2.unasset(original_sidecar["evidence"][name], support)
        verified = getter_entry.verify_probe(getter_context, receipt, original_held_raw, current_raw,
                                            attestation_raw, qualification)
        need(old["stage"] == stage and old["outcome"] == "PASS"
             and old["originalHeldSHA256"] == support.sha(original_held_raw)
             and old["currentHeldSHA256"] == support.sha(current_raw)
             and old["attestationSHA256"] == support.sha(attestation_raw)
             and old["payloadDigest"] == publication["payloadDigest"]
             and old["envelopeSHA256"] == (None if i == 0 else publication["envelopeSHA256"])
             and value["gates"][i] == gate_record(stage, old, verified, receipt_raw, support),
             "addendum and original C2 receipts differ at " + stage)
    return value


class CandidateC2WithGetter:
    """Preserve the frozen C2 gate and require its additional predicate synchronously."""

    def __init__(self, original, getter, raw, source_proof, legacy_c2):
        self.original = original
        self.context = getter["context"]
        self.entry = getter["entry"]
        self.support = self.context["support"]
        self.raw_qualification = raw
        self.qualification = self.support.exact_json(raw)
        self.source_proof = source_proof
        self.legacy_c2 = legacy_c2
        self.getter_records = []

    def candidate_path(self, prior_c2_path):
        challenge = prior_c2_path.name.removeprefix("c2-supplement-candidate-r14-")
        return prior_c2_path.with_name("c2-typeerror-candidate-r15-" + challenge)

    def verify(self, receipt_raw, original_raw, held_raw, attestation_raw):
        proof = self.entry.verify_probe(self.context, self.support.exact_json(receipt_raw), original_raw, held_raw,
                                       attestation_raw, self.qualification)
        need(proof["sourceQualification"] == self.source_proof, "live candidate qualification changed")
        return proof

    def probe(self, namespace):
        result = self.original.probe(namespace)
        if result["outcome"] != "PASS":
            return result
        directory, prior_path, held_raw, _, attestation_raw, boundary = self.original.inputs(namespace)
        output = self.candidate_path(prior_path)
        receipt = self.entry.probe(self.context, output, directory / "held-candidate-observation.json",
                                   self.support.sha(held_raw), directory / "candidate-diagnostic-attestation.json",
                                   self.support.sha(attestation_raw), self.qualification)
        receipt_raw, _ = self.support.read_regular(output / PROBE_NAME)
        need(self.support.exact_json(receipt_raw) == receipt, "actual retained getter receipt differs")
        _, prior_after, original_after, current_after, attestation_after, boundary_after = self.original.inputs(namespace)
        need(prior_path == prior_after and held_raw == original_after and attestation_raw == attestation_after
             and boundary == boundary_after, "held candidate changed during the additive probe")
        proof = None
        if receipt["outcome"] == "PASS":
            proof = self.verify(receipt_raw, original_after, current_after, attestation_after)
        return dict(result, getterAddendum={"outcome": receipt["outcome"], "candidateReceiptPath": str(output / PROBE_NAME),
                                            "candidateReceiptSHA256": self.support.sha(receipt_raw), "proof": proof})

    def gate(self, stage, namespace, payload_digest, envelope_raw=None):
        directory, prior_path, held_raw, _, attestation_raw, _ = self.original.inputs(namespace)
        receipt_raw, receipt_file = self.support.read_regular(self.candidate_path(prior_path) / PROBE_NAME)
        need(self.support.exact_json(receipt_raw)["outcome"] == "PASS", "actual getter probe must pass first")
        old = self.original.gate(stage, namespace, payload_digest, envelope_raw)
        held_at_gate, current_file = self.support.read_regular(Path(old["currentHeldFile"]["path"]), old["currentHeldSHA256"])
        need(current_file == old["currentHeldFile"] and old["originalHeldSHA256"] == self.support.sha(held_raw)
             and old["attestationSHA256"] == self.support.sha(attestation_raw),
             "original C2 gate does not bind this getter input")
        verified = self.verify(receipt_raw, held_raw, held_at_gate, attestation_raw)
        saved = gate_record(stage, old, verified, receipt_raw, self.support)
        if self.getter_records:
            need(self.getter_records[0]["getterReceiptSHA256"] == saved["getterReceiptSHA256"]
                 and self.getter_records[0]["getterProof"] == verified
                 and self.getter_records[0]["custody"] == saved["custody"],
                 "getter proof changed across signing")
        self.support.recheck({"getterReceipt": receipt_file})
        self.support.save_new(directory / ("candidate-typeerror-" + stage + ".json"), self.support.encoded(saved))
        self.getter_records.append(saved)
        return old

    def published(self, namespace, publication):
        return self.original.published(namespace, publication)

    def getter_publication(self, namespace, publication, original_sidecar):
        support = self.support
        directory = Path(namespace["evidence_dir"])
        prior_path = Path(original_sidecar["gates"][0]["candidateReceiptFile"]["path"]).parent
        candidate_path = self.candidate_path(prior_path) / PROBE_NAME
        receipt_raw, _ = support.read_regular(candidate_path)
        for record in self.getter_records:
            saved, _ = support.read_regular(directory / ("candidate-typeerror-" + record["stage"] + ".json"))
            need(saved == support.encoded(record), "retained getter gate changed after publication")
        value = {"schema": PUBLICATION_SCHEMA, "candidateReceipt": self.entry.bound_assets(receipt_raw),
                 "payloadDigest": publication["payloadDigest"], "envelopeSHA256": publication["envelopeSHA256"],
                 "envelopePath": publication["envelopePath"], "qualificationSHA256": support.sha(self.raw_qualification),
                 "originalC2PublicationSHA256": support.sha(support.encoded(original_sidecar)), "gates": self.getter_records}
        return check_publication(value, publication, namespace["held_raw"], self.raw_qualification, original_sidecar,
                                 self.context, self.entry, self.legacy_c2)


CONTROL_PROBE_NAME = "candidate-coercion-readback.json"
CONTROL_PUBLICATION_SCHEMA = "sol-tail-coercion-publication-r15"
CONTROL_GATE_SCHEMA = "sol-tail-coercion-publication-boundary-r15"


def qualified_control(state, qualification_raw, control, handoff, getter_proof, *, read_baseline=None, read_public_install=None):
    addition = state.get("controlAddendum")
    need((addition is None) == (qualification_raw is None), "control work card and qualification must agree")
    if addition is None:
        need(control is None, "qualified control source requires accepted native addendum")
        return None
    need(control is not None and getter_proof is not None and callable(handoff.get("env", {}).get("checkControlAddendumProof")),
         "qualified native addendum checker, source, and prior getter qualification required")
    support, entry = control["context"]["support"], control["entry"]
    proof_raw = control["context"]["getter"].unasset(addition)
    checker = handoff["env"]["checkControlAddendumProof"]
    if read_baseline is None and read_public_install is None:
        checked = checker(proof_raw)
    else:
        need(callable(read_baseline) and callable(read_public_install),
             "Both indexed baseline and public install resolvers required")
        checked = checker(proof_raw, read_baseline=read_baseline, read_public_install=read_public_install)
    qualified = entry.bound_qualification(control["context"], support.exact_json(qualification_raw))
    need(checked["proofSHA256"] == support.sha(proof_raw)
         and checked["qualificationSHA256"] == support.sha(qualification_raw)
         and checked["sourceManifestSHA256"] == control["context"]["manifestSHA256"]
         and qualified["sourceManifestSHA256"] == checked["sourceManifestSHA256"]
         and qualified["controlCount"] == 4, "native addendum and four-control qualification differ")
    return {"nativeProof": checked, "sourceQualification": qualified}


def bind_control_contexts(control, getter, c2_package, proof):
    """Bind one isolated checked H3 boundary to all three proof consumers."""
    need(control is not None and proof is not None, "qualified control proof required for H3 adaptation")
    gate, control_context, provenance = control["entry"].bind_control_context(
        control["context"], c2_package["gate"], proof["nativeProof"])
    getter_context = dict(getter["context"], gate=gate)
    need(control_context["getterContext"]["gate"] is gate, "getter and coercion must use the same H3 boundary")
    return (dict(c2_package, gate=gate), dict(getter, context=getter_context),
            dict(control, context=control_context, boundaryProvenance=provenance))


def match_control_boundary(verified, native_proof):
    boundary = verified["boundary"]
    need(all(boundary.get(key) == native_proof.get(key) and boundary.get(key) is not None
             for key in ("planRevisionID", "contextRecordID", "contextHash")),
         "Actual held Task does not bind the newly accepted Plan and CURRENT")


def control_gate_record(stage, legacy, verified, receipt_raw, support):
    return {"schema": CONTROL_GATE_SCHEMA, "stage": stage, "outcome": "PASS", "coercionProof": verified,
            "coercionReceiptSHA256": support.sha(receipt_raw),
            "originalC2GateSHA256": support.sha(support.encoded(legacy)),
            "originalHeldSHA256": legacy["originalHeldSHA256"], "currentHeldSHA256": legacy["currentHeldSHA256"],
            "attestationSHA256": legacy["attestationSHA256"], "payloadDigest": legacy["payloadDigest"],
            "envelopeSHA256": legacy["envelopeSHA256"], "custody": legacy["custody"]}


def check_control_publication(value, publication, original_held_raw, qualification_raw, original_sidecar,
                              getter_sidecar, getter_qualification_raw, control, legacy_c2):
    """Replay both live candidate predicates at both original fresh-H3 C2 boundaries."""
    entry, context = control["entry"], control["context"]
    support, getter = context["support"], context["getter"]
    need(publication.get("installed") is True and value.get("schema") == CONTROL_PUBLICATION_SCHEMA
         and value["payloadDigest"] == publication["payloadDigest"] == original_sidecar["payloadDigest"]
         and value["envelopeSHA256"] == publication["envelopeSHA256"] == original_sidecar["envelopeSHA256"]
         and value["envelopePath"] == publication["envelopePath"] == original_sidecar["envelopePath"]
         and value["originalC2PublicationSHA256"] == support.sha(support.encoded(original_sidecar))
         and value["getterPublicationSHA256"] == support.sha(support.encoded(getter_sidecar))
         and value["qualificationSHA256"] == support.sha(qualification_raw)
         and value.get("boundaryProvenance") == control["boundaryProvenance"], "control publication binding differs")
    raw = getter.unasset(value["candidateReceipt"])
    receipt = support.exact_json(raw)
    getter_raw = getter.unasset(getter_sidecar["candidateReceipt"])
    qualification = support.exact_json(qualification_raw)
    getter_qualification = support.exact_json(getter_qualification_raw)
    attestation_raw = legacy_c2.unasset(original_sidecar["evidence"]["attestation"], support)
    need(len(value["gates"]) == len(original_sidecar["gates"]) == len(STAGES), "both live H3 boundaries required")
    for index, (stage, key) in enumerate(STAGES):
        old = original_sidecar["gates"][index]
        current_raw = legacy_c2.unasset(original_sidecar["evidence"][key], support)
        verified = entry.verify_probe(context, receipt, original_held_raw, current_raw, attestation_raw,
                                      qualification, getter_raw, getter_qualification)
        need(old["stage"] == stage and old["outcome"] == "PASS"
             and old["originalHeldSHA256"] == support.sha(original_held_raw)
             and old["currentHeldSHA256"] == support.sha(current_raw)
             and old["attestationSHA256"] == support.sha(attestation_raw)
             and old["payloadDigest"] == publication["payloadDigest"]
             and old["envelopeSHA256"] == (None if index == 0 else publication["envelopeSHA256"])
             and value["gates"][index] == control_gate_record(stage, old, verified, raw, support),
             "coercion candidate or fresh H3 differs at " + stage)
    return value


class CandidateC2WithControl:
    def __init__(self, original, control, raw, source_proof, legacy_c2):
        self.original, self.control, self.raw_qualification = original, control, raw
        self.entry, self.context = control["entry"], control["context"]
        self.support = self.context["support"]
        self.qualification = self.support.exact_json(raw)
        self.source_proof, self.legacy_c2, self.records = source_proof, legacy_c2, []

    def candidate_path(self, prior):
        challenge = prior.name.removeprefix("c2-supplement-candidate-r14-")
        return prior.with_name("coercion-candidate-r15-" + challenge)

    def verify(self, raw, original_raw, current_raw, attestation_raw, getter_raw):
        result = self.entry.verify_probe(self.context, self.support.exact_json(raw), original_raw, current_raw,
            attestation_raw, self.qualification, getter_raw, self.original.qualification)
        need(result["sourceQualification"] == self.source_proof["sourceQualification"], "coercion qualification changed")
        match_control_boundary(result, self.source_proof["nativeProof"])
        return result

    def probe(self, namespace):
        result = self.original.probe(namespace)
        if result["outcome"] != "PASS" or result.get("getterAddendum", {}).get("outcome") != "PASS":
            return result
        directory, prior, held, _, attestation, boundary = self.original.original.inputs(namespace)
        getter_raw, _ = self.support.read_regular(self.original.candidate_path(prior) / PROBE_NAME)
        output = self.candidate_path(prior)
        receipt = self.entry.probe(self.context, output, directory / "held-candidate-observation.json",
            self.support.sha(held), directory / "candidate-diagnostic-attestation.json", self.support.sha(attestation),
            self.qualification, getter_raw, self.original.qualification)
        raw, _ = self.support.read_regular(output / CONTROL_PROBE_NAME)
        need(self.support.exact_json(raw) == receipt and receipt.get("outcome") == "PASS",
             "retained coercion candidate receipt must actually pass")
        _, prior_after, original_after, current_after, attestation_after, boundary_after = self.original.original.inputs(namespace)
        need(prior == prior_after and held == original_after and attestation == attestation_after
             and boundary == boundary_after, "held candidate changed during coercion probe")
        proof = self.verify(raw, original_after, current_after, attestation_after, getter_raw)
        return dict(result, controlAddendum={"outcome": receipt["outcome"], "candidateReceiptPath": str(output / CONTROL_PROBE_NAME),
                                             "candidateReceiptSHA256": self.support.sha(raw), "proof": proof})

    def gate(self, stage, namespace, payload_digest, envelope_raw=None):
        directory, prior, held, pre_gate_current, attestation, _ = self.original.original.inputs(namespace)
        raw, receipt_file = self.support.read_regular(self.candidate_path(prior) / CONTROL_PROBE_NAME)
        getter_raw, getter_file = self.support.read_regular(self.original.candidate_path(prior) / PROBE_NAME)
        need(self.support.exact_json(raw).get("outcome") == "PASS", "actual coercion candidate must pass")
        prechecked = self.verify(raw, held, pre_gate_current, attestation, getter_raw)
        self.support.recheck({"coercionReceipt": receipt_file, "getterReceipt": getter_file})
        old = self.original.gate(stage, namespace, payload_digest, envelope_raw)
        current, current_file = self.support.read_regular(Path(old["currentHeldFile"]["path"]), old["currentHeldSHA256"])
        need(current_file == old["currentHeldFile"] and old["originalHeldSHA256"] == self.support.sha(held)
             and old["attestationSHA256"] == self.support.sha(attestation), "fresh H3 boundary differs")
        verified = self.verify(raw, held, current, attestation, getter_raw)
        need(verified == prechecked, "coercion proof changed while acquiring the signing boundary")
        saved = control_gate_record(stage, old, verified, raw, self.support)
        if self.records:
            need(self.records[0]["coercionReceiptSHA256"] == saved["coercionReceiptSHA256"]
                 and self.records[0]["coercionProof"] == verified and self.records[0]["custody"] == saved["custody"],
                 "coercion proof changed across signing")
        self.support.recheck({"coercionReceipt": receipt_file, "getterReceipt": getter_file})
        self.support.save_new(directory / ("candidate-coercion-" + stage + ".json"), self.support.encoded(saved))
        self.records.append(saved)
        return old

    def published(self, namespace, publication):
        return self.original.published(namespace, publication)

    def getter_publication(self, namespace, publication, original_sidecar):
        return self.original.getter_publication(namespace, publication, original_sidecar)

    def control_publication(self, namespace, publication, original_sidecar, getter_sidecar):
        directory = Path(namespace["evidence_dir"])
        prior = Path(original_sidecar["gates"][0]["candidateReceiptFile"]["path"]).parent
        raw, _ = self.support.read_regular(self.candidate_path(prior) / CONTROL_PROBE_NAME)
        for record in self.records:
            saved, _ = self.support.read_regular(directory / ("candidate-coercion-" + record["stage"] + ".json"))
            need(saved == self.support.encoded(record), "retained coercion gate changed")
        value = {"schema": CONTROL_PUBLICATION_SCHEMA, "candidateReceipt": self.context["getter"].bound_assets(raw),
                 "payloadDigest": publication["payloadDigest"], "envelopeSHA256": publication["envelopeSHA256"],
                 "envelopePath": publication["envelopePath"], "qualificationSHA256": self.support.sha(self.raw_qualification),
                 "originalC2PublicationSHA256": self.support.sha(self.support.encoded(original_sidecar)),
                 "getterPublicationSHA256": self.support.sha(self.support.encoded(getter_sidecar)),
                 "boundaryProvenance": self.control["boundaryProvenance"], "gates": self.records}
        return check_control_publication(value, publication, namespace["held_raw"], self.raw_qualification,
            original_sidecar, getter_sidecar, self.original.raw_qualification, self.control, self.legacy_c2)
