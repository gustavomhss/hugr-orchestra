// AppProcess intentionally strips ambient HUGR_OMNI_* from children. A trusted
// test driver supplies its exact resolved test binaries through Omni.configure,
// as the isolated native process controls do, without changing child-env policy.
if(process.argv[3]==="--driver-omni"){
  if(process.argv.length!==6||process.env.ORCHESTRA_LOCAL_TESTS!=="1"&&process.env.CI!=="true")throw Error("Explicit native test driver required")
  const {Omni}=await import("@orchestra/core/omni")
  const {isAbsolute}=await import("node:path")
  const addon=process.argv[4]!,supervisor=process.argv[5]!
  if(!isAbsolute(addon)||!isAbsolute(supervisor))throw Error("Exact absolute native test binaries required")
  Omni.configure({addon,supervisor})
}
const {prepare,Effect}=await import("./board-native-reconcile-setup")
const {finish}=await import("./board-native-reconcile-finish")
await Effect.runPromise(Effect.scoped(Effect.gen(function*(){const ctx=yield* prepare();if(ctx)yield* finish(ctx)})))
