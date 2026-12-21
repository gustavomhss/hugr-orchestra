---
name: archie-plan-briefs-handoff
description: "Turn reviewed requirements into a proposed Task prompt or a native Relay sprint and check the executor's view."
when: "The requested artifact is a concrete prompt or ordered work package with supplied scope and checks."
not-when: "A simple inline brief suffices, the plan is still being partitioned, or the request is to dispatch."
---

# From a reviewed specification to a handoff

Choose the least machinery that preserves the decision. An ordinary Task gets one prompt. Use a single linear Relay WP only when coordinated checkpoints matter. Read the native proposal and field references in `archie-work-package` before authoring a sprint. Neither artifact authorizes work.

## Freeze the inputs before rendering

1. From the supplied revision, pin goal, exclusions, baseline, source references, criterion IDs, exact instruction lines, allowed reads and writes, and expected outputs. Record the independent check source, working directory, exact command or judgment, expected result and a failing example. Never invent or execute a command.
2. Separate the dependency from the order. For each input pair the actual earlier producer ID with its exact declared output ID. Inspect the output description for semantic compatibility; an ID match is not payload validation. An independent later step has **no inputs from prior steps**. Reject future, self, ambiguous or mismatched references. Never infer an input from adjacency. When a later slice reads a file an earlier slice writes, account for the exact last writer and its declared output before treating the packet as handoff-ready. An unaccounted overlap is a proposal blocker, not a new permission.
3. If installed and authorized, use `plan-handoff` through the parent Arsenal sequence. Describe the current schema and effects first. Supply only the permitted shape with observed values and a current receipt. Do not silently omit a control, invent a source, expand a path or change the work to fit the helper. If it cannot render the proposal, state what is missing. A permitted manual draft is not a tool result.

For the bounded renderer, require complete declared coverage. Give each criterion exactly one owning slice, each slice a unique ID and distinct native state key, named output and stop condition, and each output a unique ID. Stay inside the exact project-relative read and write sets. One slice targets a Task; multiple ordered slices target Relay. Use only a supported supplied check: a judgment or an exact project-root Node script invocation allowed by the descriptor. The script must appear in that slice's reads and outside all writes. Each emitted Relay execute step needs at least one supplied deterministic command; a blocking judgment may supplement it, not replace it. Never convert an unsupported command to a judgment to force a match. A Task can still propose independent judgment without a Relay gate.

For each Relay judgment, supply `items[].context`: the exact nonempty set of files the judge needs from that slice's declared reads. The judge cannot see the executor's instructions or infer context from the read list. Do not include future artifacts, secret files, or two files with the same basename. If the context is unavailable or does not let a judge distinguish pass from fail, leave that obligation blocked. The proposed context names are not evidence that the files exist, are readable, or were judged.

For a proposed Relay handoff, optionally supply `scenarios` with named shocks and the IDs of the starting slices. The renderer uses only the explicit producer-to-consumer links in `slices[].inputs`, and reports affected acceptance IDs alongside the same pinned artifact bytes. Do not hand-write a second graph for this proposal. The result is complete only for this proposal's declared links: step order does not prove a content dependency, a step outside the projection is not proved independent, and existing live workflows are not read. When a required link is missing, resolve the proposal before offering a conclusion.

## Inspect what reaches the executor

- **Task:** read the exact prompt on its own. Are the goal, non-goals, baseline, scope, sources, acceptance instructions, checks and return evidence usable without guessing? No Relay wrapper, steps or dispatch metadata.
- **Relay:** keep one complete sprint for Maestro. The executor does not receive the sprint's `brief` as step instructions. Check that even the first visible step includes the global goal, exclusions and baseline. Repeat these constraints at every step. Pin the starting commit at admission only; later steps use the host checkpoint including accepted changes. Stop on unexplained drift. At each step check that the necessary constraints, source references, local scope, prior inputs, outputs and criteria are visible. Keep later step bodies, commands and private review material out of earlier instructions. Place controls on the step they grade. The host owns reveal and evaluation.

## Example: add CSV export without changing the importer

Assume source S7 requires quoted commas to survive export (A1) and the help page to list CSV (A2). For A1 alone, a Task can name the permitted writer file, the existing comma fixture and the supplied exact round-trip check. A check that counts rows but never compares the value fails to distinguish a split field.

If the assignment instead requires checkpoints, propose a writer step producing a CSV fixture, a verification step consuming that exact declared output, and an independent help-text step with no prior inputs. For example, if the writer ID is `write` and its output ID is `sample`, the verification input names `write` and `sample`; the help step's input list is `[]`. Each execute checkpoint needs its own supplied criterion and deterministic command. The writer needs the no-importer-change constraint and the baseline, not the later step bodies. Never pass the fixture to the help step just because it comes last.

## Challenge the artifact

Compare the final bytes against the **pre-render** evidence. Where available and authorized, use `plan-proof-map` with the frozen instruction and oracle citations, not quotes copied back from generated output. For a Relay judgment, compare both the native `context` files and the pinned judge `paths` to the pre-render scope. The scope digest alone does not establish what the judge saw. A matching self-generated trace proves neither fidelity to S7 nor independent acceptance. Check missing or duplicated criteria, changed paths, weakened assertions, wrong-step checks and unsupported obligations separately.

Keep the accepted criteria outside the proposal under review. Start with their original IDs and texts, map current links to those requirements, and check both omissions and substitutions under an unchanged ID. An omitted ID stays in the review input as unlinked; a replacement statement or weaker check is drift even if the newly emitted artifact and its digest agree. Block handoff on material discrepancies rather than regenerating the accepted list from the submission.

Return the complete candidate within assigned proposal paths or inline as permitted. Name unresolved gaps and who can close them. Keep the single terminal `upstream-result` card. No publication, dispatch, workflow execution, authority record or self-approval.
