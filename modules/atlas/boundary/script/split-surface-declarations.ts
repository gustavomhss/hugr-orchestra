import ts from "typescript"

const GROUPS = ["read", "workspace", "impact", "host"] as const
type Group = (typeof GROUPS)[number]
type Declaration = {
  readonly node: ts.Statement
  readonly name: string
  readonly group: Group
  readonly exported: boolean
  readonly kind: "type" | "value"
}

/** Partition one canonical bundle by domain, without duplicating or reconstructing any type declaration. */
export function splitSurfaceDeclarations(content: string) {
  const filename = "surface.d.ts"
  const source = ts.createSourceFile(filename, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  // A small, isolated symbol table distinguishes top-level references from local generics/property names.
  // No libraries, imports, source tree or installed declarations participate in this partition.
  const program = ts.createProgram([filename], { noLib: true, noResolve: true, skipLibCheck: true }, {
    getSourceFile: (name) => name === filename ? source : undefined,
    getDefaultLibFileName: () => "", writeFile: () => {}, getCurrentDirectory: () => "",
    getDirectories: () => [], fileExists: (name) => name === filename,
    readFile: (name) => name === filename ? content : undefined,
    getCanonicalFileName: (name) => name, useCaseSensitiveFileNames: () => true, getNewLine: () => "\n",
  })
  if (program.getSyntacticDiagnostics(source).length) throw new Error("Invalid generated surface declaration")
  const checker = program.getTypeChecker()
  const declarations: Declaration[] = []
  const symbols = new Map<ts.Symbol, Declaration>()
  for (const node of source.statements) {
    if (ts.isExportDeclaration(node) && !node.moduleSpecifier && node.exportClause &&
        ts.isNamedExports(node.exportClause) && node.exportClause.elements.length === 0) continue
    const named = declarationName(node)
    if (!named) throw new Error(`Unsupported surface declaration: ${ts.SyntaxKind[node.kind]}`)
    const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) ?? [] : []
    if (modifiers.some((value) => value.kind === ts.SyntaxKind.DefaultKeyword)) throw new Error("Unexpected default surface export")
    const exported = modifiers.some((value) => value.kind === ts.SyntaxKind.ExportKeyword)
    const value: Declaration = { node, name: named.text, group: groupOf(named.text, exported), exported,
      kind: ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) ? "type" : "value" }
    const symbol = checker.getSymbolAtLocation(named)
    if (!symbol) throw new Error(`Unresolved surface declaration: ${value.name}`)
    const prior = symbols.get(symbol)
    // Function overloads remain in their original order. Other merging is not part of this surface contract.
    if (prior && (!ts.isFunctionDeclaration(node) || !ts.isFunctionDeclaration(prior.node) ||
        prior.group !== value.group || prior.exported !== value.exported))
      throw new Error(`Unsupported merged surface declaration: ${value.name}`)
    symbols.set(symbol, value)
    declarations.push(value)
  }
  const imports = new Map(GROUPS.map((group) => [group, new Map<Group, Set<string>>()]))
  const shared = new Set<string>()
  for (const value of declarations) {
    const visit = (node: ts.Node) => {
      if (ts.isImportTypeNode(node)) throw new Error("Unexpected external import in bundled surface declaration")
      if (ts.isIdentifier(node)) {
        const symbol = checker.getSymbolAtLocation(node)
        const referenced = symbol ? symbols.get(symbol) : undefined
        if (referenced && referenced.group !== value.group) {
          const groupImports = imports.get(value.group)!
          const names = groupImports.get(referenced.group) ?? new Set<string>()
          names.add(referenced.name)
          groupImports.set(referenced.group, names)
          if (!referenced.exported) shared.add(referenced.name)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(value.node)
  }
  const publicExports = new Map<string, Declaration>()
  declarations.filter((value) => value.exported).forEach((value) => publicExports.set(value.name, value))
  const files = GROUPS.map((group) => {
    const dependencies = GROUPS.flatMap((from) => {
      const names = imports.get(group)!.get(from)
      return names?.size ? [`import type { ${[...names].sort().join(", ")} } from "./surface-${from}.js";`] : []
    })
    const statements = declarations.filter((value) => value.group === group).map((value) => {
      const node = value.node
      const text = node.getFullText(source)
      if (value.exported || !shared.has(value.name)) return text
      // Keep every original comment, modifier, overload and declaration byte; only expose a private type
      // to another fragment. The public barrel below deliberately never exports these implementation types.
      const offset = node.getStart(source) - node.getFullStart()
      return `${text.slice(0, offset)}export ${text.slice(offset)}`
    })
    if (statements.length === 0) throw new Error(`Empty surface declaration domain: ${group}`)
    return { name: `surface-${group}.d.ts`, content: `${dependencies.join("\n")}\n${statements.join("").trim()}\n` }
  })
  const reexports = GROUPS.flatMap((group) => (["type", "value"] as const).flatMap((kind) => {
    const names = [...publicExports.values()].filter((value) => value.group === group && value.kind === kind)
      .map((value) => value.name).sort()
    return names.length ? [`export ${kind === "type" ? "type " : ""}{\n${names.map((name) => `  ${name},`).join("\n")}\n} from "./surface-${group}.js";`] : []
  }))
  const barrel = `// Generated from the canonical surface bundle; declarations retain their domain ownership.\n${reexports.join("\n")}\n`
  const exported = ts.createSourceFile(filename, barrel, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const actual = exported.statements.flatMap((node) => {
    if (!ts.isExportDeclaration(node) || !node.exportClause || !ts.isNamedExports(node.exportClause))
      throw new Error("Invalid surface declaration barrel")
    return node.exportClause.elements.map((element) => `${element.name.text}:${node.isTypeOnly ? "type" : "value"}`)
  }).sort()
  const expected = [...publicExports.values()].map((value) => `${value.name}:${value.kind}`).sort()
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("Surface public declaration exports changed")
  return [{ name: filename, content: barrel }, ...files]
}

function declarationName(node: ts.Statement): ts.Identifier | undefined {
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return node.name
  if (ts.isFunctionDeclaration(node)) return node.body ? undefined : node.name
  if (ts.isVariableStatement(node) && node.declarationList.declarations.length === 1) {
    const name = node.declarationList.declarations[0]!.name
    return ts.isIdentifier(name) ? name : undefined
  }
}

function groupOf(name: string, exported: boolean): Group {
  if (name.startsWith("AtlasImpact") || name === "compareWorkspaceImpact") return "impact"
  if (name.startsWith("AtlasRead") || name.startsWith("AtlasCatalog") ||
      ["AtlasSurfaceOptions", "AtlasCoverage", "AtlasOperationValue", "identifyReadManifest", "identifyReadOperation", "readDigest"].includes(name)) return "read"
  if (name.startsWith("Atlas") || name === "openSurface") return "workspace"
  if (!exported || ["StaticOwnReceipt", "parseStaticOwnReceipt", "prepareWorkspaceOwn", "inspectCapturedMemoryRecord"].includes(name)) return "host"
  throw new Error(`Unassigned public surface declaration: ${name}`)
}
