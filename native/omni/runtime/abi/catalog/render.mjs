// Signature and layout projections. The partial map set is deliberately internal.
import { expand } from "./catalog.mjs";

const builtins = { uint8_t: "u8", uint16_t: "u16", uint32_t: "u32", uint64_t: "u64", size_t: "usize", void: "core::ffi::c_void" };
const sorted = object => Object.keys(object).sort();
const snake = name => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

function cType(type, prefix = true) {
  if (typeof type === "string") return !prefix || Object.hasOwn(builtins, type) ? type : "hugr_fabric_" + snake(type);
  if (type.const?.const) return cType(type.const, prefix) + " const*";
  return type.const ? "const " + cType(type.const, prefix) + "*" : cType(type.mut, prefix) + "*";
}

function rustType(type) {
  if (typeof type === "string") return builtins[type] ?? type;
  return type.const ? "*const " + rustType(type.const) : "*mut " + rustType(type.mut);
}

const cParams = (params, prefix) => params.map(([k, v]) => cType(v, prefix) + " " + k).join(", ");
const rsParams = params => params.map(([k, v]) => (k === "ref" ? "r#ref" : k) + ": " + rustType(v)).join(", ");

function constants({ domains }) {
  const values = new Map();
  for (const domain of sorted(domains)) {
    for (const member of sorted(domains[domain])) {
      const key = domain + "_" + member;
      if (values.has(key)) throw new Error("duplicate projected constant " + key);
      values.set(key, domains[domain][member]);
    }
  }
  return values;
}

function fragments(files, records, extension, renderRecord) {
  const names = [];
  let chunk = [];
  function flush() {
    const file = `records_${names.length + 1}.${extension}`;
    files[file] = chunk;
    names.push(file);
    chunk = [];
  }
  for (const name of records) {
    const record = renderRecord(name);
    if (chunk.length + record.length > 380) flush();
    chunk.push(...record);
  }
  if (chunk.length) flush();
  return names;
}

function header(catalog, files) {
  const { aliases, layouts, types, order, slots, negotiation, returns } = catalog;
  const result = cType(returns);
  const records = [...order, ...types.incomplete].sort();
  const names = [...Object.keys(aliases), ...records, "ApiV1"].map(name => cType(name));
  if (new Set(names).size !== names.length) throw new Error("duplicate C type");
  const lines = [
    "/* Internal review only. These declarations do not imply runtime support. */",
    "#ifndef HUGR_FABRIC_CATALOG_V1_H", "#define HUGR_FABRIC_CATALOG_V1_H",
    "#include <stddef.h>", "#include <stdint.h>", '#ifdef __cplusplus', 'extern "C" {', "#endif", "",
  ];
  files["constants.h"] = [...constants(catalog)].map(([name, value]) => `#define HUGR_FABRIC_${name} UINT32_C(${value})`);
  lines.push('#include "constants.h"');
  for (const name of sorted(aliases)) lines.push(`typedef ${aliases[name]} ${cType(name)};`);
  for (const name of records) lines.push(`typedef struct ${cType(name)} ${cType(name)};`);
  const blocks = fragments(files, order, "h", name => [
    `struct ${cType(name)} {`, ...layouts[name].map(([field, type]) => `    ${cType(type)} ${field};`), "};",
  ]);
  for (const file of blocks) lines.push(`#include "${file}"`);
  lines.push("typedef struct hugr_fabric_api_v1 {");
  for (const { name, params } of slots) lines.push(`    ${result} (*${name})(${cParams(params)});`);
  lines.push("} hugr_fabric_api_v1;", `${result} ${negotiation.symbol}(${cParams(negotiation.params)});`,
    "#ifdef __cplusplus", "}", "#endif", "#endif");
  return lines;
}

function rust(catalog, files) {
  const { aliases, layouts, types, order, slots, negotiation, returns } = catalog;
  const lines = ["// Internal catalog projection. Only complete records can be constructed."];
  for (const name of sorted(aliases)) lines.push(`pub type ${name} = ${rustType(aliases[name])};`);
  for (const name of [...types.incomplete].sort()) lines.push(`#[repr(C)] pub struct ${name} { _opaque: [u8; 0] }`);
  const blocks = fragments(files, order, "rs", name => [
    "#[repr(C)]", "#[derive(Clone, Copy)]", `pub struct ${name} {`,
    ...layouts[name].map(([field, type]) => `    pub ${field}: ${rustType(type)},`), "}",
  ]);
  for (const file of blocks) lines.push(`include!("${file}");`);
  lines.push("#[repr(C)]", "#[derive(Default)]", "pub struct ApiV1 {");
  // Nullable on the wire so a consumer can reject a missing field before use.
  for (const { name, params } of slots) {
    lines.push(`    pub ${name}: Option<unsafe extern "C" fn(${rsParams(params)}) -> ${returns}>,`);
  }
  lines.push("}", "impl ApiV1 {", "    pub fn complete(&self) -> bool {");
  for (const { name } of slots) lines.push(`        self.${name}.is_some()${name === slots.at(-1).name ? "" : " &&"}`);
  lines.push("    }", "}", 'unsafe extern "C" {',
    `    pub fn ${negotiation.symbol}(${rsParams(negotiation.params)}) -> ${returns};`, "}");
  return lines;
}

function reference(catalog) {
  const { slots, negotiation, returns, order, layouts, numbers, types } = catalog;
  const lines = [
    "# Internal ABI catalog · signature review", "",
    "This projection is incomplete. It does not certify a provider.", "",
    "## Negotiation", "",
    `    ${returns} ${negotiation.symbol}(${cParams(negotiation.params, false)})`, "",
    "## Mandatory table", "",
  ];
  for (const { position, name, params, lifetime, outcome } of slots) {
    lines.push(`    ${position} ${returns} ${name}(${cParams(params, false)})`,
      "      " + JSON.stringify({ lifetime, outcome }));
  }
  lines.push("", "## Records", "");
  for (const name of order) {
    const form = Object.hasOwn(types.prefix, name) ? "prefix" : "fixed";
    lines.push(`    ${form} ${name} { ${cParams(layouts[name], false)} }`);
  }
  lines.push("", "## Result bodies and ownership", "");
  for (const name of sorted(numbers.KIND)) {
    const { id, value, resource } = numbers.KIND[name];
    lines.push(`    ${id} ${name} value=${value ?? "-"} resource=${resource}`);
  }
  lines.push("", "## Field contracts", "");
  for (const relation of ["domains", "counts", "presence", "pointers", "batch"]) {
    for (const path of sorted(types[relation])) {
      lines.push(`    ${relation} ${path} ${JSON.stringify(types[relation][path])}`);
    }
  }
  lines.push("", "## Constants", "");
  for (const domain of sorted(catalog.domains)) lines.push(`    ${domain} ${JSON.stringify(catalog.domains[domain])}`);
  return lines;
}

export function render(source) {
  const catalog = expand(source);
  const values = ["// Numeric contract for the internal ABI projection."];
  for (const [name, value] of constants(catalog)) values.push(`pub const ${name}: u32 = ${value};`);
  const files = { "constants.rs": values };
  files["catalog.h"] = header(catalog, files);
  files["catalog.rs"] = rust(catalog, files);
  files["reference.md"] = reference(catalog);
  for (const [name, lines] of Object.entries(files)) {
    if (!name.endsWith(".md") && lines.length > 400) throw new Error(name + ": file exceeds 400 lines");
    files[name] = lines.join("\n") + "\n";
  }
  return files;
}
