// Runtime paths are pinned by undici-runtime's exact dependency and lock entry. Its root patches
// Dispatcher.prototype with higher-level APIs; the direct Agent exposes only the native methods we use.
declare module "undici-runtime/lib/dispatcher/agent.js" {
  import type Agent from "undici-runtime/types/agent"
  const NativeAgent: new (options?: Agent.Options) => Pick<Agent, "dispatch" | "destroy">
  export default NativeAgent
}

declare module "undici-runtime/lib/core/connect.js" {
  import type buildConnector from "undici-runtime/types/connector"
  const connector: typeof buildConnector
  export default connector
}

declare module "undici-runtime/lib/api/api-request.js" {
  import type Dispatcher from "undici-runtime/types/dispatcher"
  function request(this: Pick<Dispatcher, "dispatch">, options: Dispatcher.RequestOptions): Promise<Dispatcher.ResponseData>
  export default request
}
