// The host of the configure() tests (WP-H, H4): each case needs a fresh process, because configure() works only before
// the addon is used. Run as a subprocess by `hardening.mjs`; prints one JSON line `{ case, outcomes }`.
//
//   <runtime> configure-host.mjs <case>
//
// Cases:
//   order       configure({ addon, supervisor }) loads that addon; its supervisor wins over HUGR_FABRIC_SUPERVISOR; a different addon once loaded is refused;
//               configure() after spawn() is refused
//   no-fallback configure({ addon }) at a missing file fails loudly, never falling back to this checkout's build
//   env-addon   HUGR_FABRIC_ADDON set through process.env (JS-side) is the addon that loads
//   env-run     a variable set through process.env after start reaches the child (Bun included)

import { join } from "node:path";
import { binaries, loadApi, root } from "./support.mjs";

const which = process.argv[2];
const { fixture } = binaries();
const fabric = loadApi();
const target = process.env.CARGO_TARGET_DIR ?? join(root, "target");
const built = join(target, "debug", { darwin: "libhugr_fabric_node.dylib", win32: "hugr_fabric_node.dll" }[process.platform] ?? "libhugr_fabric_node.so");
const outcomes = [];
const attempt = (what, fn) => {
  try {
    fn();
    outcomes.push([what, "ok"]);
  } catch (e) {
    outcomes.push([what, e?.code ?? "Error", String(e?.message ?? e)]);
  }
};

if (which === "order") {
  attempt("configure", () => fabric.configure({ addon: built, supervisor: "/nonexistent/fabric-wph/hugr-fabric-supervisor" }));
  attempt("configure other addon", () => fabric.configure({ addon: "/nonexistent/fabric-wph/other.node" }));
  attempt("spawn", () => fabric.spawn(fixture, ["exit=0"]));
  attempt("configure after spawn", () => fabric.configure({}));
  attempt("configure bad field", () => fabric.configure({ supervisor: 5 }));
} else if (which === "no-fallback") {
  attempt("configure missing addon", () => fabric.configure({ addon: "/nonexistent/fabric-wph/hugr_fabric.node" }));
} else if (which === "env-addon") {
  process.env.HUGR_FABRIC_ADDON = "/nonexistent/fabric-wph/from-env.node";
  attempt("spawn", () => fabric.spawn(fixture, ["exit=0"]));
} else if (which === "env-run") {
  process.env.FABRIC_WPH_LATE = "set-at-run-time";
  const got = await fabric.run(fixture, ["getenv=FABRIC_WPH_LATE"]);
  const clean = await fabric.run(fixture, ["getenv=FABRIC_WPH_LATE"], { inheritEnv: false });
  outcomes.push(["inherited", got.stdout], ["clean", clean.stdout]);
} else {
  throw new Error(`unknown case ${which}`);
}
process.stdout.write(`${JSON.stringify({ case: which, outcomes })}\n`, () => process.exit(0));
