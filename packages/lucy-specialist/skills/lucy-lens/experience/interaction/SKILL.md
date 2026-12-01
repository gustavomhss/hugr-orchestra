---
name: lucy-lens-experience-interaction
description: "Interaction behaviour"
when: "The routed experience lens encounters this concern in the slice."
not-when: "The routed lens or changed hunk does not concern this topic."
---

# Interaction behaviour

Trace the user action through loading, success, error, cancellation and repeat actions where the change touches them. Compare the reachable state with the stated journey; raise `class:experience.interaction` for a concrete user action that produces the wrong result or traps progress.

Follow the primary action's entry conditions and feedback. Check duplicate submission, stale responses, lost input on retry, disabled controls with no recovery, and dismissal or back navigation after partial progress. Confirm that a visible success follows the actual completed effect and that a failed action leaves a usable next step.

Cite the starting state, action, expected transition and observed result. Use the real event/state boundary; a mocked handler call is not evidence that keyboard, focus or navigation works. Limit findings to touched behavior and reachable sequences, and leave unobserved interaction as a question.
