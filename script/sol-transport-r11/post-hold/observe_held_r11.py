#!/usr/bin/env python3
"""Root-operated current-host readback of the first actual V10 hosted-review hold."""
import argparse
import io
import json
from pathlib import Path
import sys

import r11_later_transport as bridge


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('first-bundle', 'first-bundle-sha256', 'native-state', 'active-review',
                 'mapping', 'mapping-sha256', 'package-manifest-sha256', 'workflow-source', 'branch', 'out'):
        parser.add_argument('--' + name, required=True)
    for name in ('run', 'job', 'attempt', 'expected-head'):
        parser.add_argument('--' + name, required=True, type=int)
    args = parser.parse_args()
    bridge.need(sys.platform == 'linux', 'observation executes only on the actual Linux host')
    bridge.validate_package(bridge.HERE, args.package_manifest_sha256)
    context = bridge.load_context(args.first_bundle, args.first_bundle_sha256, args.native_state, args.active_review)
    bridge.need(args.mapping_sha256 == context.mapping_descriptor['sha256']
                and bridge.regular(args.mapping) == context.mapping_raw, 'explicit actual mapping bytes differ')
    expected = {'runID': args.run, 'jobID': args.job, 'attempt': args.attempt,
                'workflowSource': args.workflow_source, 'branch': args.branch}
    bridge.need(expected == context.execution_host, 'explicit current host differs from verified mapping')
    bridge.need(args.expected_head > 7447, 'supply the actual idle post-Task head')
    target = Path(args.out)
    base = bridge.ROOT / 'operator/post-hold-r11'
    bridge.need(target.is_absolute() and base in target.parents and target.parent.resolve(strict=True) == target.parent,
                'use a prepared canonical private post-hold output path')
    bridge.need(not target.exists() and not target.is_symlink(), 'first acquisition already exists; retain it')
    payload = bridge.transport_payload(context)
    payload['expectedSequence'] = args.expected_head
    source = bridge.observer_source(context)
    namespace = {}
    previous_stdin = sys.stdin
    try:
        sys.stdin = io.StringIO(json.dumps(payload, ensure_ascii=False))
        exec(compile(source, '<r11-held-observation>', 'exec'), namespace)
    finally:
        sys.stdin = previous_stdin
    observed = namespace['held_candidate_observation']
    raw = context.first.encode(observed)
    bridge.checked_held(raw, context)
    context.first.write_once(target, raw)
    print(json.dumps({'schema': 'sol-held-readback-delivery-r11', 'observed': True, 'readOnly': True,
                      'host': context.execution_host, 'path': str(target), 'bytes': len(raw), 'sha256': bridge.sha(raw),
                      'parentHead': observed['observation']['parentHead'], 'holdEventID': observed['hold']['id'],
                      'holdChallenge': observed['hold']['data']['challenge'], 'taskID': observed['taskID'],
                      'executionSessionID': observed['executionSessionID'], 'resultTree': observed['artifact']['resultTree'],
                      'nativeInputsCreated': False, 'qualificationComplete': False}, separators=(',', ':')))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'state': 'HOLD', 'errorType': type(error).__name__,
                          'reason': 'Held readback failed; preserve private evidence and reconcile the actual native state',
                          'nativeInputsCreated': False, 'automaticRetryPermitted': False}), file=sys.stderr)
        raise SystemExit(2)
