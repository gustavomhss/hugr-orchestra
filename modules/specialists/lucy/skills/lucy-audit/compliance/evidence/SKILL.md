---
name: lucy-audit-compliance-evidence
description: "Separate observed control evidence, confidence and unresolved human decisions in a compliance report."
when: "The compliance lead needs a traceable control claim or a human-decision list."
not-when: "The brief asks for an attestation, certification, legal conclusion or developer scoring."
---

# Compliance evidence

Start with the named requirement, the supplied source version, scenario, file scope and period. Record traceable observations from exact captured source or retained host artifacts. Link each confirmed finding to the rule and trigger, include confidence, and mark missing evidence in coverage. For a release claim, match provenance to the artifact digest and record who produced, reviewed and approved the underlying evidence. Use the existing control-evidence technique for population and sampling.

Use only supported SLSA Build L2/L3 observations. SSDF v1.1 can guide screening. Keep detailed SSDF practice tables and OpenSSF Scorecard mappings open until the brief supplies authoritative sources. Mark ISO 27001/27002 and SOC 2 control mappings as inferred. [SLSA Build track](https://slsa.dev/spec/v1.2/build-track-basics) · [NIST SSDF v1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

Put applicable unresolved issues in `humanDecisions` with status `pending`, a concrete question and the reason it needs a human decision. Link an exact confirmed finding ID only when that finding supports the question. Keep an empty list when nothing remains to decide and record unexamined work explicitly. Preserve original evidence and decisions when a later fix review updates a finding.
