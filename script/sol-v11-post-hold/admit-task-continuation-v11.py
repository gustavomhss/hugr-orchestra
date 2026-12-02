#!/usr/bin/env python3
"""Admit the prepared same-Task continuation exactly once after native revalidation."""
import base64
import json
from native_post_v11_common import parser, prepare_args, remote, require, save, sha
from task_continuation_v11 import load_prepared, remote_payload, remote_source


def main():
    cli = parser(__doc__)
    cli.add_argument("--expected-seq", type=int, required=True)
    args = prepare_args(cli.parse_args())
    state, held, publication, code, value, preparation, files = load_prepared(args)
    require(args.expected_seq >= preparation["codeObservationParentHead"],
            "Supply the actual idle parent head at or after the terminal code observation")
    request = files["task-continuation-request.json"]
    extra = remote_payload(state, held, publication, code, value, preparation)
    extra.update({
        "expectedSequence": args.expected_seq,
        "requestB64": base64.b64encode(request).decode(), "requestSHA256": sha(request),
        "files": {name: {"base64": base64.b64encode(raw).decode(), "bytes": len(raw), "sha256": sha(raw)}
                  for name, raw in files.items()},
    })
    source = remote_source(held, publication, admission=True) + "continuation_admit()\n"
    observation = remote(args, source, extra, label="task-continuation-admission", timeout=180)
    save(args, "task-continuation-admission-readback.json", observation)
    print(json.dumps({key: item for key, item in observation.items()
                      if key not in ("response", "qualificationReport")}, ensure_ascii=False))
    require(observation.get("state") == "admitted",
            "Admission response is uncertain. Observe and reconcile; never repeat the POST automatically.")


if __name__ == "__main__":
    main()
