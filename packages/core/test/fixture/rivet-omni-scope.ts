import ts from "typescript"
import { expect } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"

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

// Board workers have their own selected test runner, but the containing
// native test stays in its ordinary suite scope. Pin the actual call sites.
export function qualifyBoardScope(root: string, source: string, pinned: { scopeVariable: RegExp; declaredAssignment: string }) {
  const diagnostic = readFileSync(path.join(root, "packages/core/test/board-timeout-custody-diagnostic.test.ts"), "utf8")
  const board = readFileSync(path.join(root, "packages/core/test/board-rivet-atlas.test.ts"), "utf8")
  const failure = "OMNI_BOARD_SCOPE: packages/core/test/fixture/board-rivet-isolated-effect.ts"
  const inspect = (helper: string, proof: string, caller: string) => {
    requireScope(helper.match(pinned.scopeVariable)?.length === 1 && !proof.match(pinned.scopeVariable) &&
      !caller.match(pinned.scopeVariable), failure)
    const parsed = ts.createSourceFile("board-rivet-isolated-effect.ts", helper, ts.ScriptTarget.Latest, true)
    const diag = ts.createSourceFile("board-timeout-custody-diagnostic.test.ts", proof, ts.ScriptTarget.Latest, true)
    const actual = ts.createSourceFile("board-rivet-atlas.test.ts", caller, ts.ScriptTarget.Latest, true)
    const text = (node: ts.Node) => node.getText()
    const compact = (node: ts.Node) => text(node).replace(/\s+/gu, " ")
    const all = <T extends ts.Node>(node: ts.Node, match: (child: ts.Node) => child is T): T[] => {
      const found: T[] = []
      const visit = (child: ts.Node) => {
        if (match(child)) found.push(child)
        ts.forEachChild(child, visit)
      }
      visit(node)
      return found
    }
    const one = <T>(items: readonly T[]): T => {
      requireScope(items.length === 1, failure)
      return items[0]!
    }
    const fn = (file: ts.SourceFile, name: string) => {
      const result = one(file.statements.filter((node): node is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(node) && node.name?.text === name))
      requireScope(result.body, failure)
      return result.body
    }
    const calls = (node: ts.Node, name: string) => all(node, (child): child is ts.CallExpression =>
      ts.isCallExpression(child) && text(child.expression) === name)
    const variable = (node: ts.Node, name: string) => {
      const found = one(all(node, (child): child is ts.VariableDeclaration =>
        ts.isVariableDeclaration(child) && ts.isIdentifier(child.name) && child.name.text === name))
      requireScope(found.initializer, failure)
      return found.initializer
    }
    const properties = (node: ts.Node, expected: readonly string[]) => {
      requireScope(ts.isObjectLiteralExpression(node) && JSON.stringify(node.properties.map(text)) === JSON.stringify(expected), failure)
    }
    const elements = (node: ts.Node, expected: readonly string[]) => {
      requireScope(ts.isArrayLiteralExpression(node) && JSON.stringify(node.elements.map(text)) === JSON.stringify(expected), failure)
    }
    const plain = fn(parsed, "boardWorkerEnvironment")
    properties(variable(plain, "env"), [
      "HOME: root", "USERPROFILE: root", "TMPDIR: root", "TEMP: root", "TMP: root",
      'XDG_CONFIG_HOME: path.join(root, "config")', 'XDG_DATA_HOME: path.join(root, "data")',
      'XDG_STATE_HOME: path.join(root, "state")', 'XDG_CACHE_HOME: path.join(root, "cache")',
      'GIT_CONFIG_NOSYSTEM: "1"', 'GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null"',
      'ORCHESTRA_INHERIT_CREDENTIALS: "0"', 'ORCHESTRA_DISABLE_MODELS_FETCH: "true"', 'NO_COLOR: "1"',
    ])
    requireScope(plain.statements.length === 4 && compact(plain.statements[1]!) ===
      'for (const key of ["PATH", "CI", "GITHUB_ACTIONS", "ORCHESTRA_LOCAL_TESTS", "HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR", "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER", "ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD", "ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER"]) { env[key] = process.env[key] }' &&
      compact(plain.statements[2]!) ===
      'if (process.platform === "win32") for (const [key, value] of Object.entries(process.env)) if (["PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT"].includes(key.toUpperCase())) env[key] = value' &&
      text(plain.statements[3]!) === "return env", failure)
    const scoped = fn(parsed, "boardTestEnvironment")
    const returning = one(scoped.statements)
    requireScope(ts.isReturnStatement(returning) && returning.expression, failure)
    properties(returning.expression, ["...boardWorkerEnvironment(root)", pinned.declaredAssignment])
    for (const file of [parsed, diag]) {
      requireScope(!someNode(file, (node) => {
        if (ts.isSpreadAssignment(node)) return text(node.expression) === "process.env"
        if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) return text(node.left).startsWith("process.env")
        if (ts.isDeleteExpression(node)) return text(node.expression).startsWith("process.env")
        return ts.isCallExpression(node) && ["Object.assign", "Object.defineProperty", "Reflect.set"].includes(text(node.expression)) &&
          node.arguments[0] !== undefined && text(node.arguments[0]) === "process.env"
      }), failure)
    }
    requireScope(calls(parsed, "boardTestEnvironment").length === 2 && calls(diag, "boardTestEnvironment").length === 1 &&
      calls(parsed, "boardWorkerEnvironment").length === 2 && calls(diag, "boardWorkerEnvironment").length === 2, failure)

    const owned = (body: ts.Node, env: string, cwd: string) => {
      const make = one(calls(body, "ChildProcess.make"))
      requireScope(make.arguments.length === 3 && ts.isCallExpression(make.parent) &&
        text(make.parent.expression) === "runOwnedBoardChild" && make.parent.arguments[0] === make &&
        text(make.arguments[0]!) === "process.execPath", failure)
      properties(make.arguments[2]!, [cwd, "extendEnv: false", env, "shell: false", 'stdin: "ignore"',
        'stdout: "pipe"', 'stderr: "pipe"', 'killSignal: "SIGKILL"', "forceKillAfter: 0"])
      return make.arguments[1]!
    }
    const selected = fn(parsed, "isolateCase")
    const env = "env: { ...boardTestEnvironment(root), [workerKey]: marker }"
    elements(owned(selected, env, "cwd"), ['"--no-env-file"', '"test"', '"--timeout"', "String(deadline)",
      '"--reporter=junit"', '"--reporter-outfile=" + report', '"./" + relative', '"-t"', 'escapePattern(name) + "$"'])
    const negative = fn(parsed, "actualWorkerControl")
    requireScope(text(owned(negative, env, "cwd")) === "args", failure)
    elements(variable(negative, "args"), ['"--no-env-file"', '"test"', '"--timeout"', "String(defaultDeadline)",
      '"--reporter=junit"', '"--reporter-outfile=" + report', '"./" + boardFile'])
    const filter = one(calls(negative, "args.push"))
    requireScope(text(filter) === 'args.push("-t", escapePattern(mode === "wrong-filter" ? wrongCase : chosenCase) + "$")', failure)
    const dotenv = fn(parsed, "actualDotenvControl")
    requireScope(text(owned(dotenv, "env: boardWorkerEnvironment(root)", "cwd: root")) === "args", failure)
    elements(variable(dotenv, "args"), ['...(enabled ? [] : ["--no-env-file"])', '"-e"', "script"])
    const child = one(calls(fn(diag, "runChild"), "Bun.spawn"))
    elements(child.arguments[0]!, ["process.execPath", '"--no-env-file"', '"test"', '"--reporter=junit"', '"--reporter-outfile=" + junit', "fixture"])
    properties(child.arguments[1]!, ["cwd: directory", 'stdout: "pipe"', 'stderr: "pipe"', "timeout: 8000",
      'killSignal: "SIGKILL"', "env: boardTestEnvironment(directory)"])
    const tree = one(calls(diag, "ChildProcess.make"))
    properties(tree.arguments[2]!, ["cwd: root", "extendEnv: false", "env", "shell: false", 'stdin: "ignore"',
      'stdout: "pipe"', 'stderr: "pipe"', 'killSignal: "SIGKILL"', "forceKillAfter: 0"])
    requireScope(text(variable(diag, "environment")) === "boardWorkerEnvironment(root)" &&
      text(variable(diag, "protectedArgs")).startsWith('["--no-env-file", "-e",') &&
      calls(diag, "command").some((call) => text(call.arguments[2]!) === "boardWorkerEnvironment(root)" &&
        ts.isArrayLiteralExpression(call.arguments[1]!) && text(call.arguments[1]!.elements[1]!) === '"-e"'), failure)

    // Exact ordered scenario partitions: one unchanged inner body runs once per scenario,
    // under a distinct registered native case with its own original deadline.
    const expectedPartitions = [
      ["host off, public, unknown visibility, stale grant, pending input and ambiguous card/note never call the archive port", ["OFF", "PUBLIC", "UNKNOWN", "FOREIGN", "STALE"], ["PENDING", "AMBIGUOUS", "FOREIGNNOTE", "STALENOTE"]],
      ["duplicate journal identity, oversized payload, prior-task sources, missing input and cap deny source", ["DUP", "LARGE", "PREATTEMPT", "NOINPUT"], ["OLDINPUT", "LIMIT", "UNRECOGNIZED"]],
      ["marked final publication fences consent, privacy and the terminal authorization ordering", ["REVOKEDFINAL", "PUBLICFINAL", "UNKNOWNFINAL"], ["LASTGRANT", "FETCHHEAD"]],
    ] as const
    const partitions = all(actual, (node): node is ts.ForOfStatement => ts.isForOfStatement(node) &&
      text(node.initializer) === "const kinds")
    requireScope(partitions.length === expectedPartitions.length, failure)
    for (const [index, partition] of partitions.entries()) {
      const [name, first, second] = expectedPartitions[index]!
      const matrix = partition.expression
      requireScope(ts.isAsExpression(matrix) && text(matrix.type) === "const" && ts.isArrayLiteralExpression(matrix.expression), failure)
      elements(matrix.expression, [JSON.stringify(first).replaceAll(",", ", "), JSON.stringify(second).replaceAll(",", ", ")])
      requireScope(ts.isExpressionStatement(partition.statement) && ts.isCallExpression(partition.statement.expression), failure)
      const registered = partition.statement.expression
      requireScope(text(registered.expression) === "it.live" && registered.arguments.length === 2 &&
        text(registered.arguments[0]!) === JSON.stringify(name) + ' + " [" + kinds.join(", ") + "]"', failure)
      const loops = all(registered.arguments[1]!, (node): node is ts.ForOfStatement => ts.isForOfStatement(node) &&
        text(node.initializer) === "const kind")
      requireScope(loops.length === 1 && text(loops[0]!.expression) === "kinds", failure)
    }
    const declarations = calls(actual, "expectSpawn")
    requireScope(declarations.length === 1 && text(declarations[0]!) === "expectSpawn(import.meta.path)" &&
      text(one(calls(actual, "isolatedRivetIt")).arguments[2]!) === "() => expectSpawn(import.meta.path)", failure)
    const direct = calls(diag, "expectSpawn")
    requireScope(direct.length === 2 && ["owned Board worker deadline kills root and descendants before a fresh grant process",
      "Board worker rejects broad invocation, wrong filter and wrong nonce and isolates dotenv"].every((name) => {
      const test = one(calls(diag, "test").filter((call) => ts.isStringLiteral(call.arguments[0]!) && call.arguments[0]!.text === name))
      const body = test.arguments[1]
      return body && ts.isArrowFunction(body) && ts.isBlock(body.body) && text(body.body.statements[0]!) === "expectSpawn(import.meta.path)"
    }), failure)
    const registrar = fn(parsed, "isolatedRivetIt")
    requireScope(calls(registrar, "declareSpawn").length === 3 && calls(parsed, "expectSpawn").length === 0 &&
      compact(registrar).includes("declareSpawn() const current = isolateCase(file, name, deadline)") &&
      compact(registrar).includes('enter(name, deadline) declareSpawn() return typeof body === "function" ? body() : body') &&
      compact(registrar).includes("enter(name, timeout) declareSpawn() await body()"), failure)
  }

  inspect(source, diagnostic, board)
  const alter = (value: string, before: string, after: string, occurrences = 1) => {
    requireScope(value.split(before).length === occurrences + 1, "OMNI_BOARD_MUTATION_TARGET: " + before)
    return value.replace(before, after)
  }
  const assignment = pinned.declaredAssignment
  const childEnv = "env: { ...boardTestEnvironment(root), [workerKey]: marker }"
  const reject = (helper: string, proof = diagnostic, caller = board) =>
    expect(() => inspect(helper, proof, caller)).toThrow(failure)
  reject(alter(source, assignment, assignment.replace('"declared"', '"off"')))
  reject(alter(alter(source, ", " + assignment, ""), 'NO_COLOR: "1",', 'NO_COLOR: "1", ' + assignment + ","))
  reject(alter(source, assignment, assignment + ", " + assignment))
  reject(alter(source, "...boardWorkerEnvironment(root)", "...process.env"))
  reject(alter(source, "extendEnv: false, " + childEnv, "extendEnv: true, " + childEnv, 2))
  reject(alter(source, childEnv, "env: { ...boardWorkerEnvironment(root), [workerKey]: marker }", 2))
  reject(alter(source, "env: boardWorkerEnvironment(root)", "env: boardTestEnvironment(root)"))
  reject(alter(source, '"--no-env-file", "test"', '"--no-env-file", "-e"', 2))
  reject(source, alter(diagnostic, "env: boardTestEnvironment(directory)", "env: boardWorkerEnvironment(directory)"))
  reject(source, alter(diagnostic, "const environment = boardWorkerEnvironment(root)", "const environment = boardTestEnvironment(root)"))
  reject(source, diagnostic, alter(board, "() => expectSpawn(import.meta.path)", "() => {}"))
  reject(source, alter(diagnostic, "expectSpawn(import.meta.path)", "void 0", 2))
  reject(source, diagnostic, alter(board, "[\"OFF\", \"PUBLIC\", \"UNKNOWN\", \"FOREIGN\", \"STALE\"]", "[\"PUBLIC\", \"UNKNOWN\", \"FOREIGN\", \"STALE\"]"))
  reject(source, diagnostic, alter(board, "[\"OFF\", \"PUBLIC\", \"UNKNOWN\", \"FOREIGN\", \"STALE\"]", "[\"OFF\", \"PUBLIC\", \"UNKNOWN\", \"FOREIGN\", \"STALE\", \"OFF\"]"))
  reject(source, diagnostic, alter(board, "[\"DUP\", \"LARGE\", \"PREATTEMPT\", \"NOINPUT\"]", "[\"LARGE\", \"PREATTEMPT\", \"NOINPUT\"]"))
  reject(source, diagnostic, alter(board, "[\"DUP\", \"LARGE\", \"PREATTEMPT\", \"NOINPUT\"]", "[\"DUP\", \"LARGE\", \"PREATTEMPT\", \"NOINPUT\", \"DUP\"]"))
  reject(source, diagnostic, alter(board, "[\"REVOKEDFINAL\", \"PUBLICFINAL\", \"UNKNOWNFINAL\"]", "[\"PUBLICFINAL\", \"UNKNOWNFINAL\"]"))
  reject(source, diagnostic, alter(board, "[\"REVOKEDFINAL\", \"PUBLICFINAL\", \"UNKNOWNFINAL\"]", "[\"REVOKEDFINAL\", \"PUBLICFINAL\", \"UNKNOWNFINAL\", \"REVOKEDFINAL\"]"))
}
