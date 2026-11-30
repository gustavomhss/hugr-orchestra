import hashlib
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

root = Path(os.environ['VALIDATION_DIR']).resolve()
version = os.environ['VERSION']
target = os.environ['TARGET']
source = os.environ['SOURCE_SHA']
source_tree = os.environ['SOURCE_TREE']
product = os.environ['PROOF_PRODUCT']
expected = {'linux-x64-baseline': 'linux', 'darwin-arm64': 'darwin', 'darwin-x64-baseline': 'darwin', 'windows-x64-baseline': 'win32'}
if product not in ('cli', 'desktop') or version != '0.3.9' or source != 'c05b38aa62e03e92e93bc9c9389335fdb7f49b78' or target not in expected or sys.platform != expected[target]:
    raise RuntimeError('Unexpected version, source SHA, target, or runner OS')


def one(paths, description):
    paths = list(paths)
    if len(paths) != 1:
        raise RuntimeError(f'Expected one {description}, found {paths}')
    return paths[0].resolve()


def run(args, **kwargs):
    return subprocess.run([str(arg) for arg in args], check=True, **kwargs)


archive = one((root / 'cli-original').rglob('*.tar.gz'), 'CLI archive')
if archive.name != f'orchestra-{version}-{target}.tar.gz':
    raise RuntimeError(f'Unexpected CLI archive: {archive.name}')
cli_dir = root / 'standalone'
cli_dir.mkdir(parents=True, exist_ok=False)
with tarfile.open(archive, 'r:gz') as payload:
    # The release archive is an input, not authority to write outside the isolated directory.
    for entry in payload.getmembers():
        if not (cli_dir / entry.name).resolve().is_relative_to(cli_dir) or not (entry.isdir() or entry.isfile()):
            raise RuntimeError(f'Unsafe archive member: {entry.name}')
    payload.extractall(cli_dir, filter='data')
descriptor = json.loads((cli_dir / 'distribution.json').read_text())
if descriptor.get('version') != version or descriptor.get('target') != target:
    raise RuntimeError('CLI distribution descriptor version or target mismatch')
for item in descriptor['files']:
    path = (cli_dir / item['path']).resolve()
    if not path.is_relative_to(cli_dir) or not path.is_file():
        raise RuntimeError('Invalid CLI descriptor path')
    with path.open('rb') as payload_file:
        if hashlib.file_digest(payload_file, 'sha256').hexdigest() != item['sha256']:
            raise RuntimeError(f'CLI payload checksum mismatch: {item["path"]}')
    if sys.platform != 'win32':
        path.chmod(0o755 if item['executable'] else 0o644)
cli = one(cli_dir.rglob('orchestra.exe' if sys.platform == 'win32' else 'orchestra'), 'standalone CLI')
layout = {'archivePath': str(archive), 'standaloneCli': str(cli)}
if product == 'cli':
    (root / 'layout.json').write_text(json.dumps(layout, indent=2) + '\n')
    sys.exit(0)

install_dir = root / 'desktop-installed'
install_dir.mkdir(exist_ok=False)
if sys.platform == 'linux':
    installer = one((root / 'desktop-original').rglob('*.deb'), 'desktop deb')
    package = run(['dpkg-deb', '-f', installer, 'Package'], capture_output=True, text=True).stdout.strip()
    run(['sudo', 'apt-get', 'update', '-qq'], timeout=120)
    run(['sudo', 'apt-get', 'install', '-y', '--no-install-recommends', installer], timeout=240)
    installed_paths = run(['dpkg-query', '-L', package], capture_output=True, text=True).stdout.splitlines()
    resources = one((Path(name) for name in installed_paths if Path(name).name == 'app.asar'), 'desktop app.asar').parent
    executable = resources.parent / 'ai.hugr.orchestra'
elif sys.platform == 'darwin':
    installer = one((root / 'desktop-original').rglob('*.dmg'), 'desktop dmg')
    run(['codesign', '--verify', '--verbose=2', installer])
    details = run(['codesign', '-dv', '--verbose=2', installer], capture_output=True, text=True)
    if 'Authority=Developer ID Application:' not in details.stderr:
        raise RuntimeError('Expected a Developer ID signature on the DMG')
    run(['xcrun', 'stapler', 'validate', installer])
    mount = root / 'desktop-mount'
    mount.mkdir()
    run(['hdiutil', 'attach', '-readonly', '-nobrowse', '-mountpoint', mount, installer])
    try:
        app = one(mount.glob('*.app'), 'desktop app')
        run(['ditto', app, install_dir / app.name])
        installed_app = install_dir / app.name
    finally:
        run(['hdiutil', 'detach', mount])
    run(['codesign', '--verify', '--deep', '--strict', installed_app])
    status = run(['spctl', '--assess', '--type', 'execute', '--verbose=2', installed_app], capture_output=True, text=True)
    if 'Notarized Developer ID' not in status.stderr:
        raise RuntimeError('Expected a notarized Developer ID application')
    resources = installed_app / 'Contents' / 'Resources'
    executable = one((p for p in (installed_app / 'Contents' / 'MacOS').iterdir() if p.is_file()), 'desktop executable')
else:
    installer = one((root / 'desktop-original').rglob('*.exe'), 'desktop NSIS installer')
    # NSIS requires /D to be the final argument, without embedded quotes.
    run([installer, '/S', f'/D={install_dir}'], timeout=180)
    resources = one(install_dir.rglob('app.asar'), 'desktop app.asar').parent
    executable = resources.parent / 'HuGR Orchestra.exe'
if not (resources / 'app.asar').is_file() or not executable.is_file():
    raise RuntimeError('Installed desktop resources or executable missing')
layout.update({'desktopInstaller': str(installer), 'desktopExecutable': str(executable.resolve()), 'resourcesDir': str(resources.resolve())})
(root / 'layout.json').write_text(json.dumps(layout, indent=2) + '\n')

base = root / 'desktop-profile'
for name in ['home', 'tmp', 'config', 'data', 'cache', 'state']:
    (base / name).mkdir(parents=True, exist_ok=True)
env = {key: os.environ[key] for key in ['PATH', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS'] if key in os.environ}
env.update({'HOME': str(base / 'home'), 'USERPROFILE': str(base / 'home'), 'APPDATA': str(base / 'config'), 'LOCALAPPDATA': str(base / 'data'), 'TMPDIR': str(base / 'tmp'), 'TMP': str(base / 'tmp'), 'TEMP': str(base / 'tmp'), 'XDG_CONFIG_HOME': str(base / 'config'), 'XDG_DATA_HOME': str(base / 'data'), 'XDG_CACHE_HOME': str(base / 'cache'), 'XDG_STATE_HOME': str(base / 'state'), 'SHELL': '/usr/bin/false', 'ORCHESTRA_TEST_ONBOARDING': '1', 'ORCHESTRA_INHERIT_CREDENTIALS': '0', 'ORCHESTRA_CONFIG_DIR': str(base / 'config'), 'ORCHESTRA_CREDENTIAL_KEY_FILE': str(base / 'credential.key'), 'ORCHESTRA_DISABLE_AUTOUPDATE': '1', 'NO_COLOR': '1'})
with socket.socket() as probe:
    probe.bind(('127.0.0.1', 0))
    port = probe.getsockname()[1]
record = {'status': 'FAIL', 'sourceSha': source, 'sourceTree': source_tree, 'version': version, 'target': target, 'pid': None, 'cdp': f'127.0.0.1:{port}', 'profile': str(base), 'credentialInheritance': 'disabled', 'autoUpdate': 'disabled', 'renderer': 'not checked', 'health': 'not checked'}
proc = None
try:
    with (base / 'app.log').open('wb') as log:
        options = {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP} if sys.platform == 'win32' else {'start_new_session': True}
        proc = subprocess.Popen([str(executable), f'--remote-debugging-port={port}', '--remote-debugging-address=127.0.0.1'], cwd=base / 'home', env=env, stdout=log, stderr=subprocess.STDOUT, **options)
        record['pid'] = proc.pid
        deadline = time.monotonic() + 120
        pages = None
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise RuntimeError(f'Desktop exited before CDP was ready: {proc.returncode}')
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=2) as response:
                    pages = json.load(response)
                if any(p.get('type') == 'page' and p.get('url', '').startswith('oc://renderer/') for p in pages):
                    break
            except (OSError, ValueError):
                pass
            time.sleep(1)
        else:
            raise RuntimeError('Desktop renderer did not expose a CDP page within 120 seconds')
        # Node 22+ supplies WebSocket; credentials stay inside the renderer and never enter the receipt.
        script = r'''const [port, version] = process.argv.slice(1);
const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const page = pages.find(p => p.type === 'page' && p.url.startsWith('oc://renderer/'));
if (!page) throw Error('No renderer page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject });
const result = await new Promise((resolve, reject) => {
 ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id !== 1) return; m.error ? reject(Error(m.error.message)) : resolve(m.result); };
 ws.send(JSON.stringify({id:1, method:'Runtime.evaluate', params:{expression:`(async()=>{for(let i=0;i<100&&(!window.api||document.readyState!=='complete');i++)await new Promise(r=>setTimeout(r,200));const r=await window.api.awaitInitialization();const h=r.password?{authorization:'Basic '+btoa((r.username||'orchestra')+':'+r.password)}:{};const response=await fetch(new URL('/api/health',r.url),{headers:h});const health=await response.json();return {status:response.status,healthy:health.healthy,version:health.version,ready:document.readyState,url:location.href}})()`,returnByValue:true,awaitPromise:true,timeout:90000}}));
});
ws.close();
if (result.exceptionDetails) throw Error('Renderer initialization failed');
const value=result.result.value;
if (!value || value.status !== 200 || value.healthy !== true || value.version !== version || value.ready !== 'complete') throw Error('Renderer health or version mismatch: '+JSON.stringify(value));
console.log(JSON.stringify(value));'''
        result = subprocess.run(['node', '--input-type=module', '-e', script, str(port), version], capture_output=True, text=True, timeout=100, env=env)
        if result.returncode:
            raise RuntimeError('Installed renderer probe failed: ' + result.stderr[-2000:])
        checked = json.loads(result.stdout)
        record.update({'renderer': 'loaded', 'health': 'pass', 'healthVersion': checked['version'], 'rendererUrl': checked['url'], 'status': 'PASS'})
except Exception as error:
    record['error'] = str(error)
    raise
finally:
    if proc is not None:
        if sys.platform == 'win32':
            subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
        else:
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
        record['cleanup'] = 'terminated launched process tree'
    (root / 'desktop-launch.json').write_text(json.dumps(record, indent=2) + '\n')
