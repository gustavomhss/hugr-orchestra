import { OmniHost } from "./omni-host"

type Environment = Record<string, string | undefined>

/** The owned CLI's environment: the desktop's, plus the resolved omni pair its packaged preflight requires. */
export function cliEnv(base: Environment, stateHome: string | undefined): Environment {
  // This child is itself an Omni host. Hand it the matching resolved Fabric
  // pair under both alias sets, not caller-specific runtime variables or stale paths.
  const env = {
    ...Object.fromEntries(Object.entries(base).filter(([key]) => !/^HUGR_(FABRIC|OMNI)_/i.test(key))),
    ...OmniHost.sidecarEnv(),
  }
  if (stateHome === undefined) delete env.XDG_STATE_HOME
  else env.XDG_STATE_HOME = stateHome
  return env
}
