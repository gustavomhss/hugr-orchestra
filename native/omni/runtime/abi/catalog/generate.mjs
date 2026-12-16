// CI and maintenance only. Never write to the reference used by the acceptance cases.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readCatalog } from "./catalog.mjs";
import { render } from "./render.mjs";

export function generate(mode, directory) {
  if (!directory || !["--write", "--check"].includes(mode)) {
    throw new Error("usage: node generate.mjs (--write NEW_DIRECTORY | --check EXISTING_DIRECTORY)");
  }
  const files = render(readCatalog());
  if (mode === "--write") {
    mkdirSync(directory);
    for (const [name, contents] of Object.entries(files)) {
      writeFileSync(join(directory, name), contents, { flag: "wx" });
    }
    return;
  }
  const entries = readdirSync(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !Object.hasOwn(files, entry.name)) throw new Error("unexpected file " + entry.name);
  }
  for (const [name, expected] of Object.entries(files)) {
    const contents = readFileSync(join(directory, name));
    if (!contents.equals(Buffer.from(expected))) throw new Error("stale output " + name);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  generate(...process.argv.slice(2));
}
