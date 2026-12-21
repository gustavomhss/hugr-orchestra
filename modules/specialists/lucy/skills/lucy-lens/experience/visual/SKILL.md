---
name: lucy-lens-experience-visual
description: "Visual experience"
when: "The routed experience lens encounters this concern in the slice."
not-when: "The routed lens or changed hunk does not concern this topic."
---

# Visual experience

Compare changed layout, visibility, contrast and responsive states with the written design requirement and available rendering evidence. Name the viewport or state that hides or obscures information. Raise `class:experience.visual` only with a concrete mismatch; personal taste or an unrendered guess is not evidence.

Trace hierarchy and primary-action visibility through the changed empty, loading, populated and error states. Inspect narrow and wide layouts, long text, zoom, clipping and overlap where relevant. Compare component/token use with the established surface when inconsistency changes meaning or hides an action; novelty or a different aesthetic alone is not a defect.

For each candidate retain the exact viewport, state, relevant content and observed mismatch against its requirement. A screenshot proves that rendered state only. Source inspection can establish a deterministic hidden element, but cannot establish visual contrast, text fit or every breakpoint. Missing rendering stays a question or coverage limit; do not invent screenshots or visual checks.
