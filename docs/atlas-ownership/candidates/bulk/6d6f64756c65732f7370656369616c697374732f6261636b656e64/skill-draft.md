# modules/specialists/backend

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Authored skill trees for the native `backend` seat (backend execution): seven roots, `backend-implement`, `backend-api`, `backend-data`, `backend-concurrency`, `backend-refactor`, `backend-check` and `backend-codegen`, each a tree of `SKILL.md` nodes. The language and framework tree is the shared `team-stack` in `modules/specialists/team`. This is an asset module, not a published package, and holds no code.
  Source: git "modules/specialists/backend/README.md" @ dfb91ee3a2cd2b2b308a14864677d9141140919f L3–6

- Source runs read the tree in place. Compiled builds embed it through `seatSkillsModule` (`modules/maestro/coordination/src/seat-skills-module.ts`), and `modules/maestro/coordination/src/seat-skill-root.ts` extracts it at run time. Relative file names and exact UTF-8 bytes define the payload and its cache digest, so do not normalize or trim files.
  Source: git "modules/specialists/backend/README.md" @ dfb91ee3a2cd2b2b308a14864677d9141140919f L12–14

- `Seats.skillSource("backend")` (`modules/maestro/coordination/src/seats/seat.ts`) resolves `skills/` here. The seat definition in `modules/maestro/coordination/src/seats/backend.ts` lists the roots in `seat.skills`.
  Source: git "modules/specialists/backend/README.md" @ dfb91ee3a2cd2b2b308a14864677d9141140919f L10–11

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
