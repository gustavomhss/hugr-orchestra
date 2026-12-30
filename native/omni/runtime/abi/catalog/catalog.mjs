// Development-time reader for the ABI contract. Never loaded by a Fabric consumer.
import { readFileSync } from "node:fs";

function requireAt(condition, path, rule) {
  if (!condition) throw new Error(path + ": " + rule);
}

export function parseCatalogFile(source, file) {
  const value = JSON.parse(source);
  // JSON.parse accepts an overwritten key. Scan only strings and object boundaries
  // after syntax validation, decoding escapes before comparing keys.
  const scopes = [];
  for (const [token] of source.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (token === "{") scopes.push(new Set());
    else if (token === "}") scopes.pop();
    else if (token.endsWith(":")) {
      const name = JSON.parse(token.slice(0, -1));
      requireAt(!scopes.at(-1).has(name), file, "duplicate key " + name);
      scopes.at(-1).add(name);
    }
  }
  return value;
}

export function readCatalog() {
  const load = file => parseCatalogFile(readFileSync(new URL(file, import.meta.url), "utf8"), file);
  const types = load("types.json");
  const layouts = load("layouts.json");
  fields(layouts, ["fixed","prefix"], "layouts");
  for (const key of ["fixed","prefix"]) {
    unique([...Object.keys(types[key]), ...Object.keys(layouts[key])], key);
    Object.assign(types[key], layouts[key]);
  }
  return { api: load("api.json"), types, numbers: load("values.json") };
}

function fields(object, expected, path) {
  requireAt(object && typeof object === "object" && !Array.isArray(object), path, "expected object");
  const actual = Object.keys(object);
  for (const key of expected) requireAt(Object.hasOwn(object, key), path, "missing " + key);
  for (const key of actual) requireAt(expected.includes(key), path, "unknown " + key);
}

function unique(list, path) {
  const seen = new Set();
  for (const item of list) {
    requireAt(!seen.has(item), path, "duplicate " + item);
    seen.add(item);
  }
  return seen;
}

function pairList(list, path) {
  requireAt(Array.isArray(list) && list.length > 0, path, "expected pairs");
  for (const pair of list) {
    requireAt(Array.isArray(pair) && pair.length === 2 && /^[a-z][a-z0-9_]*$/.test(pair[0])
      && typeof pair[0] === "string", path, "invalid field");
  }
  unique(list.map(([name]) => name), path);
}

function properties(record, path) {
  requireAt(record && typeof record === "object" && !Array.isArray(record), path, "expected map");
  return Object.entries(record);
}

function checkNumbers({ values, flags, KIND, SUBJECT, ROW }, records) {
  const variants = { KIND, SUBJECT, ROW };
  unique([...Object.keys(values), ...Object.keys(flags), ...Object.keys(variants)], "domain");
  const domains = { ...values, ...flags };
  for (const [domain, definitions] of Object.entries(variants)) {
    const ids = {};
    for (const [name, entry] of properties(definitions, domain)) {
      fields(entry, domain === "KIND" ? ["id","value","resource"] : ["id","value"], domain + "." + name);
      requireAt(entry.value === null || records.has(entry.value), name, "unknown body");
      if (domain === "KIND") requireAt(Object.hasOwn(values.RESOURCE, entry.resource), name, "unknown resource");
      ids[name] = entry.id;
    }
    domains[domain] = ids;
  }
  for (const [domain, members] of Object.entries(domains)) {
    requireAt(/^[A-Z][A-Z0-9_]*$/.test(domain), domain, "domain name");
    unique(Object.values(members), domain);
    for (const [name, id] of properties(members, domain)) {
      const path = domain + "." + name;
      requireAt(/^[A-Z][A-Z0-9_]*$/.test(name), path, "constant name");
      requireAt(Number.isInteger(id) && id >= 0 && id <= 0xffff_ffff, path, "expected uint32_t");
      if (Object.hasOwn(flags, domain)) requireAt(id > 0 && (id & (id - 1)) === 0, path, "expected one bit");
    }
  }
  return domains;
}

function checkFlag(name, flags, path) {
  const [group, bit, ...extra] = name.split(".");
  requireAt(extra.length === 0 && Object.hasOwn(flags, group) && Object.hasOwn(flags[group], bit), path, "unknown flag " + name);
}

function checkOutcome(outcome, numbers, path) {
  let kinds;
  if (Object.hasOwn(outcome, "mode")) {
    fields(outcome, ["mode","clear","set"], path);
    checkFlag(outcome.mode, numbers.flags, path);
    kinds = [outcome.clear, outcome.set];
  } else if (Object.hasOwn(outcome, "by")) {
    fields(outcome, ["by","cases"], path);
    requireAt(outcome.by === "TreeTarget.kind", path, "invalid selector");
    fields(outcome.cases, Object.keys(numbers.values.TREE_TARGET), path);
    kinds = Object.values(outcome.cases);
  } else {
    fields(outcome, ["one_of"], path);
    kinds = outcome.one_of;
    requireAt(Array.isArray(kinds) && kinds.length > 0, path, "missing variants");
  }
  unique(kinds, path);
  for (const kind of kinds) requireAt(Object.hasOwn(numbers.KIND, kind), path, "unknown KIND " + kind);
}

function checkDirect({ lifetime, direct }, path) {
  if (typeof lifetime === "string") {
    requireAt(["close","observe","drain","cancel_local","claim","return","direct"].includes(lifetime), path, "unknown lifetime");
    return;
  }
  const key = Object.hasOwn(lifetime, "own") ? "own" : "borrow";
  fields(lifetime, [key], path);
  const type = new Map(direct).get(lifetime[key]);
  requireAt(key === "own" ? type?.mut : typeof type === "string", path, "invalid lifetime target");
}

function expandSlots(api, numbers, validate) {
  fields(api.submit, ["first","last"], "submit");
  pairList(api.submit.first, "submit.first");
  pairList(api.submit.last, "submit.last");
  requireAt(Array.isArray(api.slots) && api.slots.length === 44, "slots", "expected 44 entries");
  const slots = [...api.slots].sort(([a], [b]) => a - b);
  unique(slots.map(([, name]) => name), "slots");
  return slots.map((row, index) => {
    const [position, name, entry] = row;
    const path = "slot " + (index + 1) + " " + name;
    requireAt(Array.isArray(row) && row.length === 3 && position === index + 1, path, "invalid position");
    requireAt(typeof name === "string" && /^[a-z][a-z_0-9]*$/.test(name), path, "invalid name");
    const submit = Object.hasOwn(entry, "submit");
    requireAt(submit === name.endsWith("_start"), path, "submission convention");
    fields(entry, submit ? ["submit","outcome"] : ["direct","lifetime"], path);
    if (submit) pairList(entry.submit, path);
    const params = submit ? [...api.submit.first, ...entry.submit, ...api.submit.last] : entry.direct;
    validate(params, path);
    if (submit) checkOutcome(entry.outcome, numbers, path);
    else checkDirect(entry, path);
    return submit ? { position, name, params, lifetime: "submit", outcome: entry.outcome }
      : { position, name, params, lifetime: entry.lifetime };
  });
}

function checkRelations(types, fieldsByPath, domains, flags) {
  const lookup = name => fieldsByPath.get(name);
  for (const [name, domain] of properties(types.domains, "domains")) {
    const ty = lookup(name);
    requireAt((ty === "uint32_t" || ty?.const === "uint32_t") && Object.hasOwn(domains, domain), name, "invalid domain");
  }
  for (const [name, count] of properties(types.counts, "counts")) {
    const owner = name.split(".")[0];
    requireAt(lookup(name)?.const && lookup(owner + "." + count) === "size_t", name, "invalid vector count");
  }
  for (const [name, flag] of properties(types.presence, "presence")) {
    checkFlag(flag, flags, name);
    const scope = name.split(".")[0];
    requireAt(lookup(name) && types.domains[scope + ".flags"] === flag.split(".")[0], name, "invalid presence domain");
  }
  for (const [name, rule] of properties(types.pointers, "pointers")) {
    requireAt(lookup(name)?.const && ["required","optional","conditional"].includes(rule), name, "invalid pointer rule");
  }
  for (const [owner, list] of Object.entries({ ...types.fixed, ...types.prefix })) {
    for (const [name, type] of list) {
      if (!type.const) continue;
      const path = owner + "." + name;
      const relations = [types.counts, types.presence, types.pointers].filter(group => Object.hasOwn(group, path));
      requireAt(relations.length === 1, path, "expected one pointer rule");
    }
  }
  fields(types.batch, ["take.items"], "batch");
  const batch = types.batch["take.items"];
  fields(batch, ["capacity","written"], "take.items");
  requireAt(lookup("take.items")?.mut === "Completion" && lookup("take." + batch.capacity) === "size_t"
    && lookup("take." + batch.written)?.mut === "size_t", "take.items", "invalid batch");
}

export function expand({ api, types, numbers }) {
  fields(api, ["abi","calling_convention","returns","negotiation","submit","slots"], "api");
  fields(types, ["scalars","references","incomplete","fixed","prefix","shared","domains","counts","presence","pointers","batch"], "types");
  fields(numbers, ["values","flags","KIND","SUBJECT","ROW"], "numbers");
  fields(types.scalars, ["Status"], "scalars");
  fields(types.references, ["uint64_t"], "references");
  const negotiation = api.negotiation;
  fields(negotiation, ["symbol","params","fixed"], "negotiation");
  requireAt(negotiation.symbol === "hugr_fabric_get_api_v1", "negotiation", "wrong symbol");
  requireAt(JSON.stringify(api.abi) === "[1,0]" && api.calling_convention === "C"
    && api.returns === "Status" && types.scalars.Status === "uint32_t", "api", "unsupported base");

  const aliases = { ...types.scalars, ...Object.fromEntries(types.references.uint64_t.map(name => [name,"uint64_t"])) };
  const records = unique(["ApiInfoV1", ...Object.keys(types.fixed), ...Object.keys(types.prefix),
    ...Object.keys(types.shared), ...types.incomplete], "types");
  const nominal = unique(["Status", ...types.references.uint64_t, ...records], "types");
  for (const name of nominal) requireAt(typeof name === "string" && /^[A-Z][a-zA-Z0-9]*$/.test(name), name, "invalid type");
  const known = new Set([...nominal, "uint8_t", "uint16_t", "uint32_t", "uint64_t", "size_t"]);
  const domains = checkNumbers(numbers, records);
  const paths = new Map(Object.entries(types.scalars));
  const validate = (pairs, context) => {
    pairList(pairs, context);
    for (const [field, type] of pairs) {
      const path = context + "." + field;
      if (typeof type === "string") {
        requireAt(known.has(type) && !types.incomplete.includes(type), path, "invalid value type " + type);
      } else {
        const mode = Object.hasOwn(type, "const") ? "const" : "mut";
        fields(type, [mode], path);
        const target = type[mode];
        if (mode === "const" && typeof target === "object") {
          fields(target, ["const"], path);
          requireAt(Object.hasOwn(types.prefix, target.const), path, "invalid pointer vector");
        } else {
          requireAt(target === "void" || known.has(target), path, "unknown pointer type " + target);
        }
      }
    }
  };
  validate(negotiation.params, "negotiation");
  const layouts = { ApiInfoV1: negotiation.fixed, ...types.fixed, ...types.prefix };
  for (const [name, target] of properties(types.shared, "shared")) {
    requireAt(Object.hasOwn(types.fixed, target), name, "invalid fixed record");
    layouts[name] = types.fixed[target];
  }
  const order = [];
  const visiting = new Set();
  function visit(name) {
    if (order.includes(name)) return;
    requireAt(!visiting.has(name), name, "recursive value");
    visiting.add(name);
    const pairs = layouts[name];
    validate(pairs, name);
    if (Object.hasOwn(types.prefix, name)) {
      const [field, type] = pairs[0];
      requireAt((field === "struct_size" && type === "uint32_t") ||
        (field === "base" && Object.hasOwn(types.prefix, type)), name, "invalid prefix");
    }
    for (const [field, type] of pairs) {
      paths.set(name + "." + field, type);
      if (typeof type === "string" && Object.hasOwn(layouts, type)) visit(type);
    }
    visiting.delete(name);
    order.push(name);
  }
  for (const name of Object.keys(layouts).sort()) visit(name);
  const slots = expandSlots(api, numbers, validate);
  for (const { name, params } of slots) {
    for (const [param, type] of params) paths.set(name + "." + param, type);
  }
  checkRelations(types, paths, domains, numbers.flags);
  return { aliases, layouts, order, domains, slots, negotiation, types, numbers,
    abi: api.abi, callingConvention: api.calling_convention, returns: api.returns };
}
