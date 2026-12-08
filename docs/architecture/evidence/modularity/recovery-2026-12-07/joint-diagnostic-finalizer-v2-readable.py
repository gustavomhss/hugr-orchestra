import time
BOOT = time.monotonic()
PLAN_SHA256 = "0a0f635a3a3431bcf537c5c9f8d98fc4882fad40af842538a0926c9aeeabf438"
D = BOOT + 55
AUTH = False
UTILS = False
HERE = None
OWNER = None
PROCESSES = None
FIRST = None
FILES = None
SOURCE = False
CLEAN = False
PREPARED = False
PLAN = None
OUTCOME = None
TERMINAL = False
PRIMARY_REJECTED = False
POPULATION = None
POPULATION_ATTEMPTED = False
SECONDARY = []
try:
    import signal
    def expired(_number, _frame):
        raise TimeoutError("FINALIZER_DEADLINE")
    def arm(deadline):
        if time.monotonic() >= deadline:
            raise TimeoutError("FINALIZER_DEADLINE")
        signal.signal(signal.SIGALRM, expired)
        signal.setitimer(signal.ITIMER_REAL, max(0.000001, deadline - time.monotonic()))
    arm(D - 15)
    import base64, hashlib, importlib.util, json, math, os, re, stat, sys
    from pathlib import Path
    PHASES = ("SHARED_ADMISSION_AND_MATERIALIZATION", "CANONICAL_READER_DIAGNOSTIC",
              "B9_EXISTING_ARTIFACT_DIAGNOSTIC", "DEBIAN_OUTER_HEADER_DIAGNOSTIC", "INDEPENDENT_FINALIZATION")
    OPS = ("BOOTSTRAP", "ADMISSION", "METADATA", "DOWNLOAD", "ZIP", "CLASSIFICATION",
           "RAW_AR", "NATIVE_HEADERS", "READER", "PROCESS_CLEANUP", "FINALIZATION")
    ERRORS = ("ADMISSION_REJECTED", "OWNERSHIP_REJECTED", "STATE_REJECTED", "TRACKED_REJECTED",
              "SOURCE_REJECTED", "NETWORK_REJECTED", "ASSET_REJECTED", "ZIP_REJECTED", "JSON_REJECTED",
              "NATIVE_REJECTED", "SCHEMA_REJECTED", "COMMAND_FAILED", "DEADLINE_EXCEEDED",
              "CLEANUP_FAILED", "UNSUPPORTED_STRUCTURE", "OTHER")
    LIMITS = {"diagnostic-summary.json": 32768, "canonical-reader-substeps.json": 65536,
              "b9-failure-classification.json": 8192, "debian-entry-observation.json": 16384, "cleanup.json": 16384}
    def require(value):
        if not value:
            raise RuntimeError("FINALIZER_REJECTED")
    def pairs(items):
        result = {}
        for key, value in items:
            require(key not in result)
            result[key] = value
        return result
    def parse(data):
        def floating(value):
            result = float(value)
            require(math.isfinite(result))
            return result
        return json.loads(data.decode("utf-8"), object_pairs_hook=pairs, parse_float=floating,
                          parse_constant=lambda _value: (_ for _ in ()).throw(RuntimeError("JSON_REJECTED")))
    def encode(value):
        return (json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(",", ":"), allow_nan=False) + "\n").encode()
    def sha(data):
        return hashlib.sha256(data).hexdigest()
    def blob(data):
        return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
    def ordinary(file, cap):
        item = file.lstat()
        require(stat.S_ISREG(item.st_mode) and not stat.S_ISLNK(item.st_mode)
                and stat.S_IMODE(item.st_mode) == 0o600 and item.st_nlink == 1 and item.st_size <= cap)
        return item
    def read(name, cap):
        file = HERE / name
        before = ordinary(file, cap)
        data = file.read_bytes()
        after = ordinary(file, cap)
        require(len(data) == before.st_size and (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
                (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns))
        return data
    def failure(value):
        require(type(value) is dict and set(value) == {"phase", "operation", "code"}
                and value["phase"] in PHASES and value["operation"] in OPS and value["code"] in ERRORS)
        return dict(value)
    READER_STEPS = ["RUN_API","RUN_ASSERTIONS","PRODUCT_COMMIT_API","QUALIFICATION_COMMIT_API","ANCESTRY_AND_TREE_ASSERTIONS","EXACT_DELTA_API","EXACT_DELTA_ASSERTIONS","REQUEST_SOURCE_API","REQUEST_BYTES_ASSERTIONS","WRAPPER_SOURCE_API","WRAPPER_BYTES_ASSERTIONS","CANONICAL_WORKFLOW_API","CANONICAL_RULES_API","JOB_ATTEMPT_API","CANONICAL_JOB_SELECTION","EXACT_JOB_ASSERTIONS","PRIVATE_CACHE_CREATE","JOB_LOG_COMMAND","CANONICAL_REPORT_LINES","NONEMPTY_REPORT_ASSERTION","CURRENT_CONFIG_REALPATH","CURRENT_CONFIG_READ","CURRENT_CONFIG_BLOB_ASSERTION","HISTORICAL_CONFIG_API","HISTORICAL_CONFIG_ASSERTION","CONFIG_PARSE","CANONICAL_PRELOAD_APPLICABILITY","EXPECTED_APPLICABILITY_ASSERTION","CANONICAL_VERDICT","CANONICAL_ACCEPTANCE_ASSERTION","PRIVATE_CACHE_CLEANUP","REPORT_FINALIZATION"]
    def phase_primary(phase):
        name = "phase-primary-" + str(PHASES.index(phase)) + ".json"
        try:
            value = parse(read(name, 16384))
        except FileNotFoundError:
            return None
        require(type(value) is dict and set(value) ==
                {"format", "identity", "planSha256", "phase", "firstFailure", "readerFailure"}
                and value["format"] == 1 and value["identity"] == IDENTITY
                and value["planSha256"] == PLAN_SHA256 and value["phase"] == phase)
        candidate = failure(value["firstFailure"])
        require(candidate["phase"] == phase)
        detail = value["readerFailure"]
        if detail is not None:
            require(phase == PHASES[1] and type(detail) is dict and set(detail) ==
                    {"request", "substep", "status", "errorKind", "exitCode", "signal"}
                    and detail["request"] in (None, "B5-B7", "B8") and detail["substep"] in READER_STEPS
                    and detail["status"] in ("ASSERTION_REJECTED", "COMMAND_FAILED", "DEADLINE_EXCEEDED", "CLEANUP_FAILED")
                    and detail["errorKind"] in ("ASSERTION", "JSON_PARSE", "TYPE_ERROR", "ETIMEDOUT", "ENOBUFS",
                                               "ENOENT", "EACCES", "EPIPE", "OTHER")
                    and (detail["exitCode"] is None or type(detail["exitCode"]) is int and 0 <= detail["exitCode"] <= 255)
                    and detail["signal"] in (None, "SIGTERM", "SIGKILL", "OTHER"))
            code = detail["status"] if detail["status"] in ("DEADLINE_EXCEEDED", "CLEANUP_FAILED") else "COMMAND_FAILED"
            require(candidate == {"phase": phase, "operation": "READER", "code": code})
        return candidate
    def primary(code):
        return {"phase": "INDEPENDENT_FINALIZATION", "operation": "FINALIZATION", "code": code}
    def process_row(pid):
        text = Path("/proc/" + str(pid) + "/stat").read_text(encoding="ascii")
        suffix = text[text.rfind(")") + 2:].split()
        return {"pid": pid, "pgid": int(suffix[2]), "session": int(suffix[3]), "start": int(suffix[19])}
    def alive(pgid):
        try:
            os.killpg(pgid, 0)
            return True
        except ProcessLookupError:
            return False
    def stop(entry, deadline):
        if not alive(entry["pgid"]):
            return
        try:
            observed = process_row(entry["pid"])
            require(observed["pgid"] == entry["pgid"] and observed["session"] == entry["pgid"]
                    and observed["start"] == entry["start"])
        except FileNotFoundError:
            require(not alive(entry["pgid"]))
            return
        os.killpg(entry["pgid"], signal.SIGTERM)
        until = min(deadline - 0.5, time.monotonic() + 0.5)
        while alive(entry["pgid"]) and time.monotonic() < until:
            time.sleep(0.02)
        if alive(entry["pgid"]):
            os.killpg(entry["pgid"], signal.SIGKILL)
        while alive(entry["pgid"]) and time.monotonic() < deadline:
            time.sleep(0.02)
        require(not alive(entry["pgid"]))
    def inventory(deadline):
        require(PLAN is not None)
        rows = []
        def add(file, directory, cap=None, cache=False):
            require(time.monotonic() < deadline)
            item = file.lstat()
            mode = stat.S_IMODE(item.st_mode)
            require(file.resolve(strict=True) == file and item.st_uid == os.geteuid() and not stat.S_ISLNK(item.st_mode))
            if directory:
                require(stat.S_ISDIR(item.st_mode) and mode in ((0o700, 0o755) if cache else (0o700,)))
            else:
                require(stat.S_ISREG(item.st_mode) and item.st_nlink == 1 and
                        (mode & ~0o666 == 0 and mode & 0o600 == 0o600 if cache else mode == 0o600)
                        and (cap is None or item.st_size <= cap))
            require(len(rows) < 32768)
            rows.append((file, directory, item.st_dev, item.st_ino, item.st_mode))
            return item
        def logs(file):
            add(file, True, cache=True)
            children = list(file.iterdir())
            require(len(children) <= 1)
            for child in children:
                require(re.fullmatch(r"run-log-[1-9][0-9]{0,19}-[0-9]{1,20}\.zip", child.name) is not None)
                add(child, False, cache=True)
        add(HERE, True)
        fixed = {"owner.json": 16384, "plan.json": 65536, "usage.json": 16384, "processes.json": 16384,
                 "ready.json": 16384, "tracked-before.json": 16384, "control-state.json": 1048576,
                 "phase-context.json": 16384, "phase-result.json": 262144, "phase-progress.json": 16384,
                 "reader-context.json": 16384, "reader-progress.json": 65536, "reader-result.json": 65536,
                 "reader-caches.json": 16384}
        for name in ("owner.json", "usage.json", "processes.json", "tracked-before.json", "control-state.json",
                     "phase-context.json", "phase-result.json", "phase-progress.json", "reader-context.json",
                     "reader-progress.json", "reader-result.json", "reader-caches.json"):
            fixed[name + ".next"] = fixed[name]
        fixed.update({name: pin["bytes"] for name, pin in PLAN["payloads"].items()})
        fixed.update({"phase-primary-" + str(index) + ".json": 16384 for index in range(4)})
        require({item.name for item in HERE.iterdir()} <= set(fixed) | {"parts", "private", "public"})
        for file in HERE.iterdir():
            if file.name in fixed:
                add(file, False, fixed[file.name])
        parts = HERE / "parts"
        add(parts, True)
        allowed = {entry["name"]: entry for entry in PLAN["parts"]}
        require(len(allowed) == len(PLAN["parts"]) and
                all(re.fullmatch(r"[0-9]{4}\.b64", name) and entry["bytes"] <= 16384 for name, entry in allowed.items()))
        names = {file.name for file in parts.iterdir()}
        require(names <= set(allowed))
        ready = (HERE / "ready.json").exists()
        if ready:
            value = parse(read("ready.json", 16384))
            require(set(value) == {"format", "identity", "planSha256", "qualificationTree"} and value["format"] == 1
                    and value["identity"] == IDENTITY and value["planSha256"] == PLAN_SHA256
                    and re.fullmatch(r"[0-9a-f]{40}", value["qualificationTree"]) and names == set(allowed))
        else:
            require(OUTCOME != "success")
        for name in names:
            file = parts / name
            add(file, False, allowed[name]["bytes"])
            if ready:
                data = file.read_bytes()
                require(len(data) == allowed[name]["bytes"] and sha(data) == allowed[name]["sha256"])
        private = HERE / "private"
        add(private, True)
        names = {file.name for file in private.iterdir()}
        require(names <= {"admission", "reader", "b9", "debian"})
        registry = {}
        if (HERE / "reader-caches.json").exists():
            value = parse(read("reader-caches.json", 16384))
            require(set(value) == {"format", "identity", "planSha256", "entries"} and value["format"] == 1
                    and value["identity"] == IDENTITY and value["planSha256"] == PLAN_SHA256
                    and type(value["entries"]) is list and len(value["entries"]) <= 2)
            for entry in value["entries"]:
                require(type(entry) is dict and set(entry) == {"name", "device", "inode"}
                        and type(entry["name"]) is str and re.fullmatch(r"cache-[A-Za-z0-9]{6}", entry["name"])
                        and entry["name"] not in registry and type(entry["device"]) is int and entry["device"] >= 0
                        and type(entry["inode"]) is int and entry["inode"] > 0)
                registry[entry["name"]] = entry
        for name in names:
            directory = private / name
            add(directory, True)
            children = {file.name for file in directory.iterdir()}
            if name == "reader":
                require(children <= set(registry))
                for child in children:
                    cache = directory / child
                    item = add(cache, True)
                    require(item.st_dev == registry[child]["device"] and item.st_ino == registry[child]["inode"])
                    require({file.name for file in cache.iterdir()} <= {"gh"})
                    if (cache / "gh").exists() or (cache / "gh").is_symlink():
                        require(stat.S_ISDIR((cache / "gh").lstat().st_mode))
                        logs(cache / "gh")
            else:
                leaves = {"admission": {}, "b9": {"input.zip": 14346918}, "debian": {"input.deb": 294917192}}[name]
                require(children <= set(leaves))
                for child in children:
                    add(directory / child, False, leaves[child])
        public = HERE / "public"
        add(public, True)
        require(not list(public.iterdir()))
        return [row for row in reversed(rows) if row[0] not in (HERE / "owner.json", HERE / "plan.json", HERE / "public")] + [
            row for name in ("public", "plan.json", "public", "owner.json") for row in rows if row[0] == HERE / name]
    def snapshot_population():
        global POPULATION_ATTEMPTED
        POPULATION_ATTEMPTED = True
        arm(D - 15)
        require(AUTH and PROCESSES is not None)
        for entry in PROCESSES:
            stop(entry, min(D - 15, time.monotonic() + 2))
        return inventory(D - 15)
    def remove_known(rows, deadline):
        for file, directory, device, inode, mode in rows:
            require(time.monotonic() < deadline)
            item = file.lstat()
            require(file.resolve(strict=True) == file and (item.st_dev, item.st_ino, item.st_mode) == (device, inode, mode))
            if file in (HERE, HERE / "public"):
                continue
            if file in (HERE / "plan.json", HERE / "owner.json"):
                require({entry.name for entry in HERE.iterdir()} == ({"public", "owner.json", "plan.json"}
                        if file.name == "plan.json" else {"public", "owner.json"}) and not list((HERE / "public").iterdir()))
            if directory:
                file.rmdir()
            else:
                require(item.st_nlink == 1)
                file.unlink()
    UTILS = True
    run, attempt, qualification = os.environ["GITHUB_RUN_ID"], os.environ["GITHUB_RUN_ATTEMPT"], os.environ["GITHUB_SHA"]
    require(re.fullmatch(r"[1-9][0-9]{0,19}", run) and attempt == "1" and re.fullmatch(r"[0-9a-f]{40}", qualification))
    IDENTITY = {"run": int(run), "attempt": int(attempt), "qualification": qualification}
    temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    HERE = temp / ("modular-joint-triage-" + run + "-" + attempt)
    item = HERE.lstat()
    require(HERE.resolve(strict=True) == HERE and stat.S_ISDIR(item.st_mode) and stat.S_IMODE(item.st_mode) == 0o700)
    OWNER = parse(read("owner.json", 16384))
    require(set(OWNER) == {"format", "identity", "planSha256", "origin", "globalDeadline", "workDeadline"}
            and OWNER["format"] == 1 and OWNER["identity"] == IDENTITY and OWNER["planSha256"] == PLAN_SHA256
            and type(OWNER["origin"]) in (int, float) and math.isfinite(OWNER["origin"])
            and 0 < OWNER["origin"] <= time.monotonic() and OWNER["globalDeadline"] == OWNER["origin"] + 1080
            and OWNER["workDeadline"] == OWNER["origin"] + 1020)
    D = min(D, OWNER["globalDeadline"])
    AUTH = True
    arm(D - 15)
    for phase in PHASES[:4]:
        try:
            candidate = phase_primary(phase)
            if FIRST is None and candidate is not None:
                FIRST = candidate
        except BaseException as error:
            PRIMARY_REJECTED = True
            SECONDARY.append("STATE_REJECTED")
            if isinstance(error, TimeoutError):
                raise
    journal = parse(read("processes.json", 16384))
    require(type(journal) is list and len(journal) <= 1)
    for entry in journal:
        require(type(entry) is dict and set(entry) == {"pid", "pgid", "start", "phase"}
                and type(entry["pid"]) is int and entry["pid"] > 1 and entry["pgid"] == entry["pid"]
                and type(entry["start"]) is int and entry["start"] > 0 and entry["phase"] in PHASES[:4])
    PROCESSES = journal
    OUTCOME = os.environ.get("JOINT_OBSERVE_OUTCOME")
    require(OUTCOME in ("success", "failure", "cancelled", "skipped"))
    require(not os.environ.get("GH_TOKEN") and not os.environ.get("GITHUB_TOKEN"))
    plan_data = read("plan.json", 65536)
    require(sha(plan_data) == PLAN_SHA256)
    plan = parse(plan_data)
    require(plan["format"] == 1 and plan["freeze"] == "b1a8861c2222492248b2af79b82911daac9939be"
            and set(plan["payloads"]) == {"controller.py", "reader.mjs", "runtime.json"})
    PLAN = plan
    for name, pin in plan["payloads"].items():
        data = read(name, 262144)
        require(len(data) == pin["bytes"] and sha(data) == pin["sha256"] and blob(data) == pin["blob"]
                and data.decode("utf-8").encode("utf-8") == data)
    POPULATION = snapshot_population()
    require(time.monotonic() < D - 15)
    specification = importlib.util.spec_from_file_location("frozen_joint_controller", HERE / "controller.py")
    controller = importlib.util.module_from_spec(specification)
    specification.loader.exec_module(controller)
    context = {"planSha256": PLAN_SHA256, "verificationDeadline": D - 15,
               "firstFailure": FIRST, "sourceVerified": False, "producerOutcome": OUTCOME, "terminalPass": False,
               "primaryRejected": PRIMARY_REJECTED}
    try:
        FILES = controller.prepare_finalization(context)
    finally:
        if context.get("firstFailure") is not None:
            FIRST = failure(context["firstFailure"])
        PRIMARY_REJECTED = context.get("primaryRejected") is True
        if PRIMARY_REJECTED and FIRST is None:
            FIRST = primary("STATE_REJECTED")
        SOURCE = context.get("sourceVerified") is True
        TERMINAL = context.get("terminalPass") is True
    require(time.monotonic() < D - 15)
    PREPARED = True
except BaseException as error:
    code = "DEADLINE_EXCEEDED" if isinstance(error, TimeoutError) else getattr(error, "code", "STATE_REJECTED")
    if not UTILS or code not in ERRORS:
        code = "STATE_REJECTED"
    if UTILS:
        FIRST = FIRST or primary(code)
        SECONDARY.append(code)
finally:
    if UTILS:
        if not POPULATION_ATTEMPTED:
            try:
                POPULATION = snapshot_population()
            except BaseException as error:
                code = "DEADLINE_EXCEEDED" if isinstance(error, TimeoutError) else "CLEANUP_FAILED"
                FIRST = FIRST or primary(code)
                SECONDARY.append(code)
        try:
            arm(D - 5)
            require(AUTH and PROCESSES is not None)
            for entry in PROCESSES:
                stop(entry, min(D - 5, time.monotonic() + 2))
            require(POPULATION is not None and inventory(D - 5) == POPULATION)
            remove_known(POPULATION, D - 5)
            public = HERE / "public"
            item = public.lstat()
            require(public.resolve(strict=True) == public and stat.S_ISDIR(item.st_mode)
                    and stat.S_IMODE(item.st_mode) == 0o700 and not list(public.iterdir()))
            require([item.name for item in HERE.iterdir()] == ["public"])
            require(time.monotonic() < D - 5)
            CLEAN = True
        except BaseException as error:
            code = "DEADLINE_EXCEEDED" if isinstance(error, TimeoutError) else "CLEANUP_FAILED"
            FIRST = FIRST or primary(code)
            SECONDARY.append(code)
        try:
            arm(D)
            require(AUTH)
            if FILES is None:
                FILES = {
                    "diagnostic-summary.json": {"format": 1, "status": "FAIL", "identity": IDENTITY,
                        "authorityFreeze": "b1a8861c2222492248b2af79b82911daac9939be",
                        "historicalProduct": "35797b320201efbb64230f08e948b61a736e0a21",
                        "phases": [], "firstFailure": FIRST, "sourceVerified": SOURCE, "cleanupVerified": False,
                        "deadlineVerified": False, "testsRerun": False, "assetsExecuted": False,
                        "productChanges": False, "originalFailuresChanged": False, "newQualificationDeclared": False},
                    "canonical-reader-substeps.json": {"format": 1, "phase": "CANONICAL_READER_DIAGNOSTIC",
                        "status": "ASSERTION_REJECTED", "observation": None, "stateUnavailable": True,
                        "testsRerun": False, "rawLogsRetained": False, "privateValuesAndDigestsRetained": False,
                        "originalFailureChanged": False, "productQualificationDeclared": False},
                    "b9-failure-classification.json": {"format": 1, "phase": "B9_EXISTING_ARTIFACT_DIAGNOSTIC",
                        "status": "FAIL", "observation": None, "stateUnavailable": True,
                        "originalFailureChanged": False, "newQualificationDeclared": False},
                    "debian-entry-observation.json": {"format": 1, "phase": "DEBIAN_OUTER_HEADER_DIAGNOSTIC",
                        "status": "FAIL", "observation": None, "stateUnavailable": True,
                        "originalFailureChanged": False, "newQualificationDeclared": False},
                }
            require(set(FILES) == set(LIMITS) - {"cleanup.json"})
            summary = FILES["diagnostic-summary.json"]
            summary["firstFailure"] = FIRST
            summary["sourceVerified"] = SOURCE
            summary["cleanupVerified"] = CLEAN
            summary["deadlineVerified"] = time.monotonic() < D
            if not CLEAN or not SOURCE or not PREPARED or not TERMINAL or OUTCOME != "success" or FIRST is not None:
                summary["status"] = "FAIL"
            FILES["cleanup.json"] = {"format": 1, "status": "AUTHENTICATED_CLEAN" if CLEAN else "FAILED",
                "ownerAuthenticated": AUTH, "processesVerified": CLEAN, "privateStateRemoved": CLEAN,
                "trackedSourceVerified": SOURCE, "preparationCompleted": PREPARED, "firstFailure": FIRST,
                "secondaryCodes": SECONDARY[:8], "deadlineVerified": time.monotonic() < D,
                "noUnownedRemoval": True, "newQualificationDeclared": False}
            public = HERE / "public"
            require(public.resolve(strict=True) == public and stat.S_ISDIR(public.lstat().st_mode)
                    and stat.S_IMODE(public.lstat().st_mode) == 0o700 and not list(public.iterdir()))
            encoded_files = {}
            for name in LIMITS:
                data = encode(FILES[name])
                require(len(data) <= LIMITS[name])
                encoded_files[name] = data
            require(sum(map(len, encoded_files.values())) <= 139264)
            entries = [{"path": name, "bytes": len(data), "sha256": sha(data), "blob": blob(data),
                        "chunks": (len(data) + 6143) // 6144} for name, data in encoded_files.items()]
            manifest = {"type": "manifest", "format": 1, "identity": IDENTITY,
                        "authorityFreeze": "b1a8861c2222492248b2af79b82911daac9939be", "files": entries,
                        "rawDataPublished": False, "newQualificationDeclared": False}
            frames = [manifest]
            for entry in entries:
                data = encoded_files[entry["path"]]
                for index, offset in enumerate(range(0, len(data), 6144)):
                    frames.append({"type": "chunk", "path": entry["path"], "index": index, "offset": offset,
                                   "data": base64.b64encode(data[offset:offset + 6144]).decode("ascii")})
            frames.append({"type": "complete", "format": 1, "identity": IDENTITY, "files": entries,
                           "status": summary["status"], "cleanupVerified": CLEAN,
                           "sourceVerified": SOURCE, "newQualificationDeclared": False})
            lines = [b"MODULAR_JOINT_TRIAGE_V1 " + encode(frame) for frame in frames]
            require(sum(map(len, lines)) <= 393216 and time.monotonic() < D)
            for name, data in encoded_files.items():
                with (public / name).open("xb") as stream:
                    os.chmod(public / name, 0o600)
                    stream.write(data)
            for line in lines:
                require(time.monotonic() < D)
                sys.stdout.buffer.write(line)
                sys.stdout.buffer.flush()
            require(time.monotonic() < D)
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
                output.write("public_ready=true\n")
                output.write("public=" + str(public) + "\n")
            require(time.monotonic() < D)
            signal.setitimer(signal.ITIMER_REAL, 0)
            sys.exit(0 if summary["status"] == "PASS" else 1)
        except SystemExit:
            raise
        except BaseException:
            try:
                arm(D)
                code = "FINALIZATION_FAILED" if AUTH else "OWNERSHIP_UNAUTHENTICATED"
                print("MODULAR_JOINT_TRIAGE_V1 " + json.dumps({"type": "incomplete", "code": code,
                      "newQualificationDeclared": False}, separators=(",", ":")), flush=True)
            except BaseException:
                pass
            sys.exit(1)
    else:
        try:
            arm(D)
            print('MODULAR_JOINT_TRIAGE_V1 {"type":"incomplete","code":"BOOTSTRAP_FAILED","newQualificationDeclared":false}', flush=True)
        except BaseException:
            pass
        raise SystemExit(1)
