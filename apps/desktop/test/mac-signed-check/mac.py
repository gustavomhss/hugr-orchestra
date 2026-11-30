import base64
import hashlib
import http.server
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import uuid

if sys.platform != 'darwin' or os.environ.get('GITHUB_ACTIONS') != 'true':
    raise SystemExit('macOS GitHub runner required')
source = Path(__file__).parent.resolve()
root = Path(os.environ['RUNNER_TEMP']) / 'mac-upgrade'
evidence = root / 'evidence'
evidence.mkdir(parents=True)
project = root / 'workspace'
project.mkdir()
signed = os.environ.get('MAC_PROOF_MODE') == 'signed'
arch = 'arm64' if platform.machine() == 'arm64' else 'x64'
public_origin = 'https://github.com'
repository = '/gustavomhss/hugr-orchestra/releases/download/'
feed_path = f'{repository}desktop-latest/latest-mac.yml'
old_version = os.environ.get('BASE_VERSION', '0.3.7')
new_version = os.environ.get('TARGET_VERSION', '0.3.8')
marker = uuid.uuid4().hex
request_file = root / 'request.json'
record = {'mode': 'signed-upgrade' if signed else 'loopback-routing', 'platform': platform.machine(),
          'producerRun': os.environ.get('PRODUCER_RUN'), 'sourceSha': os.environ.get('EXPECTED_SOURCE'),
          'baseline': old_version, 'target': new_version, 'outcome': 'failed', 'requests': []}
proc = None
server = None


def run(*args, capture=False, timeout=100):
    return subprocess.run(args, check=True, capture_output=capture, timeout=timeout)


def await_value(check, seconds, reason):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        value = check()
        if value:
            return value
        time.sleep(0.5)
    raise RuntimeError(reason)


def mount_copy(dmg, destination):
    mount = root / 'mount'
    mount.mkdir(exist_ok=True)
    run('hdiutil', 'attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg)
    try:
        (app,) = mount.glob('*.app')
        run('ditto', app, destination)
    finally:
        run('hdiutil', 'detach', mount)


def signature(app, gatekeeper):
    run('codesign', '--verify', '--deep', '--strict', app)
    output = run('codesign', '-dvv', app, capture=True).stderr.decode()
    authority = re.search(r'^Authority=(Developer ID Application:.+)$', output, re.M)
    team = re.search(r'^TeamIdentifier=([A-Z0-9]{10})$', output, re.M)
    if not authority or not team:
        raise RuntimeError('Expected a Developer ID distribution signature')
    if gatekeeper:
        run('spctl', '--assess', '--type', 'execute', '--verbose', app)
        run('xcrun', 'stapler', 'validate', app)
    return {'authority': authority[1], 'team': team[1]}


def version(app):
    return plistlib.loads((app / 'Contents/Info.plist').read_bytes())['CFBundleShortVersionString']


def fingerprint(port, mode, expected_version):
    # The private signed fixture and candidate are built from identical source.
    catalog = json.loads((source / 'catalog.json').read_text())['release' if signed else old_version]
    request_file.write_text(json.dumps({
        'version': expected_version, 'names': list(catalog), 'marker': marker, 'project': str(project),
        'capture': str(evidence / f'home-{mode}.png'),
    }))
    probe = cdp(port, mode, 180)
    for item in probe.pop('skills'):
        if 'error' in item:
            raise RuntimeError(item['name'] + ' failed: ' + item['error'])
        skill = Path(item['location']).resolve()
        if skill.is_relative_to(Path(os.environ['GITHUB_WORKSPACE']).resolve()) or skill.is_relative_to(project):
            raise RuntimeError('Resolved an authored skill outside the bundled cache')
        if hashlib.sha256(skill.read_bytes().replace(b'\r\n', b'\n')).hexdigest() != catalog[item['name']]:
            raise RuntimeError('Packaged skill differed: ' + item['name'])
    return {**probe, 'skillsPassing': len(catalog)}


def cdp(port, mode, timeout):
    result = subprocess.run(['node', source / 'probe.mjs', str(port), mode, request_file],
                            text=True, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f'{mode}: {result.stderr[-2000:].strip()}')
    return json.loads(result.stdout)


def ready(port):
    try:
        with urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=2) as response:
            return any(item['type'] == 'page' and item['url'].startswith('oc://renderer/') for item in json.load(response))
    except (OSError, ValueError):
        return False


def pid_at(executable):
    prefixes = {str(executable), str(executable.resolve())}
    output = run('ps', '-axww', '-o', 'pid=', '-o', 'command=', capture=True).stdout.decode()
    for row in output.splitlines():
        columns = row.strip().split(maxsplit=1)
        if len(columns) == 2 and any(columns[1] == prefix or columns[1].startswith(prefix + ' --') for prefix in prefixes):
            return int(columns[0])


def launch(executable, extra=()):
    with socket.socket() as port_probe:
        port_probe.bind(('127.0.0.1', 0))
        port = port_probe.getsockname()[1]
    with (root / f'launch-{port}.log').open('wb') as log:
        process = subprocess.Popen([executable, f'--remote-debugging-port={port}', '--remote-debugging-address=127.0.0.1', *extra],
                                   cwd=project, stdout=log, stderr=subprocess.STDOUT)
    await_value(lambda: ready(port) or (process.poll() is not None), 140, 'No packaged render window')
    if process.poll() is not None:
        raise RuntimeError(f'Desktop exited before opening: {process.returncode}')
    return process, port


def digest(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


try:
    record['phase'] = 'verify producer inputs'
    if arch != os.environ.get('TARGET_ARCH'):
        raise RuntimeError('GitHub runner architecture differs from the artifact')
    baseline = Path(os.environ['BASE_DMG'])
    expected_baseline = os.environ.get('BASE_SHA256')
    if expected_baseline and digest(baseline) != expected_baseline:
        raise RuntimeError('Baseline bytes differ from the published artifact')
    manifest = Path(os.environ['MAC_MANIFEST']).read_bytes()
    if not re.search(rb'^version: ' + re.escape(new_version.encode()) + rb'\r?$', manifest, re.M):
        raise RuntimeError('Unexpected target version in feed')
    record['producerManifestSha256'] = hashlib.sha256(manifest).hexdigest()
    app = root / 'HuGR Orchestra.app'
    mount_copy(baseline, app)
    if version(app) != old_version:
        raise RuntimeError('Unexpected installed baseline version')
    if 'https://github.com' + repository + 'desktop-latest' not in (app / 'Contents/Resources/app-update.yml').read_text():
        raise RuntimeError('Baseline build did not embed the production feed address')

    if signed:
        archive = Path(os.environ['TARGET_ZIP'])
        target_path = repository + 'desktop-v' + new_version + '/' + archive.name
        match = re.search(rb'^\s*- url: ' + re.escape(archive.name.encode())
                          + rb'\r?\n\s*sha512: ([^\r\n]+)\r?\n\s*size: ([0-9]+)', manifest, re.M)
        if not match:
            raise RuntimeError('Target ZIP absent from original Mac feed')
        with archive.open('rb') as stream:
            checksum = base64.b64encode(hashlib.file_digest(stream, 'sha512').digest())
        if checksum != match[1] or archive.stat().st_size != int(match[2]):
            raise RuntimeError('Target ZIP differs from its producer manifest')
        # Give the retained ZIP the same immutable URL shape as the real release feed.
        manifest = (
            f'version: {new_version}\nfiles:\n'
            f'  - url: {public_origin}{target_path}\n'
            f'    sha512: {checksum.decode()}\n'
            f'    size: {archive.stat().st_size}\n'
        ).encode()
        record['targetZipSha512'] = checksum.decode()
        record['targetZipBytes'] = archive.stat().st_size
        record['baselineDmgSha256'] = digest(baseline)
        preview = root / 'candidate'
        run('ditto', '-x', '-k', archive, preview)
        (candidate,) = preview.glob('*.app')
        record['initialSignature'] = signature(app, True)
        record['targetSignature'] = signature(candidate, True)
        record['targetAsarSha256'] = digest(candidate / 'Contents/Resources/app.asar')
        if record['initialSignature'] != record['targetSignature'] or version(candidate) != new_version:
            raise RuntimeError('Signer or version differs in candidate')
    record['feedSha256'] = hashlib.sha256(manifest).hexdigest()

    cert, key = root / 'cert.pem', root / 'key.pem'
    run('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-nodes', '-days', '1',
        '-subj', '/CN=github.com', '-addext', 'subjectAltName=DNS:github.com', '-keyout', key, '-out', cert, capture=True)
    pem = run('openssl', 'x509', '-in', cert, '-pubkey', '-noout', capture=True).stdout
    spki = subprocess.run(['openssl', 'pkey', '-pubin', '-outform', 'DER'], input=pem, check=True, capture_output=True).stdout
    pin = base64.b64encode(hashlib.sha256(spki).digest()).decode()

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            resource = urllib.parse.urlsplit(self.path).path
            record['requests'].append(resource)
            if resource == feed_path:
                self.send_response(200)
                self.send_header('Content-Length', str(len(manifest)))
                self.end_headers()
                self.wfile.write(manifest)
                return
            if signed and resource == target_path and not self.headers.get('Range'):
                self.send_response(200)
                self.send_header('Content-Length', str(archive.stat().st_size))
                self.end_headers()
                with archive.open('rb') as input_file:
                    shutil.copyfileobj(input_file, self.wfile, 1024 * 1024)
                return
            self.send_error(404)

    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    executable = app / 'Contents/MacOS/HuGR Orchestra'
    proc, port = launch(executable, (
        '--no-proxy-server',
        f'--host-resolver-rules=MAP github.com 127.0.0.1:{server.server_port}',
        f'--ignore-certificate-errors-spki-list={pin}',
    ))
    record['phase'] = 'observe update through isolated fixture'
    record['before'] = fingerprint(port, 'before', old_version)
    check = cdp(port, 'check', 490)
    record['updateCheck'] = check
    if feed_path not in record['requests'] or check.get('version') != new_version:
        raise RuntimeError('App did not consume the isolated feed')
    if signed:
        if check.get('status') != 'ready' or target_path not in record['requests']:
            raise RuntimeError('App did not stage the original signed ZIP')
        record['phase'] = 'invoke native macOS updater'
        original_pid = proc.pid
        record['baselineAppPid'] = original_pid
        user_logs = Path.home() / 'Library/Application Support/ai.hugr.orchestra/logs'
        prior_logs = set(user_logs.glob('*/main.log'))
        record['updaterInvoked'] = cdp(port, 'install', 10)['invoked']
        try:
            record['exitCode'] = proc.wait(timeout=180)
        except subprocess.TimeoutExpired:
            if ready(port):
                record['updaterError'] = cdp(port, 'install-error', 10)
            raise
        def new_install():
            try:
                return version(app) == new_version
            except (OSError, ValueError):
                return False
        await_value(new_install, 180, 'Squirrel did not replace the signed app')
        result_pid = await_value(lambda: pid_at(executable), 120, 'Squirrel did not reopen the installed app')
        if original_pid == result_pid:
            raise RuntimeError('No new application process')
        record['autoRestartPid'] = result_pid
        record['installedSignature'] = signature(app, True)
        if record['installedSignature'] != record['targetSignature']:
            raise RuntimeError('Installed signature differs from candidate')
        record['installedAsarSha256'] = digest(app / 'Contents/Resources/app.asar')
        if record['installedAsarSha256'] != record['targetAsarSha256']:
            raise RuntimeError('Squirrel installed different app bytes from the produced candidate')
        if not ready(port):
            # The OS may discard debug flags. Observe the relaunched sidecar before the diagnostic launch.
            def ready_log():
                for log in sorted(set(user_logs.glob('*/main.log')) - prior_logs):
                    text = log.read_text(errors='replace')
                    line = re.search(r'^.*\]\s+server ready \{ url: [^}]+ \}$', text, re.M)
                    if line:
                        return line[0]
            record['automaticRestartReadyLog'] = await_value(
                ready_log, 120, 'Automatic restart did not bring up the Desktop sidecar')
            record['automaticRestartSidecarReady'] = True
            os.kill(result_pid, signal.SIGTERM)
            await_value(lambda: not pid_at(executable), 30, 'Updated app did not exit cleanly for proof')
            proc, port = launch(executable)
        record['after'] = fingerprint(port, 'after', new_version)
        record['afterInspectionAppPid'] = proc.pid if proc.poll() is None else result_pid
        record['automaticRestartSidecarReady'] = True
    elif check.get('status') != 'available':
        raise RuntimeError('Expected the unsigned baseline to announce only')
    record['outcome'] = 'passed'
    record['phase'] = 'complete'
except Exception as exc:
    record['error'] = str(exc)
    print(f'::error::{exc}', flush=True)
finally:
    if proc is not None and proc.poll() is None:
        proc.terminate()
    if server:
        server.shutdown()
        server.server_close()
    if record['outcome'] != 'passed':
        user_logs = Path.home() / 'Library/Application Support/ai.hugr.orchestra/logs'
        diagnostic = []
        for path in [*root.glob('launch-*.log'), *user_logs.glob('*/main.log')]:
            relevant = [line for line in path.read_text(errors='replace').splitlines()
                        if re.search(r'updat|Squirrel|failed|NSOSStatus|notari|server ready', line, re.I)]
            diagnostic.extend(re.sub(r'(https?://[^\s?]+)\?[^\s]+', r'\1', line)[:600]
                              for line in relevant[-40:])
        (evidence / 'diagnostic.log').write_text('\n'.join(diagnostic) + '\n')
    (evidence / 'proof.json').write_text(json.dumps(record, indent=2) + '\n')
    print(json.dumps({key: record[key] for key in ('mode', 'phase', 'outcome', 'requests')}), flush=True)
sys.exit(0 if record['outcome'] == 'passed' else 1)
