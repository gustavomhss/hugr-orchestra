import bugfix from "../../profiles/bugfix.sprint.json"
import design from "../../profiles/design.sprint.json"
import featureLaunch from "../../profiles/feature-launch.sprint.json"
import planning from "../../profiles/planning.sprint.json"
import researchV2 from "../../profiles/research-v2.sprint.json"
import safeRefactor from "../../profiles/safe-refactor.sprint.json"
import specDecompose from "../../profiles/spec-decompose.sprint.json"
import tddFeature from "../../profiles/tdd_feature.sprint.json"
import wpExecute from "../../profiles/wp-execute.sprint.json"

// The compiled sprints of PROFILES, embedded at build time: the compiled CLI and the desktop sidecar run with no
// profiles directory beside them, so reading PROFILES_DIRECTORY there seeds nothing.
export const SHIPPED: ReadonlyMap<string, unknown> = new Map<string, unknown>([
  ["bugfix", bugfix],
  ["design", design],
  ["feature-launch", featureLaunch],
  ["planning", planning],
  ["research-v2", researchV2],
  ["safe-refactor", safeRefactor],
  ["spec-decompose", specDecompose],
  ["tdd_feature", tddFeature],
  ["wp-execute", wpExecute],
])
