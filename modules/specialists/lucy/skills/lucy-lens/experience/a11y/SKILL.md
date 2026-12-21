---
name: lucy-lens-experience-a11y
description: "Accessible interaction"
when: "The routed experience lens encounters this concern in the slice."
not-when: "The routed lens or changed hunk does not concern this topic."
---

# Accessible interaction

Inspect changed controls for accessible names, roles, keyboard operation, focus and state announcements where the implementation exposes them. Identify the user action, affected control and violated stated requirement. Raise `class:experience.a11y` for an evidenced barrier; an unseen assistive-technology outcome is a question.

Trace entering, operating and leaving dialogs or menus, including focus return after dismissal and error recovery. Check label/control association, visible focus, disabled and expanded state, live status changes and meaning conveyed only through color where the change touches them. Respect the surface's reduced-motion requirement when animation affects operation.

Separate inspectable DOM semantics from tested keyboard or assistive-technology behavior. Record the evidence and exact failing step; a role attribute alone does not prove the control is operable. Do not claim a screen-reader pass or numeric contrast result from source appearance, or widen the review into a whole-product accessibility audit.
