---
name: lucy-audit-compliance-licensing
description: "Bind component and tool licensing evidence to the exact version, artifact and distribution plan."
when: "The compliance brief asks about added dependencies, licences, attribution or redistributed artifacts."
not-when: "The brief seeks a licensing opinion or permission to redistribute a component."
---

# Licensing evidence

Map each changed dependency or bundled tool to its pinned version, exact artifacts, source revision and distribution form. Read the supplied upstream licence and notices for that version. Record the path, version, hash and any conflicting package metadata. Show which component, notice and SBOM entry accompany the shipped artifact. A scanner's label is a lead to verify against the exact source.

Treat Conftest, ScanCode and REUSE as candidate tools until the upstream licence and notices at the pinned version establish the intended invocation and distribution terms. An absent licence, NOASSERTION or conflicting file is unexamined. Ask a human to resolve terms, notices, exceptions and redistribution. Keep that decision open in the report and use only previously qualified local evidence. Do not install, invoke or add a package merely because this skill names it.
