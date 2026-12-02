#!/usr/bin/env python3
"""Prepare the first code-review input offline from an actual hold and published C."""
import json
from pathlib import Path

from native_post_v11_common import parser, prepare_args, require, sha
from held_candidate_v11 import checked_held
from code_review_v11 import (
    CODE_DIRECTORY, CODE_METHOD, HOST, PREPARATION_SCHEMA, SOURCE_NAMES,
    checked_plan, checked_publication, encoded, native_input, native_inputs,
    native_prompt, read_regular, require_host, write_exact,
)


def main():
    cli = parser(__doc__)
    cli.add_argument("--native-dir", required=True)
    cli.add_argument("--held", required=True)
    cli.add_argument("--publication", required=True)
    args = prepare_args(cli.parse_args())
    require_host(args)
    native_dir = Path(args.native_dir)
    require(args.out.resolve() != native_dir.resolve(), "Keep code preparation separate from the native finish directory")
    require(args.out.resolve() == args.out, "Code preparation output is not canonical")
    state, files = native_inputs(args, native_dir)
    held_raw = read_regular(args.held)
    held = checked_held(held_raw, state)
    plan = checked_plan(held, state)
    publication_raw = read_regular(args.publication)
    publication = checked_publication(publication_raw, held, held_raw, state)
    value = native_input(state, files["work-card.txt"])
    prompt = native_prompt(value)
    files.update({
        "held-candidate-observation.json": held_raw,
        "candidate-c-publication-readback.json": publication_raw,
        "code-review-input.json": encoded(value),
        "code-review-prompt-inline.txt": prompt,
        "code-review-request-inline.json": encoded({"prompt": {"text": prompt.decode()},
                                                    "delivery": "queue", "resume": True}),
    })
    preparation = {
        "schema": PREPARATION_SCHEMA, "host": HOST,
        "nativeSourceDirectory": str(native_dir), "nativeArtifactDirectory": CODE_DIRECTORY,
        "nativeReviewMethod": CODE_METHOD, "validationRecordID": state["validationRecordID"],
        "workCardHash": state["workCardHash"], "planReviewEventID": plan["id"],
        "holdEventID": held["hold"]["id"], "holdChallenge": held["hold"]["data"]["challenge"],
        "resultTree": held["artifact"]["resultTree"], "payloadDigest": publication["payloadDigest"],
        "envelopePath": publication["envelopePath"], "envelopeSHA256": publication["envelopeSHA256"],
        "files": {name: {"bytes": len(raw), "sha256": sha(raw)} for name, raw in files.items()},
        "preparationOnly": True,
        "authority": "Existing actual owner approval and native authorization in the held observation; no new authority created",
    }
    # The manifest is last. This step performs no SSH, native API request or C signing.
    for name, raw in files.items():
        write_exact(args.out, name, raw)
    write_exact(args.out, "code-review-preparation.json", encoded(preparation))
    print(json.dumps({"prepared": True, "host": HOST, "validationRecordID": state["validationRecordID"],
                      "holdEventID": held["hold"]["id"], "resultTree": held["artifact"]["resultTree"],
                      "payloadDigest": publication["payloadDigest"], "files": len(files) + 1,
                      "nativePromptSubmitted": False}, ensure_ascii=False))


if __name__ == "__main__":
    main()
