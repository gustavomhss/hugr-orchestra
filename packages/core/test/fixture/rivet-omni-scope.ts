import ts from "typescript"

/** The judge's one declared assignment is scoped to the actual focused child
 * and its nonce-bound terminal receipt. No ambient change to suite scope. */
export function inspectRivetAssignments(source: string, contract: string, pinned: {
  readonly rivetDriver: string
  readonly rivetContract: string
  readonly scopeVariable: RegExp
  readonly spawnerVariable: RegExp
  readonly declaredAssignment: string
}) {
  const { rivetDriver, rivetContract, scopeVariable, spawnerVariable, declaredAssignment } = pinned
  const failure = "OMNI_RIVET_SCOPE: " + rivetDriver
  requireScope(source?.trim() && source.match(scopeVariable)?.length === 1 &&
    source.match(/\bORCHESTRA_OMNI_CONTROL_NONCE\b/g)?.length === 1 && !source.match(spawnerVariable), failure)
  const parsed = ts.createSourceFile(rivetDriver, source, ts.ScriptTarget.Latest, true)
  const runs = parsed.statements.filter((node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) && node.name?.text === "runGroup")
  const run = runs[0]
  requireScope(runs.length === 1 && run?.body, failure)
  const declarations = run.body.statements.flatMap((node) =>
    ts.isVariableStatement(node) ? [...node.declarationList.declarations] : [])
  const initializer = (name: string) => {
    const matches = declarations.filter((node) => ts.isIdentifier(node.name) && node.name.text === name)
    const found = matches[0]
    requireScope(matches.length === 1 && found?.initializer && (found.parent.flags & ts.NodeFlags.Const), failure)
    return found.initializer
  }
  const text = (node: ts.Node) => node.getText(parsed)
  requireScope(text(initializer("selectedFiles")) === "named ? [named.file] : group.files" &&
    text(initializer("arguments_")) === "selectedFiles.map((file) => `./test/${file}`)" &&
    text(initializer("nonce")) === 'randomBytes(16).toString("hex")' &&
    text(initializer("report")) === 'path.join(trusted, `rivet-junit-${nonce}.xml`)', failure)
  const spawn = initializer("result")
  requireScope(ts.isCallExpression(spawn) && text(spawn.expression) === "Bun.spawnSync" && spawn.arguments.length === 2, failure)
  const [command, options] = spawn.arguments
  requireScope(command && ts.isArrayLiteralExpression(command) && text(command) === "[process.execPath, \"test\", \"--timeout\", \"30000\", \"--reporter=junit\", `--reporter-outfile=${report}`, ...arguments_, ...(named ? [\"-t\", `${named.name.replace(/[.*+?^${}()|[\\]\\\\]/g, \"\\\\$&\")}$`] : [])]" &&
    options && ts.isObjectLiteralExpression(options), failure)
  const properties = options.properties
  requireScope(properties.length === 2 && properties.every(ts.isPropertyAssignment), failure)
  const [directory, environment] = properties
  requireScope(directory && ts.isPropertyAssignment(directory) && text(directory.name) === "cwd" &&
    text(directory.initializer) === "path.join(cwd, group.cwd)" && environment && ts.isPropertyAssignment(environment) &&
    text(environment.name) === "env" && ts.isObjectLiteralExpression(environment.initializer), failure)
  // Pin the actual single leading parent spread, with no later override,
  // duplicate assignment, dynamic scope, or legacy-spawner downgrade.
  const assigned = environment.initializer.properties.map(text)
  requireScope(JSON.stringify(assigned) === JSON.stringify([
    "...process.env", "PATH: process.env.WM_NATIVE_PATH ?? process.env.PATH", 'GITHUB_ACTIONS: "false"', 'NO_COLOR: "1"',
    declaredAssignment,
    "ORCHESTRA_OMNI_CONTROL_NONCE: nonce", 'ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: String(process.platform === "win32")',
  ]), failure)
  requireScope(text(initializer("output")) === '`${result.stdout.toString()}\\n${result.stderr.toString()}`' &&
    text(initializer("verdicts")) === 'output.split("\\n").filter((line) => line.includes(`omni positive control [${nonce}]:`))' &&
    text(initializer("omni")) === '!group.omni || verdicts.length === 1 && /: (pass|not applicable) /u.test(verdicts[0])', failure)
  const returns = run.body.statements.filter(ts.isReturnStatement)
  requireScope(returns.length === 1 && returns[0]?.expression &&
    text(returns[0].expression) === "{ code: result.exitCode, passed, failed: !!failed, omni }", failure)
  const terminal = ["result.code !== 0 || !result.passed || !result.omni", "baseline.code !== 0 || !baseline.passed || !baseline.omni || git([\"status\", \"--porcelain\", \"--untracked-files=no\"]).trim()", "altered.code === 0 || !altered.failed || altered.passed || !altered.omni", "restored.code !== 0 || !restored.passed || !restored.omni"]
  requireScope(terminal.every((condition) => someNode(parsed, (node) =>
    ts.isIfStatement(node) && text(node.expression) === condition && ts.isThrowStatement(node.thenStatement))), failure)

  const groupFailure = "OMNI_RIVET_GROUPS: " + rivetContract
  const manifest = ts.createSourceFile(rivetContract, contract, ts.ScriptTarget.Latest, true)
  const groups = manifest.statements.flatMap((node) => ts.isVariableStatement(node) ? [...node.declarationList.declarations] : [])
    .filter((node) => ts.isIdentifier(node.name) && node.name.text === "groups")
  const array = groups[0]?.initializer
  requireScope(groups.length === 1 && array && ts.isArrayLiteralExpression(array), groupFailure)
  const expected = [["packages/schema", false], ["modules/continuity", false], ["packages/core", true], ["packages/server", true], ["apps/cli", true]] as const
  requireScope(array.elements.length === expected.length && array.elements.every((entry, index) => {
    if (!ts.isObjectLiteralExpression(entry) || !entry.properties.every(ts.isPropertyAssignment)) return false
    const pairs = entry.properties.flatMap((property) => ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)
      ? [[property.name.text, property.initializer] as const] : [])
    const byName = new Map(pairs)
    const directory = byName.get("cwd"), omni = byName.get("omni"), wanted = expected[index]
    return wanted && pairs.length === entry.properties.length && byName.size === pairs.length && directory &&
      ts.isStringLiteral(directory) && directory.text === wanted[0] &&
      omni?.kind === (wanted[1] ? ts.SyntaxKind.TrueKeyword : ts.SyntaxKind.FalseKeyword)
  }), groupFailure)
}

export function someNode(node: ts.Node, match: (node: ts.Node) => boolean): boolean {
  return match(node) || ts.forEachChild(node, (child) => someNode(child, match)) === true
}

export function requireScope(value: unknown, failure: string): asserts value {
  if (!value) throw new Error(failure)
}
