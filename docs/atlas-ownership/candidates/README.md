# Atlas Ownership: drafts for review

These six documents are inactive review drafts, not registered skills. Owner and tier are unratified. This package does not change Atlas, its store, project configuration, the Maestro skill list, or any publication state. It is not a coverage or execution receipt.

- [apps/cli](apps/cli/skill-draft.md)
- [packages/schema](packages/schema/skill-draft.md)
- [packages/server](packages/server/skill-draft.md)
- [modules/engine-adapters/glm](modules/engine-adapters/glm/skill-draft.md)
- [modules/relay](modules/relay/skill-draft.md)
- [native/omni/bindings/node](native/omni/bindings/node/skill-draft.md)


## Optional ordinary-loader preview

Run the review-only generator with a **new** absolute path directly under the operating system temporary directory. On Linux with the default temp directory:

```sh
node modules/atlas/scripts/prepare-candidate-preview.mjs /tmp/atlas-skill-preview-review
```

It checks all six reviewed Git blob pins before any write, then stages private-permission ordinary skill wrappers whose body exactly matches each draft. Existing paths are refused. If a write fails after creation, the directory can be incomplete; discard it and choose a different new name. It prints a directory-source descriptor for an explicitly isolated ordinary SkillV2 registry. It does not configure discovery, install into a seat, authorize use, register with Atlas, or activate anything. Do not register the descriptor in an ordinary live session.

[Isolated loader proof](https://github.com/gustavomhss/hugr-orchestra/actions/runs/50227773324) covered the six exact wrapped bodies via the ordinary loader. It did not execute this generator, prove use in a task, or prove native Atlas consumption. The generator has not been tested.
