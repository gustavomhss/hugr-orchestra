"""Qualified C2 integration at both C publication boundaries; no import-time action."""
import base64
import json
from pathlib import Path
import re
from types import SimpleNamespace

C2_MANIFEST_SHA256 = "ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b"
C2_QUALIFICATION_SHA256 = "1d156d7b0ae4fcfd1e919320ccf1abaef88f6d9ba15f2c9e632641a2dd1f69e6"
C2_GATE_SHA256 = "f7356c1ba218a386f908f508dffd4128da77fb7ac5ee0bd040229aa06bf0335c"
C2_QUALIFIER_SHA256 = "01b967350195f9948d3220604f73b1aab77941710294afbf85298d08265a6bb6"
ROOT = Path("/home/runner/work/_temp/sol-native-recovery")
SOURCE_DIRECTORY = ROOT / "operator/c2-supplement-source-r14"
CANDIDATE_SOURCE_SHA256 = "5d4ed1975391cfea2cd92f68fe77b3f44b29f2467856fd75c6a44898d2300592"
REMOTE_HOOK = '''
def _r14_c2_gate(stage, payload_digest, envelope_raw=None):
    return _r14_c2_runtime.gate(stage, globals(), payload_digest, envelope_raw)

def _r14_c2_probe():
    return _r14_c2_runtime.probe(globals())
'''

def need(value, message):
    if not value:
        raise ValueError("Tail C2: " + message)

def qualified(context, support, gate, qualification_raw):
    need(context["manifestSHA256"] == C2_MANIFEST_SHA256
         and support.sha(context["manifestRaw"]) == C2_MANIFEST_SHA256
         and support.sha(context["files"]["candidate_gate_r14.py"]) == C2_GATE_SHA256
         and support.sha(context["files"]["qualification_r14.py"]) == C2_QUALIFIER_SHA256,
         "complete qualified C2 source differs")
    need(type(qualification_raw) is bytes and support.sha(qualification_raw) == C2_QUALIFICATION_SHA256,
         "actual acquired C2 qualification descriptor differs")
    return gate.qualification_r14.validate(support.exact_json(qualification_raw), C2_MANIFEST_SHA256,
                                           decode=support.exact_json)

def compose_candidate(original, sha):
    """Three unique source insertions; the existing signature and C envelope stay exact."""
    need(sha(original.encode()) == CANDIDATE_SOURCE_SHA256, "historical candidate publisher source differs")
    changes = (
        ("    payload_digest = digest(raw)\n",
         '    payload_digest = digest(raw)\n    _r14_c2_gate("before-signing", payload_digest)\n'),
        ("    save_new(target, envelope_raw, raw=True)\n",
         '    _r14_c2_gate("before-publication", payload_digest, envelope_raw)\n    save_new(target, envelope_raw, raw=True)\n'),
        ('elif phase == "publish":\n    result = publish()\n',
         'elif phase == "supplement":\n    result = _r14_c2_probe()\nelif phase == "publish":\n    result = publish()\n'),
    )
    result = original
    for old, new in changes:
        need(result.count(old) == 1, "candidate publisher composition anchor differs")
        result = result.replace(old, new)
    restored = result
    for old, new in reversed(changes):
        need(restored.count(new) == 1, "candidate publisher reverse composition differs")
        restored = restored.replace(new, old)
    need(restored == original, "candidate publisher changed outside the explicit C2 seams")
    return REMOTE_HOOK + "\n" + result

def asset(raw, support):
    need(type(raw) is bytes and 0 < len(raw) <= 32 * 1024 * 1024, "bounded exact evidence asset required")
    return {"bytes": len(raw), "sha256": support.sha(raw), "base64": base64.b64encode(raw).decode()}

def unasset(value, support):
    need(type(value) is dict and set(value) == {"bytes", "sha256", "base64"}, "exact C2 evidence asset required")
    raw = base64.b64decode(value["base64"], validate=True)
    need(type(value["bytes"]) is int and 0 < len(raw) == value["bytes"] <= 32 * 1024 * 1024
         and support.sha(raw) == value["sha256"], "C2 evidence asset bytes differ")
    return raw

def check_publication(value, publication, original_held_raw, qualification_raw, support, gate):
    """Replay both actual predicates from retained raw inputs; never calls a provider or native API."""
    need(value.get("schema") == "sol-tail-c2-publication-readback-r14"
         and value.get("sourceManifestSHA256") == C2_MANIFEST_SHA256
         and value.get("qualificationReadbackSHA256") == C2_QUALIFICATION_SHA256
         and support.sha(qualification_raw) == C2_QUALIFICATION_SHA256
         and value.get("nativeAuthorityCreated") is False and value.get("c4Resolved") is False,
         "actual C2 publication sidecar required")
    need(value["payloadDigest"] == publication["payloadDigest"]
         and value["envelopeSHA256"] == publication["envelopeSHA256"]
         and value["envelopePath"] == publication["envelopePath"] and publication.get("installed") is True,
         "C2 sidecar does not bind the actual published envelope")
    inputs = value["evidence"]
    need(set(inputs) == {"candidateReceipt", "attestation", "beforeSigningHeld", "beforePublicationHeld"},
         "complete retained C2 gate evidence roster required")
    raws = {key: unasset(item, support) for key, item in inputs.items()}
    receipt = support.exact_json(raws["candidateReceipt"])
    records = value["gates"]
    need(type(records) is list and len(records) == 2, "both actual C2 publication gates required")
    for position, (stage, name) in enumerate((("before-signing", "beforeSigningHeld"),
                                            ("before-publication", "beforePublicationHeld"))):
        record = records[position]
        replay = gate.require_before_publication(receipt, original_held_raw, raws[name], raws["attestation"],
            C2_MANIFEST_SHA256, qualification_raw, decode=support.exact_json)
        need(record["schema"] == "sol-tail-c2-publication-boundary-r14" and record["stage"] == stage
             and record["outcome"] == "PASS" and record["gate"] == replay
             and record["sourceManifestSHA256"] == C2_MANIFEST_SHA256
             and record["qualificationReadbackSHA256"] == C2_QUALIFICATION_SHA256
             and record["originalHeldSHA256"] == support.sha(original_held_raw)
             and record["currentHeldSHA256"] == record["currentHeldFile"]["sha256"] == support.sha(raws[name])
             and record["currentHeldFile"]["bytes"] == len(raws[name])
             and record["candidateReceiptRawSHA256"] == record["candidateReceiptFile"]["sha256"] ==
                 support.sha(raws["candidateReceipt"])
             and record["attestationSHA256"] == support.sha(raws["attestation"])
             and record["payloadDigest"] == publication["payloadDigest"]
             and record["envelopeSHA256"] == (None if position == 0 else publication["envelopeSHA256"])
             and record["nativeAuthorityCreated"] is False and record["c4Resolved"] is False,
             "retained C2 gate cannot be reproduced for this publication")
    need(records[0]["gate"] == records[1]["gate"] and records[0]["custody"] == records[1]["custody"]
         and records[0]["custody"].get("exclusiveDirectoryObserved") is True
         and records[0]["custody"].get("helperSHA256") ==
             "43189047799fe57c744a6eeb5cdc0d43a535e0807128f5f71215d07fc7675c0f"
         and type(records[0]["custody"].get("parentPID")) is int
         and records[0]["custody"]["parentPID"] > 0,
         "two gates do not retain one bound candidate/custody")
    return value

class CandidateC2:
    def __init__(self, context, support, gate, qualification_raw, verify_custody):
        self.context, self.support, self.gate_module = context, support, gate
        self.qualification_raw, self.verify_custody = qualification_raw, verify_custody
        self.source_qualification = qualified(context, support, gate, qualification_raw)
        self.records = []
        self.custody = None

    def custody_now(self):
        value = self.verify_custody()
        need(value.get("exclusiveDirectoryObserved") is True, "existing custody lock is required")
        if self.custody is None:
            self.custody = value
        need(value == self.custody, "custody helper or parent changed")
        return value

    def inputs(self, namespace):
        self.custody_now()
        support, gate = self.support, self.gate_module
        current = namespace["refresh"]()
        attestation = namespace["attestation_readback"]()
        directory = Path(namespace["evidence_dir"])
        original_raw = namespace["held_raw"]
        held_raw, _ = support.read_regular(directory / "held-candidate-observation.json", support.sha(original_raw))
        need(held_raw == original_raw, "original H3 raw bytes changed")
        attestation_raw, _ = support.read_regular(directory / "candidate-diagnostic-attestation.json")
        need(support.exact_json(attestation_raw) == attestation, "fresh attestation bytes changed")
        original = gate.native_boundary(support.exact_json(original_raw), attestation, support.sha(original_raw))
        actual = gate.native_boundary(current, attestation, support.sha(original_raw))
        need(original == actual, "current native Task/hold/tree/attestation differs")
        need(re.fullmatch("[a-f0-9]{32}", original["holdChallenge"]), "actual native hold challenge required")
        output = ROOT / "operator" / ("c2-supplement-candidate-r14-" + original["holdChallenge"])
        return directory, output, original_raw, support.encoded(current), attestation_raw, original

    def probe(self, namespace):
        """The exact qualified probe, once, on actual held attestation bytes under custody."""
        directory, output, original_raw, current_raw, attestation_raw, boundary = self.inputs(namespace)
        support = self.support
        need(self.context["directory"] == SOURCE_DIRECTORY, "canonical qualified C2 installation required")
        qualification_path = directory / "c2-source-qualification.json"
        need(not qualification_path.exists() and not qualification_path.is_symlink(),
             "C2 probe input already staged; reconcile without retry")
        support.save_new(qualification_path, self.qualification_raw)
        arguments = SimpleNamespace(
            out=output, held_file=directory / "held-candidate-observation.json",
            held_sha256=support.sha(original_raw),
            attestation_file=directory / "candidate-diagnostic-attestation.json",
            attestation_sha256=support.sha(attestation_raw),
            diagnostic_file=ROOT / "runtime/docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh",
            diagnostic_sha256=self.gate_module.DIAGNOSTIC_SHA256,
            qualification_readback_file=qualification_path,
            qualification_readback_sha256=C2_QUALIFICATION_SHA256)
        code = self.gate_module.probe(self.context, arguments, support)
        receipt_raw, _ = support.read_regular(output / "candidate-supplement-readback.json")
        receipt = support.exact_json(receipt_raw)
        _, output_after, original_after, current_after, attestation_after, boundary_after = self.inputs(namespace)
        need(output_after == output and original_after == original_raw and attestation_after == attestation_raw
             and boundary_after == boundary, "native/candidate boundary changed during actual C2 probe")
        proof = None
        if code == 0:
            proof = self.gate_module.require_before_publication(receipt, original_after, current_after,
                attestation_after, C2_MANIFEST_SHA256, self.qualification_raw, decode=support.exact_json)
        need(code in (0, 1) and receipt.get("outcome") == ("PASS" if code == 0 else "FAIL"),
             "candidate probe result differs from retained raw receipt")
        return {"schema": "sol-tail-c2-candidate-probe-r14", "outcome": receipt["outcome"],
                "candidateReceiptPath": str(output / "candidate-supplement-readback.json"),
                "candidateReceiptSHA256": support.sha(receipt_raw), "candidateReceiptBytes": len(receipt_raw),
                "qualificationReadbackSHA256": C2_QUALIFICATION_SHA256, "sourceManifestSHA256": C2_MANIFEST_SHA256,
                "boundary": boundary, "gate": proof, "custody": self.custody,
                "nativeAuthorityCreated": False, "cPublished": False, "c4Resolved": False}

    def gate(self, stage, namespace, payload_digest, envelope_raw=None):
        support = self.support
        need(stage in ("before-signing", "before-publication") and
             re.fullmatch("[a-f0-9]{64}", payload_digest or ""), "exact signing/publication stage required")
        expected = 0 if stage == "before-signing" else 1
        need(len(self.records) == expected, "missing, repeated or reordered C2 publication gate")
        directory, output, original_raw, current_raw, attestation_raw, boundary = self.inputs(namespace)
        need(support.read_regular(directory / "c2-source-qualification.json", C2_QUALIFICATION_SHA256)[0] ==
             self.qualification_raw, "retained C2 source qualification changed")
        receipt_raw, receipt_file = support.read_regular(output / "candidate-supplement-readback.json")
        receipt = support.exact_json(receipt_raw)
        proof = self.gate_module.require_before_publication(receipt, original_raw, current_raw,
            attestation_raw, C2_MANIFEST_SHA256, self.qualification_raw, decode=support.exact_json)
        envelope_sha = None
        if stage == "before-publication":
            need(type(envelope_raw) is bytes and bool(envelope_raw), "exact authenticated envelope bytes required")
            envelope = support.exact_json(envelope_raw)
            need(set(envelope) == {"receipt", "signature"} and
                 support.sha(base64.b64decode(envelope["receipt"], validate=True)) == payload_digest and
                 len(base64.b64decode(envelope["signature"], validate=True)) == 64,
                 "publication envelope does not bind the signed payload")
            envelope_sha = support.sha(envelope_raw)
            first = self.records[0]
            need(first["payloadDigest"] == payload_digest and
                 first["candidateReceiptRawSHA256"] == support.sha(receipt_raw) and
                 first["attestationSHA256"] == support.sha(attestation_raw) and first["gate"] == proof,
                 "candidate proof changed across the signing exchange")
        else:
            need(envelope_raw is None, "signing gate cannot claim a future envelope")
        current_path = directory / ("candidate-c2-" + stage + "-held.json")
        need(not current_path.exists() and not current_path.is_symlink(),
             "fresh H3 gate evidence already retained; reconcile without retry")
        support.save_new(current_path, current_raw)
        retained_current, current_file = support.read_regular(current_path, support.sha(current_raw))
        need(retained_current == current_raw, "retained fresh H3 bytes differ")
        record = {"schema": "sol-tail-c2-publication-boundary-r14", "stage": stage, "outcome": "PASS",
                  "sourceManifestSHA256": C2_MANIFEST_SHA256, "qualificationReadbackSHA256": C2_QUALIFICATION_SHA256,
                  "candidateReceiptRawSHA256": support.sha(receipt_raw), "candidateReceiptFile": receipt_file,
                  "originalHeldSHA256": support.sha(original_raw), "currentHeldSHA256": support.sha(current_raw),
                  "currentHeldFile": current_file,
                  "attestationSHA256": support.sha(attestation_raw), "payloadDigest": payload_digest,
                  "envelopeSHA256": envelope_sha, "gate": proof, "custody": self.custody,
                  "nativeAuthorityCreated": False, "c4Resolved": False}
        path = directory / ("candidate-c2-" + stage + ".json")
        need(not path.exists() and not path.is_symlink(), "C2 signing/publication attempt already retained; reconcile")
        support.save_new(path, support.encoded(record))
        self.records.append(record)
        return record

    def published(self, namespace, publication):
        need(len(self.records) == 2, "C publication lacks both C2 boundaries")
        first, final = self.records
        need(publication.get("installed") is True and publication["payloadDigest"] == first["payloadDigest"] ==
             final["payloadDigest"] and publication["envelopeSHA256"] == final["envelopeSHA256"],
             "actual C publication differs from both C2 boundaries")
        self.custody_now()
        for record in self.records:
            raw, info = self.support.read_regular(Path(record["currentHeldFile"]["path"]), record["currentHeldSHA256"])
            need(info == record["currentHeldFile"], "retained fresh H3 evidence changed after its gate")
        directory = Path(namespace["evidence_dir"])
        receipt_raw, receipt_info = self.support.read_regular(Path(first["candidateReceiptFile"]["path"]),
                                                             first["candidateReceiptRawSHA256"])
        need(receipt_info == first["candidateReceiptFile"], "candidate C2 receipt metadata changed")
        attestation_raw, _ = self.support.read_regular(directory / "candidate-diagnostic-attestation.json",
                                                       first["attestationSHA256"])
        current_raws = [self.support.read_regular(Path(record["currentHeldFile"]["path"]),
                                                  record["currentHeldSHA256"])[0] for record in self.records]
        evidence = {"candidateReceipt": asset(receipt_raw, self.support),
                    "attestation": asset(attestation_raw, self.support),
                    "beforeSigningHeld": asset(current_raws[0], self.support),
                    "beforePublicationHeld": asset(current_raws[1], self.support)}
        value = {"schema": "sol-tail-c2-publication-readback-r14", "sourceManifestSHA256": C2_MANIFEST_SHA256,
                 "qualificationReadbackSHA256": C2_QUALIFICATION_SHA256, "gates": list(self.records),
                 "evidence": evidence,
                 "payloadDigest": publication["payloadDigest"], "envelopeSHA256": publication["envelopeSHA256"],
                 "envelopePath": publication["envelopePath"], "nativeAuthorityCreated": False, "c4Resolved": False}
        check_publication(value, publication, namespace["held_raw"], self.qualification_raw, self.support, self.gate_module)
        self.support.save_new(Path(namespace["evidence_dir"]) / "candidate-c2-publication-readback.json",
                              self.support.encoded(value))
        return value
