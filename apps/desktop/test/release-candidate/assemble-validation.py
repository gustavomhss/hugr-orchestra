import hashlib
import json
import os
from pathlib import Path


root = Path(os.environ['RUNNER_TEMP']) / 'release-evidence'
source = os.environ['SOURCE_SHA']
version = os.environ['VERSION']
cli_run = os.environ['CLI_RUN_ID']
desktop_run = os.environ['DESKTOP_RUN_ID']
cli_proof_run = os.environ['CLI_PROOF_RUN_ID']
desktop_proof_run = os.environ['DESKTOP_PROOF_RUN_ID']


def read(path):
    return json.loads((root / path).read_text(encoding='utf-8'))


def digest(path):
    with (root / path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


cli_models = read('models-cli/models-inputs.json')
desktop_models = read('models-desktop/models-inputs.json')
models_sha = digest('models-cli/models-api.json')
require(cli_models == desktop_models and cli_models['sourceSha'] == source and cli_models['version'] == version,
        'CLI and Desktop models provenance mismatch')
require(cli_models['modelsSnapshotSha256'] == models_sha == digest('models-desktop/models-api.json'),
        'CLI and Desktop models digest mismatch')

checks = []
for target, installer in (
    ('linux-x64-baseline', 'orchestra-desktop-linux-amd64.deb'),
    ('darwin-arm64', 'orchestra-desktop-mac-arm64.dmg'),
    ('windows-x64-baseline', 'orchestra-desktop-win-x64.exe'),
):
    archive_sha = digest(f'cli/orchestra-{version}-{target}.tar.gz')
    for product, expected_run in (('cli', cli_proof_run), ('desktop', desktop_proof_run)):
        witness = f'proof/{product}/lucy-{product}-{target}'
        proof = read(f'{witness}/lucy-cli-proof.json')
        require(proof['status'] == 'pass' and proof['run'] == expected_run and proof['product'] == product
                and proof['target'] == target and proof['sourceSHA'] == source and proof['version'] == version
                and proof['cliRun'] == cli_run and proof['archiveSha256'] == archive_sha
                and proof['authoredSourceHidden'] and len(proof['sources']) == 8,
                f'Installed {product} proof mismatch on {target}')
        results = proof['results']
        label = 'desktop-installed' if product == 'desktop' else 'standalone'
        require(len(results) == 1 and results[0]['label'] == label, f'Missing installed {product} result on {target}')
        result = results[0]
        entries = result['entries']
        values = {entry['name']: {'sha256': entry['sha256'], 'bodySha256': entry['bodySha256']} for entry in entries}
        require(result['version'] == version and result['health'] == 'pass' and result['nativeRoster'] == 'pass'
                and len(entries) == len(values) and values == proof['sources'],
                f'Installed {product} runtime failed on {target}')
        check = {'product': product, 'target': target, 'runId': int(expected_run),
                 'archiveSha256': archive_sha, 'receiptSha256': digest(f'{witness}/lucy-cli-proof.json')}
        if product == 'cli' and source == '98b1e072e01430cf834a562a968bebbf6b886866':
            selector = proof.get('genesisSelector')
            require(selector == {'missingMarker': 'refused', 'optedInEmptyCarrier': 'pass'},
                    f'Installed Genesis status proof mismatch on {target}')
            check['genesisSelector'] = selector
        if product == 'desktop':
            launch = read(f'{witness}/desktop-launch.json')
            staged_cli = proof['desktopCli']['stagedSha256']
            require(proof['desktopRun'] == desktop_run and proof['installerSha256'] == digest(f'desktop/{installer}')
                    and len(staged_cli) == 64 and staged_cli == proof['desktopCli']['installedSha256']
                    and launch['status'] == 'PASS' and launch['sourceSha'] == source and launch['target'] == target
                    and launch['sourceTree'] == proof['sourceTree'] and launch['version'] == version
                    and launch['health'] == 'pass' and launch['healthVersion'] == version and launch['renderer'] == 'loaded'
                    and launch['credentialInheritance'] == 'disabled' and launch['autoUpdate'] == 'disabled'
                    and launch['cleanup'] == 'terminated launched process tree',
                    f'Desktop launch or installer mismatch on {target}')
            check.update(installerSha256=proof['installerSha256'],
                         desktopLaunchSha256=digest(f'{witness}/desktop-launch.json'))
        checks.append(check)

files = []
for directory in ('cli', 'desktop', 'feed'):
    for path in sorted((root / directory).rglob('*')):
        require(not path.is_symlink(), f'Unexpected symlink {path}')
        if path.is_file():
            relative = path.relative_to(root).as_posix()
            files.append({'path': relative, 'size': path.stat().st_size, 'sha256': digest(relative)})

receipt = {
    'schemaVersion': 1,
    'version': version,
    'sourceSha': source,
    'cliRunId': int(cli_run),
    'desktopRunId': int(desktop_run),
    'qualificationRunId': int(os.environ['QUALIFICATION_RUN_ID']),
    'fullRunId': int(os.environ['FULL_RUN_ID']),
    'modelsSnapshotSha256': models_sha,
    'validation': {'result': 'pass', 'appVersion': version, 'cliVersion': version, 'checks': checks},
    'files': files,
}
(root / 'VALIDATION.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
print(f'VALIDATION.json SHA256 {digest("VALIDATION.json")}')
