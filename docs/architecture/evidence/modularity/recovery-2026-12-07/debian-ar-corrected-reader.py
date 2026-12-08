#!/usr/bin/env python3
# Data-only readers. No product module, installer, archive member or package script is executed.
import base64, ctypes, hashlib, json, os, pathlib, posixpath, re, stat, struct, sys

MAX_MEMBERS = 65536
MAX_EXPANDED = 8 * 1024**3
MAX_FILE = 4 * 1024**3
MAX_TEXT = 1024**2
MAX_HEADER = 16 * 1024**2
CHUNK = 1024**2
CLEANUP_FAILURES = []

class InspectionError(Exception):
    pass

def need(value, code):
    if not value:
        raise InspectionError(code)

def object_pairs(pairs):
    out = {}
    for key, value in pairs:
        need(key not in out, "DUPLICATE_JSON_KEY")
        out[key] = value
    return out

def parse_json(data):
    need(len(data) <= MAX_HEADER, "JSON_SIZE")
    return json.loads(data.decode("utf-8", errors="strict"), object_pairs_hook=object_pairs,
                      parse_constant=lambda _: (_ for _ in ()).throw(InspectionError("NONFINITE_JSON")))

def sha(data):
    return hashlib.sha256(data).hexdigest()

def ordinary(file, root, limit=MAX_FILE):
    file = pathlib.Path(file)
    root = pathlib.Path(root).resolve(strict=True)
    need(file.is_absolute(), "ABSOLUTE_INPUT_REQUIRED")
    need(file.resolve(strict=True).is_relative_to(root), "INPUT_OUTSIDE_PRIVATE_ROOT")
    current = file
    while current != root:
        need(not current.is_symlink(), "INPUT_SYMLINK")
        current = current.parent
    info = file.stat()
    need(stat.S_ISREG(info.st_mode) and info.st_size <= limit, "INPUT_TYPE_OR_SIZE")
    return file

def safe_name(value, directory=False):
    need(isinstance(value, str) and len(value.encode("utf-8")) <= 1024, "MEMBER_NAME_SIZE")
    need(not any(ord(c) < 32 or ord(c) == 127 for c in value), "MEMBER_CONTROL_CHARACTER")
    need("\\" not in value and " -> " not in value and not value.startswith("/"), "MEMBER_ABSOLUTE_OR_AMBIGUOUS")
    while value.startswith("./"):
        value = value[2:]
    if directory:
        value = value.rstrip("/")
    if value in ("", "."):
        need(directory, "EMPTY_MEMBER")
        return ""
    parts = value.split("/")
    need(all(p not in ("", ".", "..") for p in parts), "MEMBER_TRAVERSAL")
    return "/".join(parts)

def link_target(entry):
    target = entry["link"]
    need(isinstance(target, str) and target and len(target.encode()) <= 1024, "LINK_NAME")
    need("\\" not in target and not any(ord(c) < 32 or ord(c) == 127 for c in target), "LINK_CONTROL")
    # Absolute package links are inspected in the closed archive namespace only.
    # No symbolic link or hard link is ever materialized in the runner filesystem.
    joined = target.lstrip("/") if target.startswith("/") else posixpath.join(
        "" if entry["kind"] == "hardlink" else posixpath.dirname(entry["path"]), target)
    normalized = posixpath.normpath(joined)
    need(normalized not in ("", ".", "..") and not normalized.startswith("../"), "LINK_ESCAPE")
    return safe_name(normalized)

def validate_inventory(entries):
    need(0 < len(entries) <= MAX_MEMBERS, "MEMBER_COUNT")
    by = {}
    expanded = 0
    for entry in entries:
        path = entry["path"]
        need(path not in by, "DUPLICATE_MEMBER")
        need(entry["kind"] in ("file", "directory", "symlink", "hardlink"), "SPECIAL_MEMBER")
        need(isinstance(entry["size"], int) and 0 <= entry["size"] <= MAX_FILE, "MEMBER_SIZE")
        need(isinstance(entry["mode"], int) and 0 <= entry["mode"] <= 0o7777, "MEMBER_MODE")
        if entry["kind"] == "file":
            expanded += entry["size"]
        by[path] = entry
    need(expanded <= MAX_EXPANDED, "EXPANSION_LIMIT")
    for entry in entries:
        parts = entry["path"].split("/")[:-1]
        for count in range(1, len(parts) + 1):
            ancestor = by.get("/".join(parts[:count]))
            need(ancestor is None or ancestor["kind"] == "directory", "NON_DIRECTORY_ANCESTOR")
        if entry["kind"] in ("symlink", "hardlink"):
            current = entry
            seen = set()
            for _ in range(32):
                need(current["path"] not in seen, "LINK_CYCLE")
                seen.add(current["path"])
                target = link_target(current)
                need(target in by, "LINK_TARGET_NOT_IN_PACKAGE")
                current = by[target]
                if current["kind"] not in ("symlink", "hardlink"):
                    break
            else:
                raise InspectionError("LINK_DEPTH")
            need(current["kind"] in ("file", "directory"), "LINK_TARGET_TYPE")
            if entry["kind"] == "hardlink":
                need(current["kind"] == "file", "HARDLINK_TARGET_TYPE")
            entry["resolvedTarget"] = current["path"]
            entry["linkMaterialized"] = False
    return by, expanded

def elf(prefix):
    if not prefix.startswith(b"\x7fELF"):
        return None
    need(len(prefix) >= 64, "SHORT_ELF")
    need(prefix[4] in (1, 2) and prefix[5] in (1, 2), "ELF_ENCODING")
    endian = "<" if prefix[5] == 1 else ">"
    return {"class": prefix[4], "data": prefix[5], "type": struct.unpack_from(endian + "H", prefix, 16)[0],
            "machine": struct.unpack_from(endian + "H", prefix, 18)[0], "headerHex": prefix[:64].hex()}

def asar_header(prefix, total):
    need(len(prefix) >= 16, "ASAR_HEADER_SHORT")
    first, header_size, payload_size, json_size = struct.unpack_from("<IIII", prefix, 0)
    need(first == 4 and 8 <= header_size <= MAX_HEADER and payload_size == header_size - 4, "ASAR_PICKLE_SIZE")
    need(json_size <= header_size - 8 and 8 + header_size <= total, "ASAR_HEADER_BOUND")
    need(len(prefix) >= 8 + header_size, "ASAR_HEADER_INCOMPLETE")
    raw = prefix[16:16 + json_size]
    tree = parse_json(raw)
    need(isinstance(tree, dict) and isinstance(tree.get("files"), dict), "ASAR_TREE")
    records = {}
    pending = [("", tree["files"], 0)]
    packed = []
    while pending:
        parent, items, depth = pending.pop()
        need(depth <= 128, "ASAR_DEPTH")
        for name, item in items.items():
            need(isinstance(name, str) and "/" not in name and name not in ("", ".", ".."), "ASAR_COMPONENT")
            path = safe_name(parent + "/" + name if parent else name)
            need(isinstance(item, dict) and path not in records, "ASAR_ITEM")
            records[path] = item
            need(len(records) <= MAX_MEMBERS, "ASAR_FILE_COUNT")
            if "files" in item:
                need(isinstance(item["files"], dict) and not any(k in item for k in ("size", "offset", "link")), "ASAR_DIRECTORY")
                pending.append((path, item["files"], depth + 1))
            elif "link" in item:
                need(not any(k in item for k in ("size", "offset")), "ASAR_LINK_SHAPE")
                safe_name(item["link"])
            else:
                size = item.get("size")
                need(isinstance(size, int) and not isinstance(size, bool) and 0 <= size <= total, "ASAR_FILE_SIZE")
                if item.get("unpacked", False):
                    need(item["unpacked"] is True, "ASAR_UNPACKED")
                else:
                    offset = item.get("offset")
                    need(isinstance(offset, str) and re.fullmatch(r"0|[1-9][0-9]*", offset) is not None, "ASAR_OFFSET")
                    start = 8 + header_size + int(offset)
                    need(start + size <= total, "ASAR_FILE_BOUND")
                    packed.append((start, start + size, path))
    previous = 8 + header_size
    for start, end, path in sorted(packed):
        need(start >= previous, "ASAR_OVERLAP")
        previous = max(previous, end)
    package = records.get("package.json")
    need(isinstance(package, dict) and "offset" in package and not package.get("unpacked") and "link" not in package, "ASAR_PACKAGE")
    need(package["size"] <= MAX_TEXT, "ASAR_PACKAGE_SIZE")
    return {"headerBytes": 8 + header_size, "headerSha256": sha(prefix[:8 + header_size]),
            "jsonSha256": sha(raw), "entryCount": len(records), "records": records,
            "packageStart": 8 + header_size + int(package["offset"]), "packageSize": package["size"]}

class Measurement:
    def __init__(self, entry, role):
        self.entry = entry
        self.role = role
        self.hash = hashlib.sha256()
        self.count = 0
        self.prefix = bytearray()
        path = entry["path"]
        self.capture = role == "debian-control" or (role == "cli" and path in ("package.json", "distribution.json", "checksums.sha256"))
        self.capture = self.capture or path.endswith(".desktop") or path.endswith("/resources/cli/manifest.json") or path == "resources/cli/manifest.json"
        self.capture = self.capture or (role == "debian-outer" and path == "debian-binary")
        self.launcher = role == "appimage-file" and path == "AppRun"
        if self.capture:
            need(entry["size"] <= MAX_TEXT, "SELECTED_TEXT_SIZE")
        if self.launcher:
            need(entry["size"] <= 8 * 1024**2, "LAUNCHER_RETENTION_LIMIT")
        self.raw = bytearray() if self.capture or self.launcher else None
        self.asar = None
        self.package = bytearray()
        self.is_asar = path.endswith("/resources/app.asar") or path == "resources/app.asar"
        self.header_buffer = bytearray() if self.is_asar else None

    def feed(self, chunk):
        begin = self.count
        self.count += len(chunk)
        need(self.count <= self.entry["size"], "MEMBER_EXCESS_DATA")
        self.hash.update(chunk)
        if len(self.prefix) < 64:
            self.prefix.extend(chunk[:64 - len(self.prefix)])
        if self.raw is not None:
            self.raw.extend(chunk)
        if self.is_asar and self.asar is None:
            need(len(self.header_buffer) < MAX_HEADER + 8, "ASAR_HEADER_LIMIT")
            self.header_buffer.extend(chunk[:MAX_HEADER + 8 - len(self.header_buffer)])
            if len(self.header_buffer) >= 8:
                size = struct.unpack_from("<I", self.header_buffer, 4)[0]
                need(8 <= size <= MAX_HEADER, "ASAR_HEADER_DECLARED_SIZE")
                if len(self.header_buffer) >= 8 + size:
                    self.asar = asar_header(bytes(self.header_buffer), self.entry["size"])
                    self.capture_package(0, bytes(self.header_buffer))
                    self.header_buffer = None
                    # The copied prefix may stop before this chunk ends.
                    used = min(self.count, MAX_HEADER + 8)
                    if self.count > used:
                        self.capture_package(used, chunk[used - begin:])
                    return
        elif self.asar is not None:
            self.capture_package(begin, chunk)

    def capture_package(self, begin, chunk):
        start = self.asar["packageStart"]
        stop = start + self.asar["packageSize"]
        left, right = max(begin, start), min(begin + len(chunk), stop)
        if right > left:
            self.package.extend(chunk[left - begin:right - begin])

    def finish(self):
        need(self.count == self.entry["size"], "MEMBER_SHORT_DATA")
        out = {"sha256": self.hash.hexdigest(), "measuredBytes": self.count}
        native = elf(bytes(self.prefix))
        if native:
            out["elf"] = native
        if self.raw is not None:
            raw = bytes(self.raw)
            out["selectedOriginalBase64"] = base64.b64encode(raw).decode("ascii")
            if self.capture:
                out["selectedOriginalUtf8"] = raw.decode("utf-8", errors="strict")
            out["selectedOriginalBytes"] = len(raw)
        if self.is_asar:
            need(self.asar is not None and len(self.package) == self.asar["packageSize"], "ASAR_PACKAGE_READ")
            metadata = parse_json(bytes(self.package))
            need(isinstance(metadata, dict), "ASAR_PACKAGE_SHAPE")
            main = metadata.get("main")
            need(isinstance(main, str), "ASAR_MAIN")
            main_path = safe_name(main)
            main_entry = self.asar["records"].get(main_path)
            need(isinstance(main_entry, dict) and isinstance(main_entry.get("size"), int) and main_entry["size"] > 0
                 and "offset" in main_entry and "link" not in main_entry and not main_entry.get("unpacked"), "ASAR_MAIN_ENTRY")
            out["asar"] = {k: self.asar[k] for k in ("headerBytes", "headerSha256", "jsonSha256", "entryCount")}
            out["asar"].update({"package": metadata, "packageSha256": sha(bytes(self.package)),
                                "packageBytes": len(self.package), "packageOriginalBase64": base64.b64encode(self.package).decode("ascii"),
                                "main": main_path, "mainBytes": main_entry["size"], "mainExecuted": False})
        return out

def library():
    name = pathlib.Path("/usr/lib/x86_64-linux-gnu/libarchive.so.13")
    actual = name.resolve(strict=True)
    need(str(actual).startswith("/usr/lib/x86_64-linux-gnu/") and actual.is_file(), "LIBARCHIVE_LOCATION")
    lib = ctypes.CDLL(str(actual))
    specs = {
        "archive_version_number": (ctypes.c_int, []), "archive_version_string": (ctypes.c_char_p, []),
        "archive_read_new": (ctypes.c_void_p, []),
        "archive_read_open_filename": (ctypes.c_int, [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t]),
        "archive_read_next_header": (ctypes.c_int, [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]),
        "archive_read_data": (ctypes.c_ssize_t, [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]),
        "archive_read_data_skip": (ctypes.c_int, [ctypes.c_void_p]), "archive_read_free": (ctypes.c_int, [ctypes.c_void_p]),
        "archive_format_name": (ctypes.c_char_p, [ctypes.c_void_p]),
        "archive_format": (ctypes.c_int, [ctypes.c_void_p]),
        "archive_entry_pathname_utf8": (ctypes.c_char_p, [ctypes.c_void_p]),
        "archive_entry_hardlink_utf8": (ctypes.c_char_p, [ctypes.c_void_p]),
        "archive_entry_symlink_utf8": (ctypes.c_char_p, [ctypes.c_void_p]),
        "archive_entry_filetype": (ctypes.c_uint, [ctypes.c_void_p]), "archive_entry_mode": (ctypes.c_uint, [ctypes.c_void_p]),
        "archive_entry_size": (ctypes.c_int64, [ctypes.c_void_p]),
    }
    for name, (result, args) in specs.items():
        getattr(lib, name).restype = result
        getattr(lib, name).argtypes = args
    need(lib.archive_version_number() == 3007002, "LIBARCHIVE_REVIEWED_VERSION")
    return lib, {"version": lib.archive_version_string().decode("ascii"), "versionNumber": lib.archive_version_number(),
                 "librarySha256": sha(actual.read_bytes()), "libraryBasename": actual.name}

def debian_ar_headers(file):
    handle = open(file, "rb", buffering=0,
                  opener=lambda name, flags: os.open(name, flags | os.O_NOFOLLOW))
    try:
        before = os.fstat(handle.fileno())
        identity = (before.st_dev, before.st_ino, before.st_mode, before.st_nlink,
                    before.st_size, before.st_mtime_ns, before.st_ctime_ns)
        need(stat.S_ISREG(before.st_mode) and 8 <= before.st_size <= MAX_FILE, "DEBIAN_AR_INPUT")
        need(handle.read(8) == b"!<arch>\n", "DEBIAN_AR_MAGIC")
        offset = 8
        headers = []
        names = (rb"debian-binary/?", rb"control\.tar\.(?:gz|xz|zst|bz2)/?",
                 rb"data\.tar\.(?:gz|xz|zst|bz2)/?")
        for ordinal in range(3):
            need(offset + 60 <= before.st_size, "DEBIAN_AR_HEADER_BOUND")
            handle.seek(offset)
            header = handle.read(60)
            need(len(header) == 60 and header[58:] == b"\x60\n", "DEBIAN_AR_HEADER")
            raw_name = header[:16].rstrip(b" ")
            need(re.fullmatch(names[ordinal], raw_name) is not None, "DEBIAN_AR_MEMBER_NAME")
            if raw_name.endswith(b"/"):
                raw_name = raw_name[:-1]
            name = raw_name.decode("ascii")
            numbers = []
            for start, stop, base in ((16, 28, 10), (28, 34, 10), (34, 40, 10),
                                      (40, 48, 8), (48, 58, 10)):
                field = header[start:stop]
                grammar = rb"[0-7]+ *" if base == 8 else rb"[0-9]+ *"
                need(re.fullmatch(grammar, field) is not None, "DEBIAN_AR_NUMERIC_FIELD")
                numbers.append(int(field.rstrip(b" "), base))
            mode, size = numbers[3], numbers[4]
            need(stat.S_IFMT(mode) in (0, stat.S_IFREG)
                 and mode == (stat.S_IFMT(mode) | stat.S_IMODE(mode)), "DEBIAN_AR_MODE")
            need(0 <= size <= MAX_FILE and offset + 60 + size <= before.st_size, "DEBIAN_AR_MEMBER_BOUND")
            end = offset + 60 + size
            if size % 2:
                need(end < before.st_size, "DEBIAN_AR_PADDING_BOUND")
                handle.seek(end)
                need(handle.read(1) == b"\n", "DEBIAN_AR_PADDING")
            offset = end + size % 2
            headers.append({"name": name, "mode": mode, "size": size})
        need(offset == before.st_size, "DEBIAN_AR_EOF")
        after = os.fstat(handle.fileno())
        need((after.st_dev, after.st_ino, after.st_mode, after.st_nlink,
              after.st_size, after.st_mtime_ns, after.st_ctime_ns) == identity, "DEBIAN_AR_INPUT_CHANGED")
        return tuple(headers)
    finally:
        active = sys.exc_info()[1]
        try:
            handle.close()
        except BaseException:
            if active is not None:
                CLEANUP_FAILURES.append("DEBIAN_AR_INPUT_CLOSE")
            else:
                raise InspectionError("DEBIAN_AR_INPUT_CLOSE")

class Archive:
    def __init__(self, file, debian_headers=None):
        self.debian_headers = debian_headers
        self.lib, self.tool = library()
        self.handle = self.lib.archive_read_new()
        need(bool(self.handle), "ARCHIVE_ALLOCATION")
        try:
            for suffix in ("filter_none", "filter_gzip", "filter_bzip2", "filter_xz", "filter_zstd", "filter_rpm",
                           "format_tar", "format_ar", "format_cpio"):
                func = getattr(self.lib, "archive_read_support_" + suffix)
                func.restype, func.argtypes = ctypes.c_int, [ctypes.c_void_p]
                # Native support must exist. WARN (including external decoder fallback) is rejected.
                need(func(self.handle) == 0, "ARCHIVE_NATIVE_SUPPORT")
            need(self.lib.archive_read_open_filename(self.handle, os.fsencode(file), CHUNK) == 0, "ARCHIVE_OPEN")
        except BaseException:
            self.close()
            raise
        self.buffer = ctypes.create_string_buffer(CHUNK)

    def close(self):
        if self.handle:
            handle, self.handle = self.handle, None
            active = sys.exc_info()[1]
            if self.lib.archive_read_free(handle) != 0:
                if active is not None:
                    CLEANUP_FAILURES.append("ARCHIVE_CLOSE")
                else:
                    raise InspectionError("ARCHIVE_CLOSE")

    def headers(self):
        ordinal = 0
        while True:
            pointer = ctypes.c_void_p()
            status = self.lib.archive_read_next_header(self.handle, ctypes.byref(pointer))
            if status == 1:
                if self.debian_headers is not None:
                    need(ordinal == len(self.debian_headers) == 3, "DEBIAN_AR_NATIVE_COUNT")
                return
            need(status == 0 and bool(pointer.value), "ARCHIVE_HEADER")
            raw = self.lib.archive_entry_pathname_utf8(pointer)
            need(raw is not None, "ARCHIVE_PATH_ENCODING")
            raw_path = raw.decode("utf-8", errors="strict")
            mode = self.lib.archive_entry_mode(pointer)
            filetype = self.lib.archive_entry_filetype(pointer)
            kind = {stat.S_IFREG: "file", stat.S_IFDIR: "directory", stat.S_IFLNK: "symlink"}.get(filetype)
            hard = self.lib.archive_entry_hardlink_utf8(pointer)
            symbolic = self.lib.archive_entry_symlink_utf8(pointer)
            size = self.lib.archive_entry_size(pointer)
            if self.debian_headers is not None:
                need(ordinal < len(self.debian_headers) == 3, "DEBIAN_AR_NATIVE_COUNT")
                expected = self.debian_headers[ordinal]
                need(self.lib.archive_format(self.handle) == 0x70001, "DEBIAN_AR_NATIVE_FORMAT")
                need(raw_path == expected["name"] and mode == expected["mode"]
                     and size == expected["size"], "DEBIAN_AR_NATIVE_CONCORDANCE")
                need(hard is None and symbolic is None, "DEBIAN_AR_NATIVE_LINK")
                need(filetype == stat.S_IFMT(mode), "DEBIAN_AR_NATIVE_TYPE")
                if filetype == 0:
                    need(mode == stat.S_IMODE(mode), "DEBIAN_AR_PERMISSION_ONLY")
                    kind = "file"
                else:
                    need(filetype == stat.S_IFREG, "DEBIAN_AR_NATIVE_TYPE")
                ordinal += 1
            if hard is not None:
                kind = "hardlink"
            need(kind is not None, "SPECIAL_ARCHIVE_ENTRY")
            path = safe_name(raw_path, kind == "directory")
            entry = {"path": path, "rawPath": raw_path, "kind": kind, "mode": stat.S_IMODE(mode), "size": size}
            if kind in ("symlink", "hardlink"):
                target = hard if kind == "hardlink" else symbolic
                need(target is not None, "MISSING_LINK_TARGET")
                entry["link"] = target.decode("utf-8", errors="strict")
            yield entry

    def chunks(self):
        while True:
            count = self.lib.archive_read_data(self.handle, self.buffer, CHUNK)
            need(count >= 0, "ARCHIVE_DATA")
            if count == 0:
                return
            yield self.buffer.raw[:count]

def inspect_archive(spec):
    file = ordinary(spec["file"], spec["privateRoot"])
    role = spec["role"]
    need(role in ("cli", "debian-outer", "debian-control", "desktop"), "ARCHIVE_ROLE")
    debian_headers = debian_ar_headers(file) if role == "debian-outer" else None
    reader = Archive(file, debian_headers=debian_headers)
    entries = []
    try:
        for entry in reader.headers():
            entries.append(entry)
            need(len(entries) <= MAX_MEMBERS, "MEMBER_COUNT")
            need(reader.lib.archive_read_data_skip(reader.handle) == 0, "ARCHIVE_SKIP")
        format_name = reader.lib.archive_format_name(reader.handle)
        format_name = format_name.decode("utf-8") if format_name else ""
    finally:
        reader.close()
    by, expanded = validate_inventory(entries)
    extraction = {}
    if role == "debian-outer":
        need(len(entries) == 3 and all(e["kind"] == "file" for e in entries), "DEBIAN_AR_MEMBERS")
        names = set(by)
        need("debian-binary" in names, "DEBIAN_BINARY_MEMBER")
        for prefix in ("control", "data"):
            matches = [name for name in names if re.fullmatch(prefix + r"\.tar\.(?:gz|xz|zst|bz2)", name)]
            need(len(matches) == 1, "DEBIAN_TAR_MEMBER")
            extraction[matches[0]] = pathlib.Path(spec["extractRoot"]) / matches[0]
        target = pathlib.Path(spec["extractRoot"])
        need(not target.exists() and target.parent.resolve(strict=True) == pathlib.Path(spec["privateRoot"]).resolve(strict=True), "DEBIAN_EXTRACTION_ROOT")
        target.mkdir(mode=0o700)
    reader = Archive(file, debian_headers=debian_headers)
    measurements = {}
    seen = []
    try:
        for entry in reader.headers():
            original = by.get(entry["path"])
            need(original is not None and all(original.get(key) == value for key, value in entry.items()), "ARCHIVE_CHANGED_BETWEEN_PASSES")
            seen.append(entry["path"])
            if entry["kind"] != "file":
                need(reader.lib.archive_read_data_skip(reader.handle) == 0, "ARCHIVE_SKIP")
                continue
            measurement = Measurement(entry, role)
            output = None
            try:
                if entry["path"] in extraction:
                    output = open(extraction[entry["path"]], "xb")
                for chunk in reader.chunks():
                    measurement.feed(chunk)
                    if output:
                        output.write(chunk)
                measured = measurement.finish()
                if output:
                    output.flush()
                    os.fchmod(output.fileno(), entry["mode"])
                    measured["privateExtractedBasename"] = extraction[entry["path"]].name
                measurements[entry["path"]] = measured
            finally:
                if output:
                    active = sys.exc_info()[1]
                    try:
                        output.close()
                    except BaseException:
                        if active is not None:
                            CLEANUP_FAILURES.append("ARCHIVE_OUTPUT_CLOSE")
                        else:
                            raise
    finally:
        reader.close()
    need(seen == [e["path"] for e in entries], "ARCHIVE_MEMBERS_CHANGED")
    for entry in entries:
        if entry["kind"] == "hardlink":
            target = entry["resolvedTarget"]
            need(target in measurements, "HARDLINK_DATA")
            measurements[entry["path"]] = {"sha256": measurements[target]["sha256"],
                "measuredBytes": measurements[target]["measuredBytes"], "hardlinkDataSource": target}
    return {"schemaVersion": 1, "operation": "archive", "role": role, "format": format_name,
            "tool": reader.tool, "memberCount": len(entries), "expandedBytes": expanded,
            "members": [{**e, **measurements.get(e["path"], {})} for e in entries],
            "linksMaterialized": 0, "archiveMembersExecuted": 0}

def image_header(spec):
    file = ordinary(spec["file"], spec["privateRoot"])
    total = file.stat().st_size
    with open(file, "rb") as handle:
        header = handle.read(64)
        identity = elf(header)
        need(identity and identity["class"] == 2 and identity["data"] == 1 and identity["machine"] == 62, "APPIMAGE_ELF")
        need(header[8:11] == b"AI\x02", "APPIMAGE_TYPE2")
        shoff = struct.unpack_from("<Q", header, 40)[0]
        shsize, shnum = struct.unpack_from("<HH", header, 58)
        need(shsize == 64 and 0 < shnum <= 4096 and shoff >= 64 and shoff + shsize * shnum <= total, "ELF_SECTION_TABLE")
        handle.seek(shoff)
        sections = handle.read(shsize * shnum)
        need(len(sections) == shsize * shnum, "ELF_SECTION_TABLE_READ")
        last = sections[-64:]
        last_type = struct.unpack_from("<I", last, 4)[0]
        last_offset, last_size = struct.unpack_from("<QQ", last, 24)
        need(last_type != 8, "ELF_FINAL_NOBITS")
        offset = max(shoff + shsize * shnum, last_offset + last_size)
        need(64 <= offset and offset + 96 <= total, "APPIMAGE_FILESYSTEM_OFFSET")
        for i in range(shnum):
            section = sections[i * 64:(i + 1) * 64]
            kind = struct.unpack_from("<I", section, 4)[0]
            start, size = struct.unpack_from("<QQ", section, 24)
            if kind != 8:
                need(start + size <= offset, "ELF_SECTION_PAST_FILESYSTEM")
        handle.seek(offset)
        superblock = handle.read(96)
        need(superblock[:4] == b"hsqs", "SQUASHFS_MAGIC")
        inodes, block_size = struct.unpack_from("<I", superblock, 4)[0], struct.unpack_from("<I", superblock, 12)[0]
        major, minor = struct.unpack_from("<HH", superblock, 28)
        bytes_used = struct.unpack_from("<Q", superblock, 40)[0]
        need(major == 4 and minor == 0 and 0 < inodes <= MAX_MEMBERS and 4096 <= block_size <= 1024**2, "SQUASHFS_HEADER")
        need(96 <= bytes_used <= total - offset, "SQUASHFS_BYTES")
        for table in struct.unpack_from("<QQQQQQ", superblock, 48):
            need(table == 2**64 - 1 or table < bytes_used, "SQUASHFS_TABLE_BOUND")
    return {"schemaVersion": 1, "operation": "image-header", "elf": identity, "filesystemOffset": offset,
            "elfSectionTableSha256": sha(sections), "superblockSha256": sha(superblock),
            "squashfs": {"major": major, "minor": minor, "inodes": inodes, "blockSize": block_size, "bytesUsed": bytes_used},
            "assetExecutedToDetermineOffset": False}

def mode_number(value):
    need(re.fullmatch(r"[dl-][rwxstST-]{9}", value) is not None, "SQUASH_MODE")
    mode = 0
    for i, char in enumerate(value[1:]):
        if char in ("r", "w", "x", "s", "t"):
            mode |= 1 << (8 - i)
    if value[3] in ("s", "S"): mode |= 0o4000
    if value[6] in ("s", "S"): mode |= 0o2000
    if value[9] in ("t", "T"): mode |= 0o1000
    return mode

def squash_inventory(spec):
    file = ordinary(spec["listing"], spec["privateRoot"], 16 * 1024**2)
    text = file.read_text(encoding="utf-8", errors="strict")
    entries = []
    for line in text.splitlines():
        if line == "":
            continue
        match = re.fullmatch(r"([dl-][rwxstST-]{9}) ([0-9]+)/([0-9]+)\s+([0-9]+) ([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}) (squashfs-root(?:/.*)?)", line)
        need(match is not None, "SQUASH_LISTING_GRAMMAR")
        mode, uid, gid, size, timestamp, name = match.groups()
        link = None
        if mode[0] == "l":
            need(name.count(" -> ") == 1, "SQUASH_LINK_FORMAT")
            name, link = name.split(" -> ")
        kind = {"d": "directory", "l": "symlink", "-": "file"}[mode[0]]
        path = safe_name(name[len("squashfs-root"):].lstrip("/"), kind == "directory")
        entry = {"path": path, "rawPath": name, "kind": kind, "size": int(size), "mode": mode_number(mode),
                 "uid": int(uid), "gid": int(gid), "timestamp": timestamp}
        if link is not None: entry["link"] = link
        entries.append(entry)
    by, expanded = validate_inventory(entries)
    return {"schemaVersion": 1, "operation": "squash-inventory", "memberCount": len(entries), "expandedBytes": expanded,
            "members": entries, "linksMaterialized": 0, "archiveMembersExecuted": 0}

def inspect_file(spec):
    file = ordinary(spec["file"], spec["privateRoot"])
    entry = spec["entry"]
    need(entry["kind"] == "file" and entry["size"] == file.stat().st_size, "EXTRACTED_FILE_IDENTITY")
    need(stat.S_IMODE(file.stat().st_mode) == entry["mode"], "EXTRACTED_FILE_MODE")
    measurement = Measurement(entry, spec["role"])
    with open(file, "rb") as handle:
        while chunk := handle.read(CHUNK):
            measurement.feed(chunk)
    return {"schemaVersion": 1, "operation": "file", "member": {**entry, **measurement.finish()}}

def self_check():
    rejected = []
    for name in ("../escape", "/absolute", "a/../b", "a\\b", "x\nname"):
        try:
            safe_name(name)
        except InspectionError:
            rejected.append(name.replace("\n", "[newline]"))
        else:
            raise InspectionError("PATH_NEGATIVE_ACCEPTED")
    bad = [{"path": "a", "kind": "symlink", "size": 1, "mode": 0o777, "link": "b"},
           {"path": "b", "kind": "symlink", "size": 1, "mode": 0o777, "link": "a"}]
    try: validate_inventory(bad)
    except InspectionError as error: need(str(error) == "LINK_CYCLE", "CYCLE_NEGATIVE_REASON")
    else: raise InspectionError("CYCLE_NEGATIVE_ACCEPTED")
    try: parse_json(b'{"x":1,"x":2}')
    except InspectionError: pass
    else: raise InspectionError("DUPLICATE_JSON_NEGATIVE_ACCEPTED")
    return {"schemaVersion": 1, "operation": "self-check", "pathRejections": rejected,
            "linkCycleRejected": True, "duplicateJsonRejected": True, "productOrAssetExecuted": False}

try:
    need(len(sys.argv) == 2, "READER_ARGUMENTS")
    spec_path = pathlib.Path(sys.argv[1])
    need(spec_path.is_absolute() and spec_path.is_file() and not spec_path.is_symlink() and spec_path.stat().st_size <= MAX_TEXT, "READER_SPEC")
    spec = parse_json(spec_path.read_bytes())
    operation = spec.get("operation")
    if operation == "toolchain":
        lib, tool = library()
        need(sys.version_info[:2] == (3, 12), "PYTHON_REVIEWED_VERSION")
        result = {"schemaVersion": 1, "operation": operation, "pythonVersion": sys.version.split()[0], "libarchive": tool}
    elif operation == "archive": result = inspect_archive(spec)
    elif operation == "image-header": result = image_header(spec)
    elif operation == "squash-inventory": result = squash_inventory(spec)
    elif operation == "file": result = inspect_file(spec)
    elif operation == "self-check": result = self_check()
    else: raise InspectionError("READER_OPERATION")
    print(json.dumps(result, ensure_ascii=True, separators=(",", ":"), allow_nan=False))
except BaseException as error:
    code = str(error) if isinstance(error, InspectionError) else "READER_" + type(error).__name__.upper()
    if not re.fullmatch(r"[A-Z0-9_]+", code): code = "READER_FAILURE"
    print(json.dumps({"schemaVersion": 1, "status": "FAILED", "error": code, "cleanupFailures": CLEANUP_FAILURES}), file=sys.stderr)
    sys.exit(1)
