"""B1 gate. Called from native/omni by scripts/ci.mjs on all three runners."""
import json
import os
from pathlib import Path
import re
import shutil
import statistics
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
MANIFEST = Path("intelligence/Cargo.toml")
PACKAGE = "fabric-intelligence"
JOURNEY = "journey::windows_keyboard_and_agent_reopen_the_same_point"
REQUIRED = {
    "read::trace::tests::admit_before_decode",
    "trace::c0_rejections",
    "trace::strict_sequence_even_when_both_events_are_samples",
    "trace::exclusive_cursor_and_real_holes",
    "trace::safe_numbers_and_utf16",
    "trace::escaped_utf16_requires_pairs",
    "trace::missing_start_alone_cannot_hide_exit",
    "trace::outcome_fields_are_required_and_times_do_not_reorder",
    "inspect::exact_selection_does_not_consume_or_change_replay",
    "inspect::gap_is_a_single_stop_and_not_a_result",
    "inspect::never_substitute_a_copy_or_inherit_authority",
    "inspect::wire_references_require_named_fields",
    "verify::open_only_the_bound_bytes",
    "verify::reauthorize_each_participant_before_access_and_after_hashing",
    "verify::replacing_the_path_cannot_substitute_bytes",
    "verify::revocation_between_blocks_stops_delivery",
    JOURNEY,
    "journey::linux_whole_attempt_and_citation_agree",
    "journey::coverage_is_per_stream_and_unknown_is_not_zero",
    "journey::actual_input_and_agent_output_round_trip",
}
CONTROLS = [
    ("src/read/trace/parse.rs", "seq <= last", "seq < last",
     "trace::strict_sequence_even_when_both_events_are_samples"),
    ("src/read/inspect/mod.rs", "e.seq < a);", "e.seq <= a);",
     "inspect::exact_selection_does_not_consume_or_change_replay"),
    ("src/artifacts/verify/mod.rs", ' || format!("{:x}", hash.finalize()) != expected.sha256', '',
     "verify::open_only_the_bound_bytes"),
    ("examples/inspect/console.rs", "let trace = reader::load", "reference.selection = None;\n    let trace = reader::load",
     "journey::actual_input_and_agent_output_round_trip"),
]


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def cargo(command, *args, cwd=None, negative=False):
    cmd = ["cargo", command, "--locked", "--manifest-path", str(MANIFEST), "-p", PACKAGE, *args]
    result = subprocess.run(cmd, cwd=cwd, stdout=subprocess.PIPE, timeout=360)
    output = result.stdout.decode("utf-8")
    if result.returncode and not negative:
        print(output)
        result.check_returncode()
    return result.returncode, output


def controls():
    # Keep the checkout immutable. Separate target from the final release pass.
    with tempfile.TemporaryDirectory(prefix="b1-", dir=ROOT.parent) as folder:
        work = Path(folder)
        copy = work / ROOT.name
        copy.mkdir()
        for part in ("src", "examples", "tests"):
            shutil.copytree(ROOT / part, copy / part)
        for part in ("Cargo.toml", "Cargo.lock"):
            shutil.copyfile(ROOT / part, copy / part)
        shutil.copytree(ROOT.parent / "contracts/fixtures", work / "contracts/fixtures")
        for i, (name, old, new, case) in enumerate(CONTROLS, 1):
            path = copy / name
            original = path.read_text(encoding="utf-8")
            require(original.count(old) == 1, f"WP0{i} mutation point changed")
            path.write_text(original.replace(old, new), encoding="utf-8")
            code, output = cargo("test", "--target-dir", str(work / "target"), "--test", "b1",
                                 "--", "--exact", case, "--color", "never", cwd=work, negative=True)
            require(code == 101 and f"test {case} ... FAILED" in output and "1 failed" in output,
                    f"Expected a failed assertion for {case}, got exit {code}\n{output}")
            path.write_text(original, encoding="utf-8")
            print(f"B1 WP0{i} detected and reverted {case}", flush=True)


def suite():
    _, output = cargo("test", "--release", "--all-targets", "--message-format=json",
                      "--", "--show-output", "--color", "never")
    binaries = []
    for line in output.splitlines():
        if not line.startswith("{"):
            continue
        record = json.loads(line)
        if (record.get("reason") == "compiler-artifact" and record["target"]["name"] == "b1"
                and "test" in record["target"]["kind"] and record["executable"]):
            binaries.append(record["executable"])
    passed = re.findall(r"^test ([\w:]+) \.\.\. ok\r?$", output, re.MULTILINE)
    require(len(binaries) == 1, "Missing or ambiguous B1 test program")
    require(not re.search(r"\b[1-9]\d* (?:ignored|filtered out)", output), "Incomplete test selection")
    require(all(passed.count(case) == 1 for case in REQUIRED), f"Missing or duplicate case. Passed {passed}")
    for case in sorted(passed):
        print("B1 pass", case)
    subprocess.run(["node", "--experimental-strip-types", "intelligence/tests/b1/trace/parity.mjs"],
                   input=output.encode("utf-8"), check=True, timeout=30)
    return binaries[0]


def windows_sample(args):
    # PROCESS_MEMORY_COUNTERS starts with two DWORDs, then PeakWorkingSetSize and seven SIZE_Ts.
    import ctypes as c

    class Counters(c.Structure):
        _fields_ = [("size", c.c_uint32), ("faults", c.c_uint32), ("peak", c.c_size_t), ("rest", c.c_size_t * 7)]

    env = {**os.environ, "FABRIC_B1_SAMPLE_RSS": "1"}
    with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env) as child:
        try:
            lines = []
            for line in child.stdout:
                lines.append(line)
                if b"C2-JOURNEY " in line:
                    break
            require(lines and b"C2-JOURNEY " in lines[-1], "Missing Windows measurement marker")
            data = Counters()
            data.size = c.sizeof(data)
            ok = c.windll.psapi.GetProcessMemoryInfo(c.c_void_p(int(child._handle)), c.byref(data), data.size)
            require(ok, "Cannot read the test process peak working set")
            rest, _ = child.communicate(input=b"\x01", timeout=15)
            require(child.returncode == 0, "Windows measurement did not finish")
            return data.peak, b"".join(lines) + rest
        finally:
            if child.poll() is None:
                child.kill()


def sample(binary):
    args = [binary, "--exact", JOURNEY, "--nocapture", "--test-threads=1", "--color", "never"]
    if sys.platform == "win32":
        peak, out = windows_sample(args)
    else:
        with tempfile.TemporaryFile() as output, subprocess.Popen(args, stdout=output) as child:
            _, status, usage = os.wait4(child.pid, 0)
            child.returncode = os.waitstatus_to_exitcode(status)
            require(child.returncode == 0, "Journey measurement failed")
            peak = usage.ru_maxrss * (1 if sys.platform == "darwin" else 1024)
            output.seek(0)
            out = output.read()
    lines = re.findall(rb"C2-JOURNEY ([^\r\n]+)", out)
    require(peak > 0 and len(lines) == 1 and b"1 passed" in out, "Incomplete journey sample")
    result = {key: int(value) for key, value in re.findall(r"(\w+)=(\d+)", lines[0].decode("ascii"))}
    require(result["report_bytes"] == 5 and len(result) == 6, "Invalid measurement")
    return {**result, "peak_rss_bytes": peak}


def main():
    os.chdir(ROOT.parent)
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    require(head == os.getenv("GITHUB_SHA", head), "Unexpected checkout")
    print("B1 source", head, sys.platform, MANIFEST, PACKAGE, flush=True)
    for tool in ("rustc", "cargo", "node"):
        subprocess.run([tool, "--version"], check=True)
    subprocess.run(["cargo", "fmt", "--manifest-path", str(MANIFEST), "--all", "--", "--check"], check=True)
    cargo("clippy", "--all-targets", "--", "-D", "warnings")
    controls()
    binary = suite()
    rows = []
    for i in range(30):
        row = sample(binary)
        rows.append(row)
        print("B1 release", i + 1, json.dumps(row))
    medians = {k: statistics.median(r[k] for r in rows) for k in rows[0]}
    print("B1 medians", json.dumps(medians))
    print("B1 verified", head, sys.platform, f"{len(REQUIRED)} required cases, 4 controls, {len(rows)} release samples")


if __name__ == "__main__":
    main()
