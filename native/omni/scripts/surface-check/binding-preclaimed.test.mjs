// Registered by surface.test.mjs: preserve every existing helper-edge control, then apply the same
// fail-closed boundary to the new preclaimed wrapper. The original clean fixture and scanner are shared.
export function registerBindingPreclaimedTests({ test, binding, expects }) {
  test("binding: only the checked package-name edge is allowed, and its helper stays guarded", () => {
    const js = (text) => ({ "bindings/node/index.js": (t) => `${t}const { nativePackageName } = ${text}\n` });
    for (const call of ['require("./npm-names.cjs");', "require('./npm-names.cjs');"]) expects(binding(js(call)), 0);
    for (const text of ["process.kill(1);", "setTimeout(() => {}, 1);", "require(name);", "import(name);", 'require("./other.cjs");', 'require("./npm-names.cjs");'])
      expects(binding({ "bindings/node/npm-names.cjs": (t) => `${t}${text}\n` }), 1, "npm-names.cjs:");
    for (const text of [
      'require("./npm-names.cjs"); require("./other.cjs");',
      'require("./npm-names.cjs" + suffix);', 'require("./npm-names.cjs", suffix);',
      'require("./npm-names.cjs/../npm-names.cjs");', 'require(`./npm-names.cjs`);',
      'module.require("./npm-names.cjs");', 'module. require("./npm-names.cjs");', 'module.\trequire("./npm-names.cjs");', 'module./* note */require("./npm-names.cjs");',
    ]) expects(binding(js(text)), 1, "index.js:4", "another local file");
    for (const trivia of ["\n", " // note\n"]) expects(binding(js(`module.${trivia}require("./npm-names.cjs");`)), 1, "index.js:5", "another local file");
    for (const edits of [{}, js("process.kill(1);")]) expects(binding({ ...edits, "bindings/node/npm-names.cjs": null }), 2, "npm-names.cjs");
  });

  test("binding: only the checked preclaimed edge is allowed, and its helper stays guarded", () => {
    const js = (text) => ({ "bindings/node/index.js": (t) => `${t}const { makeSpawnWithOutput } = ${text}\n` });
    for (const call of ['require("./preclaimed.cjs");', "require('./preclaimed.cjs');"]) expects(binding(js(call)), 0);
    for (const text of ["process.kill(1);", "setTimeout(() => {}, 1);", 'require("node:child_process");',
      "require(name);", "import(name);", 'require("./other.cjs");', 'require("./npm-names.cjs");'])
      expects(binding({ "bindings/node/preclaimed.cjs": (t) => `${t}${text}\n` }), 1, "preclaimed.cjs:");
    for (const text of [
      'require("./preclaimed.cjs"); require("./other.cjs");',
      'require("./preclaimed.cjs" + suffix);', 'require("./preclaimed.cjs", suffix);',
      'require("./preclaimed.cjs/../preclaimed.cjs");', 'require(`./preclaimed.cjs`);',
      'module.require("./preclaimed.cjs");', 'module. require("./preclaimed.cjs");',
      'module.\trequire("./preclaimed.cjs");', 'module./* note */require("./preclaimed.cjs");',
    ]) expects(binding(js(text)), 1, "index.js:4", "another local file");
    for (const trivia of ["\n", " // note\n"])
      expects(binding(js(`module.${trivia}require("./preclaimed.cjs");`)), 1, "index.js:5", "another local file");
    for (const edits of [{}, js("process.kill(1);")])
      expects(binding({ ...edits, "bindings/node/preclaimed.cjs": null }), 2, "preclaimed.cjs");
  });
}
