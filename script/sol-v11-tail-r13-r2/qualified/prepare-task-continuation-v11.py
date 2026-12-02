#!/usr/bin/env python3
"""Prepare one same-Task continuation offline from actual held/C/code evidence."""
import json
from native_post_v11_common import parser, prepare_args
from task_continuation_v11 import prepare


def main():
    cli = parser(__doc__)
    cli.add_argument("--code-dir", required=True)
    cli.add_argument("--code-observation", required=True)
    args = prepare_args(cli.parse_args())
    result = prepare(args)
    print(json.dumps({key: result[key] for key in (
        "schema", "host", "taskID", "executionSessionID", "holdEventID", "heldReplyID",
        "codeReviewID", "resultTree", "retryBudget", "preparationOnly", "nativeInputSubmitted")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
