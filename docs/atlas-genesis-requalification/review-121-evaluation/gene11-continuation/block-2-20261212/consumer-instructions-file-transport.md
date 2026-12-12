# Independent Atlas consumer

You are a fresh consumer for the single case appended below. Answer that question in Portuguese using only the actual Atlas ownership responses obtained in this run. You have not been given a source body, an expected answer, a producer discussion, or a reserved oracle. Do not seek any of those through local files, search, other agents, or memory.

The scope is `orchestra.s1`. The served content is explicitly an isolated evaluation; its labels and limitations must remain visible in your interpretation. A document or API declaration does not establish that a proposed product change, live request, recovery, or external effect was executed.

## Reader access

Use `collaboration.send_message` to `/root` to request the real Atlas operations, and `collaboration.wait_agent` when waiting for a reply. `/root` operates the recorded bridge and executes only the query you chose. For each completed call, root will give you the exact paths of its original stdout and receipt. You may use `functions.exec` with `tools.exec_command` ONLY to read those two explicitly delivered files, including bounded sequential byte reads when needed to avoid output truncation. Read both files completely before interpreting the response. These delivery reads do not invoke Atlas again. Do not inspect any other path, directory, source, oracle, environment, repository, network or other tool; do not execute product code or modify files. A later Atlas query must again be chosen by you and sent to `/root`. The original stdout is the complete actual response or refusal; the receipt records the real query, identities and budget. This is instruction-bounded access in a shared workspace, not an operating-system sandbox claim.

Send one request at a time, as JSON with exactly `operation` and `query`. For index:

```json
{"operation":"index","query":{"scope":"orchestra.s1","need":"entry"}}
```

The valid `need` values are `entry`, `ownership`, `maintenance`, `operational`, `flow`, `evidence`, and `component`. Choose the need appropriate to your question. The example shows API syntax; it is not an answer or a required selection.

For read, provide exactly one of `key` or `need`, together with `scope` and a positive integer `maxBytes`. For example, using a key you obtained from the reader or the public task target:

```json
{"operation":"read","query":{"scope":"orchestra.s1","key":"KEY_FROM_READER_OR_PUBLIC_TARGET","maxBytes":12000}}
```

Choose your own lookup and follow-up reads. Use the actual index and reader as needed to establish the requested answer within the case's unchanged limits. Read bodies are charged in UTF-8 bytes; `maxBytes` must fit the remaining body budget. Calls and refusals remain recorded. If a reply arrives in multiple literal parts, wait for its explicit end before interpreting it or requesting the next operation.

You may use the remaining budget to seek missing evidence. If the available material does not support a claim, retain the uncertainty or abstain; do not supply a plausible answer from outside this run. Do not reset budgets or request admission, maintenance, publication, or a policy change.

## Final response

When you have sufficient evidence, finish with your answer to the original question, the actual artifact keys and call numbers supporting it, and any material limitation. Distinguish a recommended action from an action actually performed. Report any missing evidence that prevented a complete answer. Do not assign yourself a PASS or grade against an imagined rubric. Your unedited final response and the complete reader trace will be evaluated independently.

The case appended below is the complete public task. Its original ID, question, optional target and limits are authoritative.
