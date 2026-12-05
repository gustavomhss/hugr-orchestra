#!/usr/bin/env python3
"""Expose the installed Core packages to the standalone SOL maintenance scripts."""
import json
import os
from pathlib import Path

CORE = '@orchestra/core'
CORE_DEPENDENCIES = ('effect', '@effect/platform-node', 'drizzle-orm', '@orchestra/effect-drizzle-sqlite')


def physical_directory(path):
    if not path.is_dir() or path.resolve(strict=True) != path:
        raise ValueError(f'Expected physical directory: {path}')
    return path


def package(root, path, name):
    target = path.resolve(strict=True)
    if not target.is_relative_to(root) or not target.is_dir():
        raise ValueError(f'Package target is outside the installed runtime: {name}')
    manifest = target / 'package.json'
    if not manifest.is_file() or manifest.resolve(strict=True) != manifest:
        raise ValueError(f'Package manifest is missing or redirected: {name}')
    value = json.loads(manifest.read_bytes())
    if value.get('name') != name:
        raise ValueError(f'Installed package identity differs: {name}')
    return target, value


def matching_destination(destination, target):
    if os.path.lexists(destination):
        if destination.resolve(strict=True) != target:
            raise ValueError(f'Existing dependency resolves to a different package: {destination}')
        return True
    return False


def setup(root):
    root = physical_directory(root)
    modules = physical_directory(root / 'node_modules')
    core = physical_directory(root / 'packages/core')
    _, core_manifest = package(root, core, CORE)
    if not set(CORE_DEPENDENCIES) <= core_manifest.get('dependencies', {}).keys():
        raise ValueError('The runtime Core manifest does not declare the expected dependencies')

    planned = {}
    for name in (*CORE_DEPENDENCIES, CORE):
        destination = modules / name
        if os.path.lexists(destination.parent):
            physical_directory(destination.parent)
        if name == CORE:
            target = core
        else:
            dependency = core / 'node_modules' / name
            # In a hoisted install, Core naturally resolves the existing root package.
            target, _ = package(root, dependency if os.path.lexists(dependency) else destination, name)
        planned[name] = destination, target, matching_destination(destination, target)

    result = {}
    for name, (destination, target, existing) in planned.items():
        destination.parent.mkdir(exist_ok=True)
        physical_directory(destination.parent)
        if not existing:
            try:
                destination.symlink_to(os.path.relpath(target, destination.parent), target_is_directory=True)
            except FileExistsError:
                # A concurrent setup can only satisfy the same exact resolution.
                if not matching_destination(destination, target):
                    raise
        if not matching_destination(destination, target):
            raise ValueError(f'Dependency link disappeared: {destination}')
        result[name] = {'target': str(target.relative_to(root)), 'state': 'present' if existing else 'linked'}
    return result


if __name__ == '__main__':
    checkout = Path(__file__).resolve(strict=True).parents[2]
    print(json.dumps(setup(checkout), sort_keys=True))
