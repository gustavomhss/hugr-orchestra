import { createHash } from "node:crypto"
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const names = ["workspace-paths", "module-catalog", "module-resolver"] as const
const directory = fileURLToPath(new URL("../generated/workspace-paths/", import.meta.url))
const compilerVersion = "5.8.2"
const imports = new Set([...names.map((name) => `./${name}.js`), "node:fs", "node:path"])

/** Compare committed delivery bytes without repairing a stale or missing artifact. */
export function checkWorkspaceBootstrap() {
  const outputs = generate()
  const found = existing()
  if (found.length !== outputs.length)
    throw new Error("WORKSPACE_BOOTSTRAP_OUTPUTS_MISSING")
  outputs.forEach((output) => {
    if (!readFileSync(path.join(directory, output.name)).equals(Buffer.from(output.text)))
      throw new Error(`WORKSPACE_BOOTSTRAP_STALE:${output.name}`)
  })
}

function generate() {
  if (ts.version !== compilerVersion)
    throw new Error(`WORKSPACE_BOOTSTRAP_COMPILER:${ts.version}`)
  return names.map((name) => {
    const sourcePath = `packages/script/src/${name}.ts`
    const bytes = readFileSync(new URL(`./${name}.ts`, import.meta.url))
    const source = bytes.toString("utf8")
    if (source.includes("\r") || !source.endsWith("\n"))
      throw new Error(`WORKSPACE_BOOTSTRAP_SOURCE_LF:${sourcePath}`)
    const result = ts.transpileModule(source, {
      fileName: sourcePath,
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        rewriteRelativeImportExtensions: true,
        newLine: ts.NewLineKind.LineFeed,
      },
    })
    const errors = result.diagnostics?.filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error) ?? []
    if (errors.length > 0)
      throw new Error(`WORKSPACE_BOOTSTRAP_COMPILE:${sourcePath}:${errors.map((diagnostic) => `${diagnostic.code}:${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`).join("\n")}`)
    inspectImports(result.outputText, `${name}.js`)
    return {
      name: `${name}.js`,
      text: `// Generated from ${sourcePath} by TypeScript ${compilerVersion}. Do not edit.\n// Source SHA-256: ${createHash("sha256").update(bytes).digest("hex")}\n${result.outputText}`,
    }
  })
}

function existing() {
  const stat = lstatSync(directory, { throwIfNoEntry: false })
  if (!stat) return []
  if (!stat.isDirectory()) throw new Error("WORKSPACE_BOOTSTRAP_OUTPUT_DIRECTORY")
  return readdirSync(directory, { withFileTypes: true }).map((entry) => {
    if (!entry.isFile() || !names.some((name) => entry.name === `${name}.js`))
      throw new Error(`WORKSPACE_BOOTSTRAP_OUTPUT_UNEXPECTED:${entry.name}`)
    return entry.name
  })
}

function inspectImports(text: string, file: string) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS)
  const inspect = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      if (!ts.isStringLiteral(node.moduleSpecifier) || !imports.has(node.moduleSpecifier.text))
        throw new Error(`WORKSPACE_BOOTSTRAP_IMPORT:${file}:${node.moduleSpecifier.getText(source)}`)
    }
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      const target = node.arguments[0]
      if (node.arguments.length !== 1 || !target || !ts.isStringLiteral(target) || !imports.has(target.text))
        throw new Error(`WORKSPACE_BOOTSTRAP_IMPORT:${file}:${node.getText(source)}`)
    }
    ts.forEachChild(node, inspect)
  }
  inspect(source)
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (args.length !== 1 || (args[0] !== "--check" && args[0] !== "--write"))
    throw new Error("Usage: workspace-bootstrap.ts --check|--write")
  if (args[0] === "--check") checkWorkspaceBootstrap()
  if (args[0] === "--write") {
    const outputs = generate()
    existing()
    mkdirSync(directory, { recursive: true })
    outputs.forEach((output) => writeFileSync(path.join(directory, output.name), output.text))
  }
}
