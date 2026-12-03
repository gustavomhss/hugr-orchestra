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
