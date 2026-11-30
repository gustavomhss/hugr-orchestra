import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.request
import uuid

source = Path(__file__).resolve().parent
root = Path(os.environ['RUNNER_TEMP']) / 'orchestra-update'
receipts = root / 'receipts'
receipts.mkdir(parents=True, exist_ok=True)
catalog = json.loads((source / 'catalog.json').read_text())
repo = 'https://github.com/gustavomhss/hugr-orchestra'
feed = repo + '/releases/download/desktop-latest'
mac = sys.platform == 'darwin'
asset = 'orchestra-desktop-mac-arm64.dmg' if mac else 'orchestra-desktop-win-x64.exe'
installer_sha = {
    '0.3.7': '7da99e456a9f00912bf46c9dd93d7d3e1cb7a74a3319715cae190a29e2a8ee62' if mac else
             '07a3aac4333a962f242dc1143c20e780fc9b7c5ecf10a7bdc551aca2ecb5b055',
    '0.3.8': '2c52e1ef6932aeab5abe5e27704ea33337cb801bf3ea78a8dac295bebbaa3323' if mac else
             '29835c77a83836e2b0c8e3ae755df910eec5ff67b2cff32804bf773e58c73a22',
}
feed_sha = ('538c57403c0c59c68140c6e13ecd6c17c2f5327b756824b1aa7b99332e8aa051' if mac else
            '8fd11efd1eaaef17f7a1fb91c0722c9d18aa348141e4aa89bd6a5f7e8025b015')
app_dir = root / 'installed'
project = root / 'project'
project.mkdir()
app_dir.mkdir()
user_data = (Path.home() / 'Library' / 'Application Support' if mac else Path(os.environ['APPDATA'])) / 'ai.hugr.orchestra'
marker = uuid.uuid4().hex
request_file = root / 'renderer.json'
record = {'outcome': 'failed', 'run': os.environ['GITHUB_RUN_ID'], 'host': platform.platform(),
          'arch': platform.machine(), 'feed': feed, 'publisherInstallers': {}, 'profile': str(user_data),
          'trial': os.environ.get('UPDATE_TRIAL'), 'scenario': os.environ.get('UPDATE_SCENARIO'), 'phase': 'initialize', 'automaticUpdate': 'not exercised'}


def save():
    (receipts / 'upgrade.json').write_text(json.dumps(record, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({k: record[k] for k in ('phase', 'outcome', 'automaticUpdate')}), flush=True)


def download(url, dest, expected):
    subprocess.run(['curl', '--fail', '--silent', '--show-error', '--location', '--retry', '3',
                    '--max-time', '420', '--output', str(dest), url], check=True, timeout=460)
    with dest.open('rb') as handle:
        digest = hashlib.file_digest(handle, 'sha256').hexdigest()
    if digest != expected:
        raise RuntimeError(f'Published SHA256 mismatch for {dest.name}: {digest}')
    return digest


def install(version):
    url = f'{repo}/releases/download/desktop-v{version}/{asset}'
    installer = root / f'{version}-{asset}'
    record['publisherInstallers'][version] = {'url': url, 'sha256': download(url, installer, installer_sha[version])}
    if mac:
        mount = root / 'mounted'
        mount.mkdir(exist_ok=True)
        subprocess.run(['hdiutil', 'attach', '-readonly', '-nobrowse', '-mountpoint', str(mount), str(installer)],
                       check=True, stdout=subprocess.DEVNULL, timeout=120)
        try:
            (app,) = mount.glob('*.app')
            if (app_dir / app.name).exists():
                shutil.rmtree(app_dir / app.name)
            subprocess.run(['ditto', str(app), str(app_dir / app.name)], check=True, timeout=120)
        finally:
            subprocess.run(['hdiutil', 'detach', str(mount)], check=True, timeout=45)
    else:
        # NSIS requires /D last and without quotes in the raw Windows command line.
        subprocess.run(f'"{installer}" /S /D={app_dir}', check=True, timeout=180)


def layout():
    if mac:
        (app,) = app_dir.glob('*.app')
        contents = app / 'Contents'
        info = plistlib.loads((contents / 'Info.plist').read_bytes())
        return contents / 'MacOS' / info['CFBundleExecutable'], contents / 'Resources'
    return app_dir / 'HuGR Orchestra.exe', app_dir / 'resources'


def installed_version(resources):
    with (resources / 'app.asar').open('rb') as handle:
        _, header_size, _, string_size = struct.unpack('<IIII', handle.read(16))
        manifest = json.loads(handle.read(string_size))['files']['package.json']
        handle.seek(8 + header_size + int(manifest['offset']))
        return json.loads(handle.read(manifest['size']))['version']


def await_state(predicate, seconds, description):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        value = predicate()
        if value:
            return value
        time.sleep(1)
    raise RuntimeError(description)


def debug_port():
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        return probe.getsockname()[1]


def launched(exe, label):
    port = debug_port()
    logpath = root / (label + '.stdout.log')
    with logpath.open('wb') as log:
        proc = subprocess.Popen([str(exe), f'--remote-debugging-port={port}', '--remote-debugging-address=127.0.0.1'],
                                cwd=project, stdout=log, stderr=subprocess.STDOUT)
    def renderer():
        if proc.poll() is not None:
            raise RuntimeError(f'{label} exited before renderer opened: {proc.returncode}')
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=2) as response:
                return any(p['type'] == 'page' and p['url'].startswith('oc://renderer/') for p in json.load(response))
        except (OSError, ValueError):
            return False
    try:
        await_state(renderer, 120, f'{label} renderer did not open within 120s')
    except Exception:
        stop(proc)
        raise
    return proc, port


def cdp(port, mode, timeout):
    output = subprocess.run(['node', str(source / 'probe.mjs'), str(port), mode, str(request_file)],
                            text=True, capture_output=True, timeout=timeout)
    if output.returncode:
        raise RuntimeError(f'{mode} renderer probe: {output.stderr[-2000:].strip()}')
    return json.loads(output.stdout)


def fingerprint(port, mode, version):
    expected = catalog[version]
    request_file.write_text(json.dumps({'version': version, 'names': list(expected), 'marker': marker, 'project': str(project),
                                        'capture': str(receipts / f'home-{version}.png')}))
    result = cdp(port, mode, 180)
    for entry in result['skills']:
        if 'error' in entry:
            continue
        path = Path(entry.pop('location')).resolve()
        if path.is_relative_to(Path(os.environ['GITHUB_WORKSPACE']).resolve()) or path.is_relative_to(project):
            entry['error'] = 'Runtime resolved an authored project file'
            continue
        data = path.read_bytes().replace(b'\r\n', b'\n')
        entry['sha256'] = hashlib.sha256(data).hexdigest()
        if entry['sha256'] != expected[entry['name']]:
            entry['error'] = 'Runtime bytes differ from that version'
    result['skillsPassing'] = sum('error' not in entry for entry in result['skills'])
    result['skillsExpected'] = len(expected)
    result['lucySkillsPassing'] = sum(entry['name'].startswith('lucy-') and 'error' not in entry for entry in result['skills'])
    result['sharedSkillsPassing'] = sum(entry['name'].startswith('team-stack') and 'error' not in entry for entry in result['skills'])
    return result


def stop(proc, port=None):
    if proc is None or proc.poll() is not None:
        return
    if port:
        try:
            cdp(port, 'close', 8)
            proc.wait(timeout=20)
            return
        except (RuntimeError, subprocess.TimeoutExpired):
            pass
    if mac:
        proc.terminate()
    else:
        subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        proc.wait(timeout=15)
    except subprocess.TimeoutExpired:
        proc.kill()


def win_instances(exe):
    quoted = str(exe).replace("'", "''")
    cmd = (f"@(Get-Process -Name '{exe.stem}' -ErrorAction SilentlyContinue | "
           f"Where-Object {{ $_.Path -eq '{quoted}' }} | "
           "ForEach-Object { @{ pid = $_.Id; window = $_.MainWindowHandle.ToInt64() } }) "
           "| ConvertTo-Json -Compress")
    result = subprocess.run(['powershell', '-NoProfile', '-Command', cmd], capture_output=True, text=True, timeout=20, check=True)
    value = json.loads(result.stdout) if result.stdout.strip() else []
    return [value] if isinstance(value, dict) else value


def windows_pid(pid):
    result = subprocess.run(['tasklist', '/FI', f'PID eq {pid}', '/FO', 'CSV', '/NH'],
                            capture_output=True, text=True, timeout=15, check=True)
    return f',"{pid}",' in result.stdout


def close_win(pid):
    cmd = f'(Get-Process -Id {pid} -ErrorAction Stop).CloseMainWindow()'
    subprocess.run(['powershell', '-NoProfile', '-Command', cmd], check=True, stdout=subprocess.DEVNULL, timeout=20)


def main_logs():
    return list((user_data / 'logs').glob('*/main.log'))


def write_diagnostics():
    sig = re.compile(r'location services failed|SQLITE_BUSY|database (?:is |disk image)|'
                     r'permission denied|EPERM|EBUSY|EACCES|unhandled|cannot find|git error|'
                     r'error|defect|failed|cause=|cause:|server ready|app starting|waiting for exit|'
                     r'/api/skill/|boot failed|Location could not|SQLITE_|database errored', re.I)
    roots = [user_data / 'logs', Path.home() / '.local' / 'share' / 'orchestra' / 'log']
    paths = [path for directory in roots for path in directory.rglob('*.log')]
    paths += list(root.glob('*.stdout.log'))
    for name in ('XDG_DATA_HOME', 'LOCALAPPDATA', 'APPDATA'):
        if value := os.environ.get(name):
            paths += list((Path(value) / 'orchestra' / 'log').glob('*.log'))
    rows = []
    for path in sorted(set(paths)):
        lines = path.read_text(errors='replace').splitlines()
        matches = [i for i, line in enumerate(lines) if sig.search(line)]
        indices = sorted({j for i in matches for j in range(i, min(i + 7, len(lines)))})
        if not indices:
            continue
        rows.append(f'---- {path.parent.name}/{path.name} ----')
        for i in indices[-330:]:
            line = re.sub(r'https?://[^\s"\']+', lambda match: match[0].split('?')[0], lines[i])
            if not re.search(r'[Aa]uthorization|[Pp]assword|[Cc]redential|[Tt]oken|[Ss]ecret', line):
                rows.append(line[:3200])
    (receipts / 'runtime-diagnostics.log').write_text('\n'.join(rows) + '\n', encoding='utf-8')


def log_evidence():
    # Only retain the updater-specific lines. Do not publish runtime credentials or signed redirect queries.
    entries = []
    for item in sorted((user_data / 'logs').glob('*/*.log')):
        for line in item.read_text(errors='replace').splitlines():
            if re.search(r'updat|differential|blockmap|quitAndInstall|installer.*exit', line, re.I):
                line = re.sub(r'https?://[^\s"\']+', lambda match: match[0].split('?')[0], line)
                if not re.search(r'Authorization|[Pp]assword|[Cc]redential|[Tt]oken', line):
                    entries.append(line[:1600])
    (receipts / 'updater.log').write_text('\n'.join(entries[-240:]) + '\n')


proc = None
port = None
try:
    if os.environ.get('GITHUB_ACTIONS') != 'true' or sys.platform not in ('darwin', 'win32'):
        raise RuntimeError('GitHub-hosted macOS or Windows is required')
    if platform.machine().lower() not in (('arm64', 'aarch64') if mac else ('amd64', 'x86_64')):
        raise RuntimeError('Unexpected architecture')
    for setting in ('ORCHESTRA_TEST_ONBOARDING', 'ORCHESTRA_DISABLE_AUTOUPDATE', 'ORCHESTRA_SIDECAR'):
        if setting in os.environ:
            raise RuntimeError(f'Unexpected runtime override: {setting}')
    record['phase'] = 'read public feed'
    feed_file = receipts / ('latest-mac.yml' if mac else 'latest.yml')
    digest = download(f'{feed}/{feed_file.name}', feed_file, feed_sha)
    if not re.search(r'^version: 0\.3\.8$', feed_file.read_text(), re.M):
        raise RuntimeError('Public manifest no longer advertises 0.3.8')
    record['feedManifestSha256'] = digest

    record['phase'] = 'install and open 0.3.7'
    install('0.3.7')
    executable, resources = layout()
    record['installPath'] = str(executable)
    embedded_feed = (resources / 'app-update.yml').read_text(encoding='utf-8')
    if feed not in embedded_feed or 'provider: generic' not in embedded_feed:
        raise RuntimeError('Packaged updater does not use the public generic feed')
    record['packagedFeedVerified'] = True
    if installed_version(resources) != '0.3.7':
        raise RuntimeError('Packaged app.asar did not identify 0.3.7')
    if mac:
        signing = subprocess.run(['codesign', '-dvv', str(resources.parent.parent)], capture_output=True, text=True)
        record['oldAppCodeSignature'] = [line for line in signing.stderr.splitlines()
                                         if line.startswith(('Authority=', 'Signature=', 'TeamIdentifier=')) or 'not signed' in line]
    proc, port = launched(executable, '0.3.7')
    record['before'] = fingerprint(port, 'before', '0.3.7')
    record['oldSidecarExited'] = False
    save()

    record['phase'] = 'invoke packaged updater'
    try:
        check = cdp(port, 'check', 490)
        record['updateCheck'] = check
        save()
        if check.get('version') != '0.3.8':
            raise RuntimeError(f'Packaged updater did not identify 0.3.8: {check}')
        if check['status'] == 'available' and mac:
            if check.get('url') != f'{repo}/releases/tag/desktop-v0.3.8':
                raise RuntimeError('Unexpected release URL from macOS updater')
            record['automaticUpdate'] = 'announcement only'
            if installed_version(resources) != '0.3.7':
                raise RuntimeError('Unexpected version after notification-only check')
        elif check['status'] == 'ready' and not mac:
            record['phase'] = 'apply downloaded Windows update'
            initial_logs = set(main_logs())
            record['updaterInvoked'] = cdp(port, 'install', 10)['invoked']
            try:
                record['oldProcessExitCode'] = proc.wait(timeout=150)
            except subprocess.TimeoutExpired as exc:
                record['installError'] = cdp(port, 'install-error', 10)
                raise RuntimeError('The 0.3.7 process did not exit after updater install') from exc
            record['oldSidecarExited'] = not bool(windows_pid(record['before']['pid']))
            def replacement():
                try:
                    return installed_version(resources) == '0.3.8'
                except (OSError, KeyError, ValueError, struct.error):
                    return False
            await_state(replacement, 210, 'NSIS did not replace the existing app with 0.3.8')
            record['automaticUpdate'] = 'installed 0.3.8'
            windows = await_state(lambda: [item for item in win_instances(executable) if item['window']],
                                  100, 'Updated app did not open a window after automatic restart')
            record['automaticRestart'] = {'windowOpened': True, 'pid': windows[0]['pid']}
            # The updater's new process does not inherit the debugging CLI argument.
            # First observe its own window, then start the same installed binary again with a CDP port.
            if record['scenario'] == 'steady-restart':
                def restart_ready():
                    candidates = set(main_logs()) - initial_logs
                    return any('server ready' in log.read_text(errors='replace') for log in candidates)
                await_state(restart_ready, 90, 'Automatic restart had a window but no ready local server')
                record['automaticRestart']['sidecarReady'] = True
            close_win(windows[0]['pid'])
            await_state(lambda: not win_instances(executable), 45, 'Updated Desktop did not close for its sidecar probe')
            record['phase'] = 'verify automatically installed 0.3.8'
            proc, port = launched(executable, '0.3.8-updated')
            record['after'] = fingerprint(port, 'after', '0.3.8')
        else:
            raise RuntimeError(f'Packaged updater returned {check}')
    except Exception as error:
        record['updaterFailure'] = str(error)
        if record['automaticUpdate'] == 'not exercised':
            record['automaticUpdate'] = 'failed'
    save()

    if record['automaticUpdate'] == 'announcement only':
        record['phase'] = 'macOS release-page fallback on the same profile'
        stop(proc, port)
        install('0.3.8')
        if layout() != (executable, resources) or installed_version(resources) != '0.3.8':
            raise RuntimeError('Manual fallback did not replace the same installed app')
        proc, port = launched(executable, '0.3.8-manual')
        record['manualFallback'] = fingerprint(port, 'after', '0.3.8')
    if record.get('updaterFailure') or record['automaticUpdate'] != 'installed 0.3.8':
        raise RuntimeError(record.get('updaterFailure') or 'Public macOS updater announces 0.3.8 but cannot install it')
    if set(catalog['0.3.7']) - set(catalog['0.3.8']):
        raise RuntimeError('Previously available skills are missing from the target inventory')
    for key in ('before', 'after'):
        if record[key]['skillsPassing'] != record[key]['skillsExpected']:
            raise RuntimeError(f'Packaged skill registry verification failed: {key}')
    record['phase'] = 'complete'
    record['outcome'] = 'passed'
except Exception as error:
    record['error'] = str(error)
    print(f'::error::{error}', flush=True)
finally:
    stop(proc, port)
    log_evidence()
    write_diagnostics()
    save()
sys.exit(0 if record['outcome'] == 'passed' else 1)
