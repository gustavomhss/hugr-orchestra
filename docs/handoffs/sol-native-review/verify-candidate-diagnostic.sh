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
    [[ $# == 1 ]] || fail 'Usage: bash verify-candidate-diagnostic.sh baseline'
    expected_head=$baseline_head
    expected_tree=$baseline_tree
    expected_test_blob=$baseline_test_blob
    ;;
  candidate)
    [[ $# == 3 ]] || fail 'Usage: bash verify-candidate-diagnostic.sh candidate <commit-sha> <tree-sha>'
    expected_head=$2
    expected_tree=$3
    expected_test_blob=$frozen_test_blob
    [[ $expected_head =~ ^[0-9a-f]{40}$ && $expected_tree =~ ^[0-9a-f]{40}$ ]] ||
      fail 'Candidate commit and tree must be full Git SHA-1 hex strings.'
    [[ $expected_head != "$baseline_head" ]] || fail 'Candidate mode requires a distinct commit.'
    ;;
  *) fail 'Specify baseline or candidate mode.' ;;
esac

read_git() {
  git --no-optional-locks --no-replace-objects "$@"
}

checkout=$(read_git rev-parse --show-toplevel)
cd "$checkout"
source_file=packages/tui/src/util/error.ts
record_file=packages/tui/src/util/record.ts
test_file=packages/tui/test/util/error.test.ts

assert_pinned_checkout() {
  local head tree status file expected_blob actual_blob
  head=$(read_git rev-parse --verify 'HEAD^{commit}')
  tree=$(read_git rev-parse --verify 'HEAD^{tree}')
  [[ $head == "$expected_head" && $tree == "$expected_tree" ]] ||
    fail 'Checkout commit or tree differs from the supplied pin.'
  status=$(read_git status --porcelain=v1 --untracked-files=all --ignore-submodules=none)
  [[ -z $status ]] || fail 'The complete diagnostic checkout must be clean.'
  for file in "$source_file" "$record_file" "$test_file"; do
    expected_blob=$(read_git rev-parse --verify "$tree:$file")
    actual_blob=$(read_git hash-object --no-filters -- "$file")
    [[ $actual_blob == "$expected_blob" ]] || fail "Literal blob differs from the pinned tree: $file"
    if [[ $file == "$test_file" && $actual_blob != "$expected_test_blob" ]]; then
      fail 'The test file differs from the expected original or frozen test blob.'
    fi
    if [[ $1 == baseline && $file == "$source_file" && $actual_blob != "$baseline_source_blob" ]]; then
      fail 'The pinned baseline tree does not contain the qualified source blob.'
    fi
  done
}

assert_pinned_checkout "$1"
read_git ls-files --error-unmatch -- package.json >/dev/null
bwrap_bin=$(command -v bwrap) || fail 'The hosted diagnostic requires bubblewrap.'
bun_bin=$(command -v bun) || fail 'The hosted diagnostic requires Bun.'
bun_bin=$(realpath -- "$bun_bin")
printf 'SOL diagnostics mode=%s run=%s attempt=%s job=%s head=%s tree=%s source=%s helper=%s test=%s bun=%s\n' \
  "$1" "$GITHUB_RUN_ID" "$GITHUB_RUN_ATTEMPT" "$GITHUB_JOB" "$expected_head" "$expected_tree" \
  "$(read_git hash-object --no-filters -- "$source_file")" "$(read_git hash-object --no-filters -- "$record_file")" \
  "$(read_git hash-object --no-filters -- "$test_file")" "$("$bun_bin" --version)"

sandbox_status=0
# Keep the original checkout and installed dependencies visible at their actual read-only paths.
# Writable scratch lives in a private mount rather than covering a checkout beneath the host's /tmp.
"$bwrap_bin" --unshare-all --unshare-user --disable-userns --die-with-parent --new-session --cap-drop ALL \
  --ro-bind / / --dev /dev --proc /proc --perms 1777 --tmpfs /dev/shm --clearenv \
  --setenv PATH /usr/bin:/bin --setenv HOME /dev/shm --setenv TMPDIR /dev/shm --setenv SOL_DIAGNOSTIC_MODE "$1" \
  --chdir "$checkout/packages/tui" -- "$bun_bin" --no-env-file -e '
    import assert from "node:assert/strict"
    import { appendFileSync } from "node:fs"
    import { errorData, errorFormat, errorMessage } from "./src/util/error"

    assert.throws(() => appendFileSync("../../package.json", "\nSOL read-only diagnostic control\n"), { code: "EROFS" })
    console.log("PASS C56: read-only sandbox refused an append to tracked package.json with EROFS")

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

    let emptyTopCoercions = 0
    const emptyTop = {
      message: "",
      data: { message: "nested diagnostic" },
      toString() {
        emptyTopCoercions++
        return "competing empty-message coercion"
      },
    }
    const requireEmptyTop = (message) => {
      assert.equal(message(emptyTop), "nested diagnostic")
      assert.equal(emptyTopCoercions, 0)
    }
    requireEmptyTop(errorMessage)
    console.log("PASS C7: empty top-level message falls through to the nested message with zero coercions")

    let emptyFallbackCoercions = 0
    const emptyBoth = {
      message: "",
      data: { message: "" },
      toString() {
        emptyFallbackCoercions++
        return "empty messages custom diagnostic"
      },
    }
    const requireEmptyFallback = (message) => {
      assert.equal(message(emptyBoth), "empty messages custom diagnostic")
      assert.equal(emptyFallbackCoercions, 1)
    }
    requireEmptyFallback(errorMessage)
    console.log("PASS C7: empty top-level and nested messages fall through to custom coercion exactly once")

    const requireEmptyFormat = (format) => assert.equal(format({}), "Error (no message)")
    const opaqueCustom = { toString() { return "ResolveMessage: Cannot resolve module" } }
    const requireOpaqueCustom = (format) => assert.equal(format(opaqueCustom), "ResolveMessage: Cannot resolve module")
    requireEmptyFormat(errorFormat)
    requireEmptyFormat((error) => errorData(error).formatted)
    requireOpaqueCustom(errorFormat)
    requireOpaqueCustom((error) => errorData(error).formatted)
    console.log("PASS C6: empty-object and opaque custom formatted diagnostics remain byte-exact")

    const custom = { code: "E_CUSTOM", toString() { return "custom diagnostic" } }
    assert.equal(errorMessage(custom), "custom diagnostic")
    assert.equal(errorFormat(custom), "{\n  \"code\": \"E_CUSTOM\"\n}")
    console.log("PASS C4: custom coercion wins for the message while formatting preserves the enumerable code")

    let nullTopCoercions = 0
    const nullTop = Object.assign(Object.create(null), {
      code: "E_NULL_TOP",
      message: "null-prototype top-level diagnostic",
      toString() {
        nullTopCoercions++
        return "competing null-prototype top-level coercion"
      },
    })
    assert.equal(errorMessage(nullTop), "null-prototype top-level diagnostic")
    assert.equal(nullTopCoercions, 0)

    let nullNestedCoercions = 0
    const nullNested = Object.assign(Object.create(null), {
      code: "E_NULL_NESTED",
      data: { message: "null-prototype nested diagnostic" },
      toString() {
        nullNestedCoercions++
        return "competing null-prototype nested coercion"
      },
    })
    assert.equal(errorMessage(nullNested), "null-prototype nested diagnostic")
    assert.equal(nullNestedCoercions, 0)
    console.log("PASS C9: null-prototype explicit and nested messages win with zero coercions")

    const nullCustom = Object.assign(Object.create(null), {
      code: "E_CUSTOM",
      toString() { return "custom diagnostic" },
    })
    assert.equal(errorMessage(nullCustom), "custom diagnostic")
    assert.equal(errorFormat(nullCustom), "{\n  \"code\": \"E_CUSTOM\"\n}")
    console.log("PASS C43: null-prototype custom coercion wins while formatting preserves the enumerable code")

    let primitiveCoercions = 0
    const nullPrimitive = Object.assign(Object.create(null), {
      code: "E_SYMBOL",
      [Symbol.toPrimitive]() {
        primitiveCoercions++
        return "symbol primitive diagnostic"
      },
    })
    assert.equal(Object.hasOwn(nullPrimitive, Symbol.toPrimitive), true)
    assert.equal(Object.hasOwn(nullPrimitive, "toString"), false)
    const requirePrimitiveMessage = (message) => assert.equal(message(nullPrimitive), "symbol primitive diagnostic")
    const primitiveFormatted = "{\n  \"code\": \"E_SYMBOL\"\n}"
    requirePrimitiveMessage(errorMessage)
    assert.equal(primitiveCoercions, 1)
    assert.equal(errorFormat(nullPrimitive), primitiveFormatted)
    assert.equal(primitiveCoercions, 1)
    console.log("PASS C7: null-prototype Symbol.toPrimitive without toString preserves the diagnostic and exact JSON code")

    class OpaqueError {}
    const opaque = new OpaqueError()
    Object.defineProperty(opaque, "secret", { value: "hidden", enumerable: false })
    const requireOpaqueNames = (format) => assert.equal(format(opaque), "OpaqueError { secret }")
    requireOpaqueNames(errorFormat)
    console.log("PASS C8: opaque fallback preserves OpaqueError { secret } exactly")

    if (process.env.SOL_DIAGNOSTIC_MODE === "baseline") {
      // Mutate the imported baseline implementation only in memory; the checkout stays read-only.
      const formatter = errorFormat.toString()
      const names = "Object.getOwnPropertyNames(error)"
      assert.equal(formatter.split(names).length, 2)
      const droppingNames = new Function(`return (${formatter.replace(names, "[]")})`)()
      assert.throws(() => requireOpaqueNames(droppingNames), {
        code: "ERR_ASSERTION",
        actual: "OpaqueError (no message)",
        expected: "OpaqueError { secret }",
      })
      console.log("PASS C8 in-memory negative control: dropped opaque property names fail the exact oracle")

      // This in-memory guard mutant wrongly treats missing own toString as missing all coercion hooks.
      const bypassPrimitive = (error) => Object.getPrototypeOf(error) === null && !Object.hasOwn(error, "toString")
        ? errorFormat(error)
        : errorMessage(error)
      assert.throws(() => requirePrimitiveMessage(bypassPrimitive), {
        code: "ERR_ASSERTION",
        actual: primitiveFormatted,
        expected: "symbol primitive diagnostic",
      })
      assert.equal(primitiveCoercions, 1)
      console.log("PASS C7 in-memory negative control: a toString-only guard fails the exact Symbol.toPrimitive oracle")

      const changedEmptyFormat = (error) => errorFormat(error).replace("Error (no message)", "Object (no message)")
      assert.throws(() => requireEmptyFormat(changedEmptyFormat), {
        code: "ERR_ASSERTION", actual: "Object (no message)", expected: "Error (no message)",
      })
      const truncatedOpaqueFormat = (error) => errorFormat(error).replace("ResolveMessage: Cannot resolve module", "ResolveMessage")
      assert.throws(() => requireOpaqueCustom(truncatedOpaqueFormat), {
        code: "ERR_ASSERTION", actual: "ResolveMessage", expected: "ResolveMessage: Cannot resolve module",
      })
      console.log("PASS C6 in-memory negative controls: changed empty prefix and truncated opaque format fail the exact oracles")

      const acceptsEmptyTop = (error) => typeof error.message === "string" ? error.message : errorMessage(error)
      assert.throws(() => requireEmptyTop(acceptsEmptyTop), {
        code: "ERR_ASSERTION", actual: "", expected: "nested diagnostic",
      })
      const acceptsEmptyNested = (error) => typeof error.data?.message === "string" ? error.data.message : errorMessage(error)
      assert.throws(() => requireEmptyFallback(acceptsEmptyNested), {
        code: "ERR_ASSERTION", actual: "", expected: "empty messages custom diagnostic",
      })
      assert.equal(emptyTopCoercions, 0)
      assert.equal(emptyFallbackCoercions, 1)
      console.log("PASS C7 in-memory negative controls: accepting empty top-level or nested messages fails the exact oracles")
    }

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
  ' || sandbox_status=$?

assert_pinned_checkout "$1"
exit "$sandbox_status"
