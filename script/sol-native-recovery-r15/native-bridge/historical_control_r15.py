#!/usr/bin/env python3
"""Offline validation through the exact historical native control verifier."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import types

sys.dont_write_bytecode = True

NATIVE_PIN = '6ff29423635bc58cc1b4131526650e8a415d0babf618bacc3a01f199a231e19e'
CONTROL_PIN = '5fa81338ff16138da3503d4fda5fa93249a49f503700bd11cd08316a166f4c61'
LIMIT = 128 * 1024 * 1024
KEYS = {'nativeDirectory', 'nativeManifestSHA256', 'restorerDirectory', 'credentialsDirectory',
        'nativeR6Directory', 'historicalHandoffDirectory', 'handoffDirectory', 'legacyDirectory',
        'controlDirectory', 'frozenDirectory', 'getterDirectory', 'campaignFile', 'campaignSHA256',
        'baselineFile', 'publicInstallFiles'}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read(path, limit=LIMIT):
    path = Path(path)
    if not path.is_absolute() or path.resolve(strict=True) != path:
        raise ValueError('canonical owner file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        if not stat.S_ISREG(before.st_mode) or before.st_uid != os.getuid() or before.st_nlink != 1 or before.st_size > limit:
            raise ValueError('bounded owner regular file required')
        data = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    fields = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns')
    if len(data) != before.st_size or any(getattr(before, k) != getattr(after, k) or getattr(after, k) != getattr(path.lstat(), k) for k in fields):
        raise ValueError('file changed while reading')
    return data


def validate_config(config):
    if type(config) is not dict or set(config) != KEYS or config['nativeManifestSHA256'] != NATIVE_PIN:
        raise ValueError('exact historical configuration required')
    if not isinstance(config['campaignSHA256'], str) or not re.fullmatch('[a-f0-9]{64}', config['campaignSHA256']):
        raise ValueError('campaign digest required')
    for key in KEYS - {'nativeManifestSHA256', 'campaignSHA256', 'publicInstallFiles'}:
        path = Path(config[key])
        if not path.is_absolute() or path.resolve(strict=True) != path:
            raise ValueError('canonical configuration path required')
    if type(config['publicInstallFiles']) is not list or not config['publicInstallFiles']:
        raise ValueError('public install receipt inventory required')
    for item in config['publicInstallFiles']:
        if type(item) is not dict or set(item) != {'path', 'sha256', 'bytes'} or not isinstance(item['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', item['sha256']) or type(item['bytes']) is not int or not 0 < item['bytes'] <= LIMIT:
            raise ValueError('invalid public install descriptor')
        path = Path(item['path'])
        if not path.is_absolute() or path.resolve(strict=True) != path:
            raise ValueError('canonical public install receipt required')
    return config


def run_original(config, proof_raw):
    config = validate_config(config)
    if type(proof_raw) is not bytes or not 0 < len(proof_raw) <= 32 * 1024 * 1024:
        raise ValueError('bounded historical proof required')
    directory = Path(config['nativeDirectory'])
    manifest_raw = read(directory / 'source-manifest.json')
    if digest(manifest_raw) != NATIVE_PIN:
        raise ValueError('historical native manifest differs')
    manifest = json.loads(manifest_raw)
    if manifest.get('controlAddendumSourceManifestSHA256') != CONTROL_PIN:
        raise ValueError('historical control manifest differs')
    rows = [row for row in manifest['files'] if row.get('path') == 'native_bridge_r15.py']
    if len(rows) != 1:
        raise ValueError('qualified native entry missing')
    source = read(directory / 'native_bridge_r15.py')
    if len(source) != rows[0]['bytes'] or digest(source) != rows[0]['sha256']:
        raise ValueError('historical native entry differs')
    module = types.ModuleType('historical_native_entry')
    module.__file__ = str(directory / 'native_bridge_r15.py')
    sys.modules[module.__name__] = module
    exec(compile(source, module.__file__, 'exec'), module.__dict__)
    env = module.bootstrap(directory, NATIVE_PIN, restorer_directory=config['restorerDirectory'],
        credentials_directory=config['credentialsDirectory'], native_directory=config['nativeR6Directory'],
        historical_handoff_directory=config['historicalHandoffDirectory'], handoff_directory=config['handoffDirectory'],
        legacy_directory=config['legacyDirectory'])
    module.configure_control(env, config['controlDirectory'], config['frozenDirectory'], config['getterDirectory'], require_installed=False)
    campaign = read(config['campaignFile'])
    if digest(campaign) != config['campaignSHA256']:
        raise ValueError('campaign digest differs')
    env['campaign'] = env['prepare'].campaign(campaign, env)
    def baseline(descriptor):
        raw = read(config['baselineFile'])
        if len(raw) != descriptor['bytes'] or digest(raw) != descriptor['sha256']:
            raise ValueError('original baseline differs')
        return raw
    def public_install(descriptor):
        matches = [item for item in config['publicInstallFiles'] if item['sha256'] == descriptor['sha256'] and item['bytes'] == descriptor['bytes']]
        if len(matches) != 1:
            raise ValueError('unique original public install receipt required')
        raw = read(matches[0]['path'])
        if len(raw) != descriptor['bytes'] or digest(raw) != descriptor['sha256']:
            raise ValueError('public install receipt differs')
        return raw
    checked = env['checkControlAddendumProof'](proof_raw, read_baseline=baseline, read_public_install=public_install)
    return {'schema': 'sol-checked-historical-control-r15-v1', 'checked': checked,
            'campaignRestoration': env['campaign']['restoration']}


def check(config, proof_raw):
    """Validate in a fresh interpreter without inheriting Mac binding overrides."""
    config = Path(config)
    if not config.is_absolute() or config.resolve(strict=True) != config:
        raise ValueError('canonical config required')
    config = str(config)
    env = {key: value for key, value in os.environ.items() if not key.startswith('ORCHESTRA_SOL_MAC_BINDING')}
    result = subprocess.run([sys.executable, str(Path(__file__).resolve()), '--config', config, '--proof-stdin'],
                            input=proof_raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, timeout=180)
    if result.returncode or len(result.stdout) > LIMIT:
        raise ValueError('historical control verification failed')
    return json.loads(result.stdout)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--config', required=True)
    parser.add_argument('--proof-stdin', required=True, action='store_true')
    args = parser.parse_args()
    if any(key.startswith('ORCHESTRA_SOL_MAC_BINDING') for key in os.environ):
        raise ValueError('historical verifier must not inherit Mac binding')
    config_path = Path(args.config)
    if stat.S_IMODE(config_path.lstat().st_mode) & 0o077:
        raise ValueError('private config required')
    config = json.loads(read(config_path, 1024 * 1024))
    proof_raw = sys.stdin.buffer.read(32 * 1024 * 1024 + 1)
    checked = run_original(config, proof_raw)
    sys.stdout.write(json.dumps(checked, sort_keys=True, ensure_ascii=False, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('historical control verification refused') from None
