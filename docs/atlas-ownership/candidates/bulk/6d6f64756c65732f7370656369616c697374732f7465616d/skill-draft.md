# modules/specialists/team

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Keep documentation outside `skills/`; every companion enters the shipped payload.
  Source: git "modules/specialists/team/README.md" @ 79b1cf87ce0eeb2e4436f0ab4c305491f594d14d L12–12

- Orchestra's `Seats.sharedSource()` resolves `skills/` here. Compiled builds embed it with the seat trees (`seatSkillsModule` in `modules/maestro/coordination/src/seat-skills-module.ts`). The tree rules (node names, `when` and `not-when`, depth and fan-out) are in docs/specs/seat-framework/skill-tree.md.
  Source: git "modules/specialists/team/README.md" @ 79b1cf87ce0eeb2e4436f0ab4c305491f594d14d L7–10

- Skill trees that more than one seat uses, authored once. Every root here is named `team-<topic>`, and a seat grants one by listing it in `seat.skills`. Today that is `team-stack`, the language and framework tree, which the backend seat lists. This is an asset module, not a separately published package.
  Source: git "modules/specialists/team/README.md" @ 79b1cf87ce0eeb2e4436f0ab4c305491f594d14d L3–5

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
