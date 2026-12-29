# modules/specialists/archie

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Authored skill trees for the native `archie` seat (product, architecture, specification and planning): `archie-plan`, `archie-work-package`, `archie-workflow`, and `archie-hook`, each a tree of `SKILL.md` nodes. This is an asset module, not a published package, and holds no code.
  Source: git "modules/specialists/archie/README.md" @ 88df3ea2fc389a1dc234114901a486df927720c0 L3–5

- Source runs read the tree in place. Compiled builds embed it through `seatSkillsModule` (`modules/maestro/coordination/src/seat-skills-module.ts`), and `modules/maestro/coordination/src/seat-skill-root.ts` extracts it at run time. Relative file names and exact UTF-8 bytes define the payload and its cache digest, so do not normalize or trim files.
  Source: git "modules/specialists/archie/README.md" @ 88df3ea2fc389a1dc234114901a486df927720c0 L11–13

- `Seats.skillSource("archie")` (`modules/maestro/coordination/src/seats/seat.ts`) resolves `skills/` here. The seat definition in `modules/maestro/coordination/src/seats/archie.ts` lists the four roots in `seat.skills`.
  Source: git "modules/specialists/archie/README.md" @ 88df3ea2fc389a1dc234114901a486df927720c0 L9–10

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
