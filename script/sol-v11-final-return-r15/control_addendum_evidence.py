"""Replay independently indexed successful-coercion evidence for the actual signed C."""


def check(package, links, evidence, publication, held_raw, first_sidecar, getter_sidecar, completion_sha, control):
    """Require actual qualification, live candidate and both fresh-H3 publication gates.

    Native addendum acceptance must already have been reconstructed by the qualified
    Handoff authority.  The caller supplies its authenticated control source package.
    """
    V = package.historical.support.base
    refs = links["r15"]["controlAddendum"]
    V.need(isinstance(refs, dict) and set(refs) == {"nativeProof", "qualification", "publication", "baseline", "publicInstall"}
           and all(isinstance(value, str) and value for value in refs.values())
           and len(set(refs.values())) == 5,
           "Five independently indexed actual control evidence IDs required")
    qualification_raw = evidence.raw[evidence.require(refs["qualification"])]
    getter_raw = evidence.raw[evidence.require(links["r15"]["getterQualification"])]
    adapter = package.tailPackage["getter"]["adapter"]
    entry, context = control["entry"], control["context"]
    qualified = entry.bound_qualification(context, context["support"].exact_json(qualification_raw))
    receipt = adapter.check_control_publication(evidence.json(refs["publication"]), publication,
        held_raw, qualification_raw, first_sidecar, getter_sidecar, getter_raw, control, package.tailC2)
    V.need(qualified["controlCount"] == 4 and receipt["envelopeSHA256"] == completion_sha,
           "Actual four-control qualification and same consumed signed C required")
    return {"sourceQualification": qualified, "qualificationEvidenceSHA256": V.sha(qualification_raw),
            "publicationEvidenceSHA256": evidence.hash(refs["publication"]),
            "candidateReceiptSHA256": receipt["candidateReceipt"]["sha256"],
            "payloadDigest": receipt["payloadDigest"], "envelopeSHA256": receipt["envelopeSHA256"],
            "actualPredicatesReplayed": 2, "liveProbeExecutedByThisGuard": False,
            "nativeAuthorityCreated": False}


BASELINE_PATH = "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/owner-baseline.json"
PUBLIC_INSTALL_PATH = "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/public-install-receipt.json"


def indexed_baseline(V, evidence, identity):
    return indexed_descriptor(V, evidence, identity, BASELINE_PATH, "baseline")


def indexed_public_install(V, evidence, identity):
    return indexed_descriptor(V, evidence, identity, PUBLIC_INSTALL_PATH, "public install")


def indexed_descriptor(V, evidence, identity, path, label):
    """Resolve only indexed evidence with the exact original host path, hash and length."""
    raw = evidence.raw[evidence.require(identity)]
    def resolve(descriptor):
        V.need(isinstance(descriptor, dict) and set(descriptor) == {"path", "sha256", "bytes"}
               and descriptor["path"] == path and descriptor["sha256"] == V.sha(raw)
               and type(descriptor["bytes"]) is int and descriptor["bytes"] == len(raw), "Indexed " + label + " bytes differ from the native descriptor")
        return raw
    return resolve
