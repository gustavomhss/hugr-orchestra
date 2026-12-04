"""Bounded evidence snapshots; only named current R15 assets have the larger explicit limit."""
import ast

LARGE_LIMIT = 128 * 1024 * 1024
LARGE_CURRENT_FIELDS = ("authorityBundle", "authorityExport", "ownerPreparation", "campaign",
                        "restorationBundle", "coldBundle", "historicalValidationPreparation", "tailOperation")


def snapshot(package, root, rows, fields, links_id):
    old = package.historical
    V, F = old.support.base, old.frozen
    V.need(isinstance(rows, list), "Evidence ledger must be an array")
    selected = [row for row in rows if isinstance(row, dict) and row.get("id") == links_id]
    V.need(len(selected) == 1 and V.digest(selected[0].get("sha256")), "One hash-bound crosslinks record required")
    # The crosslinks themselves keep the original bound. Retain a matching local
    # snapshot when their logical locator is a durable URL.
    small_rows = [row for row in rows if isinstance(row, dict) and row.get("sha256") == selected[0]["sha256"]]
    small = V.Evidence(root, small_rows, fields)
    links = small.json(links_id)
    V.need(links.get("schema") == "sol-final-return-crosslinks-r15", "Explicit current crosslinks required")
    permitted_ids = {links["r15"][name] for name in LARGE_CURRENT_FIELDS}
    if "controlAddendum" in links["r15"]:
        control = links["r15"]["controlAddendum"]
        V.need(isinstance(control, dict) and V.text(control.get("baseline")) and V.text(control.get("publicInstall")),
               "Indexed control baseline and public install receipt required")
        permitted_ids.update((control["baseline"], control["publicInstall"]))
    V.need(all(V.text(value) for value in permitted_ids), "Named current evidence identities required")
    permitted_rows = [row for row in rows if isinstance(row, dict) and row.get("id") in permitted_ids]
    V.need({row["id"] for row in permitted_rows} == permitted_ids, "Named current evidence is absent")
    permitted_hashes = {row["sha256"] for row in permitted_rows}
    permitted_paths = set()
    for row in rows:
        locator = row.get("relative_path_or_durable_url") if isinstance(row, dict) else None
        if isinstance(row, dict) and row.get("sha256") in permitted_hashes and isinstance(locator, str) and not locator.startswith("https://"):
            permitted_paths.add(root.joinpath(*V.relative_path(locator).parts))
    reader_source = F.function_text(old.support.raw["validate_final_return_v11.py"], "file_bytes")
    reader_namespace = dict(vars(V), MAX_FILE=LARGE_LIMIT)
    exec(compile(reader_source, "<r15-bounded-current-evidence-reader>", "exec"), reader_namespace)
    larger = reader_namespace["file_bytes"]

    def read(path):
        return larger(path) if path in permitted_paths else V.file_bytes(path)

    source = old.support.raw["validate_final_return_v11.py"].decode()
    nodes = [node for node in ast.parse(source).body if isinstance(node, ast.ClassDef) and node.name == "Evidence"]
    V.need(len(nodes) == 1, "Exact retained Evidence class required")
    namespace = dict(vars(V), file_bytes=read)
    exec(compile(ast.get_source_segment(source, nodes[0]), "<r15-isolated-evidence-snapshot>", "exec"), namespace)
    result = namespace["Evidence"](root, rows, fields)
    V.need(result.raw[links_id] == small.raw[links_id], "Crosslinks changed during evidence acquisition")
    return result
