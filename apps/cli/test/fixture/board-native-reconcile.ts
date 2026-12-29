const {prepare,Effect}=await import("./board-native-reconcile-setup")
const {finish}=await import("./board-native-reconcile-finish")
await Effect.runPromise(Effect.scoped(Effect.gen(function*(){const ctx=yield* prepare();if(ctx)yield* finish(ctx)})))
