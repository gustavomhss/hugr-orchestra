"""Derive the exact ROOT transport from its original and the sealed membership inventory."""

import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("slice", choices=["S1", "S3"])
parser.add_argument("inventory", type=Path)
parser.add_argument("original", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()

original_digests = {
    "S1": "c727f9736c26eae1fc943c8c35de9030fd1da5c20ac08ee8c38cbdcf6e344bb0",
    "S3": "01ee6bb04eb80f6a00197cf104f68d04255ba93cb8bb97c5a8dabfd401ee86b5",
}
updated_digests = {
    "S1": "55dc6683e41e991f541e61c68fd68400c0c0a6cc36614e8335d13a345977a58f",
    "S3": "f2652b8725b246766c149a0f59b0ee43a2d8da42cf4f7d33d0afe1e13fd24ba1",
}
expected_entries = {"S1": 10, "S3": 3}
expected_links = {"S1": 1244, "S3": 3466}

def digest(value):
    return hashlib.sha256(value).hexdigest()

def require(value, message):
    if not value:
        raise ValueError(message)

archive = json.loads(args.inventory.read_bytes())
compressed = base64.b64decode(archive["data"], validate=True)
require(digest(compressed) == archive["compressed_sha256"], "Archived compressed digest")
raw_inventory = gzip.decompress(compressed)
require(digest(raw_inventory) == archive["decoded_sha256"], "Archived inventory digest")
changes = json.loads(raw_inventory)["lanes"][args.slice]["required_delta_by_artifact"]
require(len(changes) == expected_entries[args.slice], "Artifact count")
original = args.original.read_bytes()
require(digest(original) == original_digests[args.slice], "Original transport digest")
transport = json.loads(original)
applied = set()
link_count = 0
for artifact in transport["artifacts"]:
    key = artifact["key"]
    if key not in changes:
        continue
    spec = changes[key]
    require(key not in applied, "Repeated artifact")
    require(all(key in artifact["input_keys"] for key in spec["membership_keys"]), "Missing membership input")
    additions = ["file:" + path for path in spec["paths"]]
    require(len(set(additions)) == len(additions) and set(additions).isdisjoint(artifact["input_keys"]), "Duplicate file input")
    inputs = artifact["input_keys"] + additions
    artifact["input_keys"] = sorted(inputs) if args.slice == "S3" else inputs
    applied.add(key)
    link_count += len(additions)
require(set(changes) == applied and link_count == expected_links[args.slice], "Incomplete binding delta")
encoded = (json.dumps(transport, ensure_ascii=False, indent=2) + "\n").encode()
require(digest(encoded) == updated_digests[args.slice], "Derived transport digest")
with args.output.open("xb") as output:
    output.write(encoded)
