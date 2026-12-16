"""B1 through B5 gates. Called from native/omni by scripts/ci.mjs on all three runners."""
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
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "tests/b5/qualification"))
import b5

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
B2_REQUIRED = {
    "cost::bounded_delivery_under_load",
    "journey::same_local_evidence_for_both_and_no_implicit_detail",
    "journey::agent_citation_reopens_authorized_report_only",
    "journey::renewal_filters_progress_but_delivers_failure_once",
    "journey::safe_point_coalesces_and_revocation_drops_pending",
    "journey::deadlines_exit_loss_and_partial_reads_are_distinct",
    "journey::shared_collection_cost_and_pinned_recovery",
    "journey::host_control_separates_empty_returns_from_reads",
    "observe::cpu_and_silence_never_invent_progress",
    "observe::interaction_and_age_follow_current_attempt",
    "observe::job_failure_is_not_the_workflow_verdict",
    "readers::slow_reader_loses_only_evicted_bytes",
    "readers::pending_is_not_consumed_and_final_loss_is_counted_once",
    "readers::pinned_point_survives_window_eviction",
    "readers::independent_waiters_cannot_miss_registration",
    "source::queue_admission_binding_reconnect_and_expiry",
    "source::mission_continuity_is_decided_by_origin",
    "source::pipeline_preserves_stages_and_service_attempt",
    "source::actions_pin_and_isolate_attempts",
    "source::provider_budget_is_serial_and_respects_reset",
    "source::identical_ticket_cannot_authorize_another_attempt",
}
B3_REQUIRED = {
    "buffer::edges_never_overlap",
    "buffer::own_cursor_lag_is_not_source_loss_or_a_cut",
    "buffer::terminal_drop_once_and_unknown_gap_splits_markers",
    "buffer::external_lag_never_charges_recorder",
    "buffer::event_pressure_is_an_interruption",
    "capture::off_events_and_one_channel",
    "capture::revoke_pending_but_keep_events",
    "capture::joins_are_local_and_refusal_releases_capacity",
    "capture::shared_window_survives_detach",
    "cost::bounded_recording_under_load",
    "journey::original_attempt_after_retry",
    "journey::per_reader_revocation_expiry_and_cleanup_retry",
    "journey::partial_copy_preserves_the_hole",
    "recorder::store::faults::full_volume_and_failed_sync_never_confirm",
    "recorder::store::faults::rollback_preserves_confirmed_prefix",
    "recorder::store::faults::blocked_a_does_not_serialize_b_or_control",
    "store::cleanup_is_not_a_seal",
    "store::before_first_batch_and_after_root",
    "store::corruption_is_local_and_seek_rechecks_integrity",
    "store::missing_and_divergent_index_are_advisory",
}

B4_REQUIRED = {
    "cost::controlled_report_on_local_volume",
    "journey::same_key_observes_pending_before_and_after_link",
    "journey::no_start_without_durable_intent_mission_or_guarantees",
    "journey::historical_open_and_fresh_destination",
    "journey::root_success_and_delivery_failure_are_separate",
    "journey::missing_ack_never_means_repeat",
    "preserve::exact_attempt_survives_replacement",
    "preserve::stable_needs_no_copy_and_no_quota",
    "preserve::incomplete_or_unbound_never_becomes_a_copy",
    "preserve::offline_authority_and_expiry_are_independent",
    "preserve::revocation_mid_read_blocks_the_next_chunk",
    "publish::concurrent_edit_survives",
    "publish::two_requests_one_winner",
    "publish::modified_temporary_is_refused",
    "publish::batch_keeps_its_worker_until_release",
    "publish::immutable_copy_is_not_the_editable_inode",
    "publish::all_prepared_before_first_link",
    "publish::partial_delivery_never_erases_first_effect",
    "publish::qualified_directory_and_equivalent_names",
    "publish::cleanup_retry_keeps_disk_charge_and_user_bytes",
    "publish::open_recipient_does_not_change_delivery",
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


B2_CONTROLS = [
    ("src/live/source/mod.rs", " || ticket != self.connection", "",
     "source::pipeline_preserves_stages_and_service_attempt"),
    ("src/live/observe/mod.rs", "self.delta = delta;", "self.delta = delta.or(cpu);",
     "observe::cpu_and_silence_never_invent_progress"),
    ("src/live/readers/bytes.rs", "slot.pending = Some(Chunk {", "slot.position = next; slot.pending = Some(Chunk {",
     "readers::pending_is_not_consumed_and_final_loss_is_counted_once"),
    ("src/live/readers/mod.rs", "if r.selection.is_none() {", "if true {",
     "readers::pinned_point_survives_window_eviction"),
    ("src/live/source/actions/wire.rs", " || item.run_attempt != self.data.attempt", "",
     "source::actions_pin_and_isolate_attempts"),
]


B3_CONTROLS = [
    ("src/recorder/capture/mod.rs", "outputs: policy.outputs.iter().copied().map(Buffer::new).collect(),",
     "outputs: vec![Buffer::new(Output{channel:Channel::Stdout,edge:128,start:Some(0),dropped:Some(0)})],",
     "capture::off_events_and_one_channel"),
    ("src/recorder/buffer/mod.rs", "let remainder = &b.data[n..];", "let remainder = b.data;",
     "buffer::edges_never_overlap"),
    ("src/recorder/capture/mod.rs", "s.last = event.seq;",
     "s.last = event.seq; if matches!(event.detail,crate::read::trace::Detail::TreeStopped){s.end=End::Complete;}",
     "store::cleanup_is_not_a_seal"),
    ("src/recorder/history/mod.rs", "if key != &self.policy().key {", "if false {",
     "journey::original_attempt_after_retry"),
]


B4_CONTROLS = [
    ("src/artifacts/delivery/preserve/mod.rs", "p.binding == version", "p.binding.artifact.id == version.artifact.id",
     "preserve::exact_attempt_survives_replacement"),
    ("src/artifacts/delivery/publish/mod.rs", "fs::hard_link(temp, &item.destination)",
     "fs::copy(temp, &item.destination).map(|_| ())", "publish::concurrent_edit_survives"),
    ("src/artifacts/delivery/request/mod.rs", "if let Some(existing) = origin.claim(request)? {",
     "if let Some(existing) = origin.claim(request)?.filter(|_| false) {",
     "journey::same_key_observes_pending_before_and_after_link"),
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


def controls(block, mutations):
    # Keep the checkout immutable. Separate target from the final release pass.
    with tempfile.TemporaryDirectory(prefix=block+"-", dir=ROOT.parent) as folder:
        work = Path(folder)
        copy = work / ROOT.name
        copy.mkdir()
        for part in ("src", "examples", "tests"):
            shutil.copytree(ROOT / part, copy / part)
        for part in ("Cargo.toml", "Cargo.lock"):
            shutil.copyfile(ROOT / part, copy / part)
        shutil.copytree(ROOT.parent / "contracts/fixtures", work / "contracts/fixtures")
        for i, (name, old, new, case) in enumerate(mutations, 1):
            path = copy / name
            original = path.read_text(encoding="utf-8")
            require(original.count(old) == 1, f"WP0{i} mutation point changed")
            path.write_text(original.replace(old, new), encoding="utf-8")
            program = b5.PROGRAM[case] if block == "b5" else block
            code, output = cargo("test", "--target-dir", str(work / "target"), "--test", program,
                                 "--", "--exact", case, "--color", "never", cwd=work, negative=True)
            require(code == 101 and f"test {case} ... FAILED" in output and "1 failed" in output,
                    f"Expected a failed assertion for {case}, got exit {code}\n{output}")
            path.write_text(original, encoding="utf-8")
            label = f"WP0{i}" if i <= 4 else "Actions"
            if block == "b4":
                label = ("WP01", "WP03", "WP04")[i-1]
            print(f"{block.upper()} {label} detected and reverted {case}", flush=True)


def suite():
    _, output = cargo("test", "--release", "--all-targets", "--message-format=json",
                      "--", "--show-output", "--color", "never")
    binaries = {}
    for line in output.splitlines():
        if not line.startswith("{"):
            continue
        record = json.loads(line)
        if (record.get("reason") == "compiler-artifact" and record["target"]["name"] in ("b1", "b2", "b3", "b4")
                and "test" in record["target"]["kind"] and record["executable"]):
            name = record["target"]["name"]
            require(name not in binaries, f"Ambiguous {name} program")
            binaries[name] = record["executable"]
    passed = re.findall(r"^test ([\w:]+) \.\.\. ok\r?$", output, re.MULTILINE)
    require(len(binaries) == 4, "Missing test program")
    require(not re.search(r"\b[1-9]\d* (?:ignored|filtered out)", output), "Incomplete test selection")
    groups = (REQUIRED, B2_REQUIRED, B3_REQUIRED, B4_REQUIRED, b5.REQUIRED)
    for number, cases in enumerate(groups, 1):
        require(all(passed.count(case) == 1 for case in cases), f"Missing or duplicate B{number} case. Passed {passed}")
        for case in sorted(cases):
            print(f"B{number} pass", case)
    baseline = set(passed) - b5.REQUIRED
    require(baseline == set.union(*groups[:-1]), "Unexpected baseline case")
    for line in output.splitlines():
        if line.startswith(("B2-GET ", "B2-HOST ", "B3-SEEK ", "B3-DIAG ")):
            print(line)
    subprocess.run(["node", "--experimental-strip-types", "intelligence/tests/b1/trace/parity.mjs"],
                   input=output.encode("utf-8"), check=True, timeout=30)
    return binaries, baseline


def windows_sample(args, env, marker):
    # PROCESS_MEMORY_COUNTERS starts with two DWORDs, then PeakWorkingSetSize and seven SIZE_Ts.
    import ctypes as c

    class Counters(c.Structure):
        _fields_ = [("size", c.c_uint32), ("faults", c.c_uint32), ("peak", c.c_size_t), ("rest", c.c_size_t * 7)]

    with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env) as child:
        try:
            lines = []
            for line in child.stdout:
                lines.append(line)
                if marker in line:
                    break
            require(lines and marker in lines[-1], "Missing Windows measurement marker")
            data = Counters()
            data.size = c.sizeof(data)
            ok = c.windll.psapi.GetProcessMemoryInfo(c.c_void_p(int(child._handle)), c.byref(data), data.size)
            require(ok, "Cannot read the test process peak working set")
            times = (c.c_uint64 * 4)()
            ok = c.windll.kernel32.GetProcessTimes(c.c_void_p(int(child._handle)),
                                                  *(c.byref(times, 8*i) for i in range(4)))
            require(ok, "Cannot read process CPU")
            cpu_ns = (times[2] + times[3]) * 100
            rest, _ = child.communicate(input=b"\x01", timeout=15)
            require(child.returncode == 0, "Windows measurement did not finish")
            return data.peak, cpu_ns, b"".join(lines) + rest
        finally:
            if child.poll() is None:
                child.kill()


def sample(binary, mode=None, blocks=0, recorder=False, delivery=False, combined=False):
    case = "cost::bounded_delivery_under_load" if mode else JOURNEY
    marker = b"B2-LOAD " if mode else b"C2-JOURNEY "
    env = {**os.environ, "FABRIC_B1_SAMPLE_RSS": "1"}
    if combined:
        case = "pressure::combined_load"
        marker = b"B5-LOAD "
        env.update(FABRIC_B5_MODE=mode, FABRIC_B5_BLOCKS=str(blocks))
    elif delivery:
        case = "cost::controlled_report_on_local_volume"
        marker = b"B4-LOAD "
        env.update(FABRIC_B4_SAMPLE="1")
    elif recorder:
        case = "cost::bounded_recording_under_load"
        marker = b"B3-LOAD "
        env.update(FABRIC_B3_MODE=mode, FABRIC_B3_BLOCKS=str(blocks))
    elif mode:
        env.update(FABRIC_B2_MODE=mode, FABRIC_B2_BLOCKS=str(blocks))
    args = [binary, "--exact", case, "--nocapture", "--test-threads=1", "--color", "never"]
    if sys.platform == "win32":
        peak, cpu_ns, out = windows_sample(args, env, marker)
    else:
        with tempfile.TemporaryFile() as output, subprocess.Popen(args, stdout=output, env=env) as child:
            _, status, usage = os.wait4(child.pid, 0)
            child.returncode = os.waitstatus_to_exitcode(status)
            require(child.returncode == 0, "Journey measurement failed")
            peak = usage.ru_maxrss * (1 if sys.platform == "darwin" else 1024)
            cpu_ns = round((usage.ru_utime + usage.ru_stime) * 1e9)
            output.seek(0)
            out = output.read()
    lines = re.findall(marker + rb"([^\r\n]+)", out)
    require(peak > 0 and len(lines) == 1 and b"1 passed" in out, "Incomplete journey sample")
    result = {key: int(value) for key, value in re.findall(r"(\w+)=(\d+)", lines[0].decode("ascii"))}
    if delivery:
        n = result["version_bytes"]
        require(len(result) == 11 and n > 0 and result["residual"] == 0, "Bad delivery sample")
        require(n == result["read_per_copy"] == result["written_per_copy"] and result["disk"] == n*2,
                "Unexpected copy or disk accounting")
        return {**result, "peak_rss_bytes": peak, "process_cpu_ns": cpu_ns}
    if mode:
        require(result["blocks"] == blocks and result["residual"] == 0 and len(result) == (11 if combined else 9 if recorder else 10), "Bad load sample")
        return {**result, "peak_rss_bytes": peak, "process_cpu_ns": cpu_ns}
    require(result["report_bytes"] == 5 and len(result) == 6, "Invalid measurement")
    return {**result, "peak_rss_bytes": peak}


def delivery_volume():
    # Use the same runner directory for the probe, competing writers and load sample.
    root = Path(tempfile.gettempdir()).resolve()
    os.environ["FABRIC_B4_VOLUME"] = str(root)
    with tempfile.TemporaryDirectory(dir=root) as temp:
        original = Path(temp) / "private"
        dest = Path(temp) / "editable"
        original.write_bytes(b"original")
        original.chmod(0o600)
        os.link(original, dest)
        require(os.path.samefile(original, dest), "Missing hard link support")
        require(os.access(dest, os.R_OK | os.W_OK), "Delivery permissions missing")
        try:
            os.link(original, dest)
        except FileExistsError:
            pass
        else:
            raise RuntimeError("Volume did not refuse a second link")
        original.unlink()
        require(dest.read_bytes() == b"original", "Removal changed delivered bytes")
        dest.write_bytes(b"edited")
        require(dest.read_bytes() == b"edited", "Delivery is not editable")
        print("B4 volume", sys.platform, root.stat().st_dev, "hard_link exclusive editable", flush=True)


def main():
    # Cargo emits UTF-8 even when Python inherits a legacy Windows code page.
    sys.stdout.reconfigure(encoding="utf-8")
    os.chdir(ROOT.parent)
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    require(head == os.getenv("GITHUB_SHA", head), "Unexpected checkout")
    print("B1 source", head, sys.platform, MANIFEST, PACKAGE, flush=True)
    for tool in ("rustc", "cargo", "node"):
        subprocess.run([tool, "--version"], check=True)
    subprocess.run(["cargo", "fmt", "--manifest-path", str(MANIFEST), "--all", "--", "--check"], check=True)
    cargo("clippy", "--all-targets", "--", "-D", "warnings")
    print("B2 source", head, sys.platform, MANIFEST, PACKAGE, flush=True)
    controls("b1", CONTROLS)
    controls("b2", B2_CONTROLS)
    print("B3 source", head, sys.platform, MANIFEST, PACKAGE, flush=True)
    controls("b3", B3_CONTROLS)
    print("B4 source", head, sys.platform, MANIFEST, PACKAGE, flush=True)
    delivery_volume()
    controls("b4", B4_CONTROLS)
    print("B5 source", head, sys.platform, MANIFEST, PACKAGE, flush=True)
    controls("b5", b5.CONTROLS)
    binaries, baseline = suite()
    rows = []
    for i in range(30):
        row = sample(binaries["b1"])
        rows.append(row)
        print("B1 release", i + 1, json.dumps(row))
    medians = {k: statistics.median(r[k] for r in rows) for k in rows[0]}
    print("B1 medians", json.dumps(medians))
    print("B1 verified", head, sys.platform, f"{len(REQUIRED)} required cases, 4 controls, {len(rows)} release samples")

    for mode in ("off", "one", "two", "blocked"):
        for blocks in (256, 2560):
            print("B2 load", mode, json.dumps(sample(binaries["b2"], mode, blocks)))
    print("B2 verified", head, sys.platform, f"{len(B2_REQUIRED)} required cases, 5 controls, 8 release samples")

    for mode in ("off", "events", "text"):
        for blocks in (256, 2560):
            print("B3 load", mode, json.dumps(sample(binaries["b3"], mode, blocks, recorder=True)))
    print("B3 verified", head, sys.platform, f"{len(B3_REQUIRED)} required cases, 4 controls, 6 release samples")

    print("B4 load", json.dumps(sample(binaries["b4"], delivery=True)))
    print("B4 verified", head, sys.platform, f"{len(B4_REQUIRED)} required cases, 3 controls, 1 release sample")
    b5.qualify(head, binaries, baseline, sample)


if __name__ == "__main__":
    main()
