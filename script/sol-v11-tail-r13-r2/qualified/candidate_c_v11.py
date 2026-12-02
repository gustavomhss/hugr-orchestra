"""Private SOL C operator preparation. Importing this module performs no host work."""
from pathlib import Path

PUBLIC_CONFIG = {'hostRoot': '/home/runner/work/_temp/sol-native-recovery', 'runtimeRevision': '541ca9da4779a96a11eb6e0df36ec3c9aaf14127', 'worktree': '/home/runner/work/hugr-orchestra/hugr-orchestra', 'receiptDirectory': '/home/runner/work/_temp/sol-native-recovery/hosted-review-receipts', 'publicKeyPath': '/home/runner/work/_temp/sol-native-recovery/operator/hosted-review-public-key', 'publicKeySHA256': '79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a'}

# Shared with code-review admission. This source reads only the public key and
# protected signed envelope and calls the installed runtime's actual verifier.
# The private key is neither named here nor read by this function.
REMOTE_CAPTURE = r'''
def capture_current(config, artifact):
    import base64, hashlib, json, os, pathlib, stat, subprocess
    def assert_capture(ok, reason):
        if not ok:
            raise SystemExit(reason)
    runtime_root = pathlib.Path(config['hostRoot']) / 'runtime'
    runtime_revision = subprocess.check_output(
        ['git', '--no-optional-locks', '--no-replace-objects', '-C', str(runtime_root),
         'rev-parse', '--verify', 'HEAD'], text=True).strip()
    assert_capture(runtime_revision == config['runtimeRevision'], 'C capture runtime changed')
    source_path = runtime_root / 'packages/core/src/review-toolkit/repo-ci.ts'
    source_blob = subprocess.check_output(
        ['git', '--no-optional-locks', '--no-replace-objects', '-C', str(runtime_root),
         'show', config['runtimeRevision'] + ':packages/core/src/review-toolkit/repo-ci.ts'])
    assert_capture(source_path.read_bytes() == source_blob, 'Installed C capture source differs from runtime commit')
    canonical = pathlib.Path(config['worktree'])
    directory = pathlib.Path(config['receiptDirectory'])
    public_path = pathlib.Path(config['publicKeyPath'])
    for path in (runtime_root, canonical, directory, public_path):
        assert_capture(path.is_absolute() and path.resolve(strict=True) == path, 'C capture path is not canonical')
    assert_capture(not directory.is_relative_to(canonical), 'Receipt custody must be outside the native checkout')
    public_raw = public_path.read_bytes()
    assert_capture(hashlib.sha256(public_raw).hexdigest() == config['publicKeySHA256'], 'Deployed public key differs')
    public_key = public_raw.decode('ascii').strip()
    base64.b64decode(public_key, validate=True)
    assert_capture(artifact.get('worktree') == str(canonical), 'C capture worktree differs')
    target = directory / (artifact['headSHA'] + '.json')
    descriptor = os.open(target, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as file:
        info = os.fstat(file.fileno())
        assert_capture(stat.S_ISREG(info.st_mode) and info.st_size <= 128 * 1024,
                       'C envelope is not a bounded regular file')
        raw = file.read()
    script = (
        'import { ReviewRepoCI } from ' + json.dumps(str(source_path)) + ';\n'
        'const p = JSON.parse(await Bun.stdin.text());\n'
        'const c = await ReviewRepoCI.capture(p.input, p.config);\n'
        'if (!c || !("digest" in c)) throw new Error("Authenticated C capture unavailable");\n'
        'process.stdout.write(JSON.stringify(c));\n'
    )
    argument = {
        'input': {'worktree': str(canonical), 'base': artifact['baseSHA'], 'head': artifact['headSHA']},
        'config': {'worktree': str(canonical), 'directory': str(directory),
                   'publicKey': public_key, 'required': True},
    }
    captured_process = subprocess.run(['bun', '-e', script], cwd=runtime_root,
        input=json.dumps(argument).encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert_capture(captured_process.returncode == 0, 'Runtime C verifier failed; no authenticated capture')
    captured = json.loads(captured_process.stdout)
    assert_capture(captured['raw'].encode() == raw, 'C envelope changed during authenticated readback')
    return {'digest': captured['digest'], 'receipt': captured['receipt'],
            'envelopePath': str(target), 'envelopeSHA256': hashlib.sha256(raw).hexdigest()}
'''


def remote_operation_source():
    return REMOTE_CAPTURE + "\n" + Path(__file__).with_name("candidate_c_remote.py").read_text()
