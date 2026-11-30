#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == Linux && $(uname -s) == Linux ]] ||
  fail 'Run this control on GitHub Actions Linux.'
[[ -n ${GITHUB_RUN_ID:-} && -n ${GITHUB_RUN_ATTEMPT:-} && -n ${GITHUB_JOB:-} ]] ||
  fail 'Missing GitHub Actions run, attempt or job metadata.'

baseline_head=80bafc4dfdd0188852ce7aeb69b657fb86fd8330
baseline_tree=0f3a164b878a5608f6353527c7042ae5f775f3c1
baseline_source_blob=e1efeec56ffc06ecfadfd902911f1a42d6de13fd
baseline_test_blob=58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17
frozen_test_blob=d5acaeaed47de9a5500bd62c9887c506f7180ba8

case ${1:-} in
  baseline)
    [[ $# == 1 ]] || fail 'Usage: bash qualified-precedence-and-cause.sh baseline'
    expected_head=$baseline_head
    expected_tree=$baseline_tree
    expected_test_blob=$baseline_test_blob
    ;;
  candidate)
    [[ $# == 3 ]] || fail 'Usage: bash qualified-precedence-and-cause.sh candidate <commit-sha> <tree-sha>'
    expected_head=$2
    expected_tree=$3
    expected_test_blob=$frozen_test_blob
    [[ $expected_head =~ ^[0-9a-f]{40}$ && $expected_tree =~ ^[0-9a-f]{40}$ ]] ||
      fail 'Candidate commit and tree must be full Git SHA-1 hex strings.'
    [[ $expected_head != "$baseline_head" ]] || fail 'Candidate mode requires a distinct commit.'
    ;;
  *) fail 'Specify baseline or candidate mode.' ;;
esac

cd "$(git rev-parse --show-toplevel)"
source_file=packages/tui/src/util/error.ts
record_file=packages/tui/src/util/record.ts
test_file=packages/tui/test/util/error.test.ts

assert_pinned_checkout() {
  [[ $(git rev-parse HEAD) == "$expected_head" && $(git rev-parse 'HEAD^{tree}') == "$expected_tree" ]] ||
    fail 'Checkout commit or tree differs from the supplied pin.'
  git diff --quiet -- "$source_file" "$record_file" "$test_file" &&
    git diff --cached --quiet -- "$source_file" "$record_file" "$test_file" ||
    fail 'The control paths must match the pinned checkout.'
  [[ $(git hash-object --no-filters -- "$test_file") == "$expected_test_blob" ]] ||
    fail 'The test file differs from the expected original or frozen test blob.'
  local expected_source_blob
  expected_source_blob=$(git rev-parse "$expected_head:$source_file")
  [[ $1 != baseline || $expected_source_blob == "$baseline_source_blob" ]] ||
    fail 'The pinned baseline tree does not contain the qualified source blob.'
  [[ $(git hash-object --no-filters -- "$source_file") == "$expected_source_blob" ]] ||
    fail 'The implementation differs from the literal source blob in the pinned tree.'
}

assert_pinned_checkout "$1"
printf 'SOL diagnostics mode=%s run=%s attempt=%s job=%s head=%s tree=%s source=%s test=%s bun=%s\n' \
  "$1" "$GITHUB_RUN_ID" "$GITHUB_RUN_ATTEMPT" "$GITHUB_JOB" "$expected_head" "$expected_tree" \
  "$(git hash-object --no-filters -- "$source_file")" "$(git hash-object --no-filters -- "$test_file")" "$(bun --version)"

(
  cd packages/tui
  bun -e '
    import assert from "node:assert/strict"
    import { errorData, errorFormat, errorMessage } from "./src/util/error"

    let topLevelCoercions = 0
    const topLevel = {
      message: "top-level explicit diagnostic",
      toString() {
        topLevelCoercions++
        return "competing top-level custom coercion"
      },
    }
    assert.equal(errorMessage(topLevel), "top-level explicit diagnostic")
    assert.equal(topLevelCoercions, 0)
    console.log("PASS C17: top-level explicit message wins with zero coercions")

    let nestedCoercions = 0
    const nested = {
      data: { message: "nested explicit diagnostic" },
      toString() {
        nestedCoercions++
        return "competing nested custom coercion"
      },
    }
    assert.equal(errorMessage(nested), "nested explicit diagnostic")
    assert.equal(nestedCoercions, 0)
    assert.equal(errorMessage({ toString() { return "custom coercion fallback" } }), "custom coercion fallback")
    console.log("PASS: nested explicit message wins with zero coercions and custom coercion remains a fallback")

    const custom = { code: "E_CUSTOM", toString() { return "custom diagnostic" } }
    assert.equal(errorMessage(custom), "custom diagnostic")
    assert.equal(errorFormat(custom), "{\n  \"code\": \"E_CUSTOM\"\n}")
    console.log("PASS C4: custom coercion wins for the message while formatting preserves the enumerable code")

    const cause = new TypeError("inner diagnostic")
    const outer = new RangeError("outer diagnostic", { cause })
    const outerStack = outer.stack
    const causeStack = cause.stack
    assert.ok(outerStack?.includes("RangeError: outer diagnostic"))
    assert.ok(causeStack?.includes("TypeError: inner diagnostic"))
    const data = errorData(outer)
    assert.equal(data.type, "RangeError")
    assert.equal(data.message, "outer diagnostic")
    assert.equal(data.stack, outerStack)
    assert.equal(data.formatted, outerStack)
    assert.equal(data.cause, causeStack)
    console.log("PASS C9: errorData preserves the outer native RangeError type")
    console.log("PASS C18: errorData retains the native stack and formats the full native cause stack")
  '
)

assert_pinned_checkout "$1"
