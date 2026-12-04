"""Run exact independent unittest cases on two Linux workers and retain every outcome."""
import argparse
import collections
from concurrent.futures import ProcessPoolExecutor
import io
import json
import os
from pathlib import Path
import sys
import time
import unittest


def cases(suite):
    return [case for item in suite for case in (cases(item) if isinstance(item, unittest.TestSuite) else [item])]


def worker(packet):
    source, identities = packet
    sys.path.insert(0, source)
    output = io.StringIO()
    class Result(unittest.TextTestResult):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.observed = []
            self.started = {}
        def startTest(self, case):
            self.started[case.id()] = time.monotonic()
            super().startTest(case)
        def mark(self, case, status):
            self.observed.append({'id': case.id(), 'status': status,
                                  'durationSeconds': time.monotonic() - self.started.get(case.id(), time.monotonic())})
        def addSuccess(self, case):
            super().addSuccess(case); self.mark(case, 'PASS')
        def addFailure(self, case, err):
            super().addFailure(case, err); self.mark(case, 'FAIL')
        def addError(self, case, err):
            super().addError(case, err); self.mark(case, 'ERROR')
        def addSkip(self, case, reason):
            super().addSkip(case, reason); self.mark(case, 'SKIP')
        def addExpectedFailure(self, case, err):
            super().addExpectedFailure(case, err); self.mark(case, 'EXPECTED_FAILURE')
        def addUnexpectedSuccess(self, case):
            super().addUnexpectedSuccess(case); self.mark(case, 'UNEXPECTED_SUCCESS')
    result = unittest.TextTestRunner(stream=output, verbosity=2, resultclass=Result).run(
        unittest.defaultTestLoader.loadTestsFromNames(identities))
    return {'pid': os.getpid(), 'testsRun': result.testsRun, 'outcomes': result.observed, 'log': output.getvalue(),
            'failures': [{'id': case.id(), 'traceback': detail} for case, detail in result.failures],
            'errors': [{'id': case.id(), 'traceback': detail} for case, detail in result.errors],
            'skipped': [{'id': case.id(), 'reason': detail} for case, detail in result.skipped],
            'expectedFailures': [{'id': case.id(), 'traceback': detail} for case, detail in result.expectedFailures],
            'unexpectedSuccesses': [case.id() for case in result.unexpectedSuccesses]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--pattern', required=True)
    parser.add_argument('--expected', type=int, required=True)
    parser.add_argument('--evidence', type=Path, required=True)
    args = parser.parse_args()
    if not sys.platform.startswith('linux') or os.environ.get('GITHUB_ACTIONS') != 'true':
        raise RuntimeError('GitHub Linux qualification only')
    source = args.source.resolve(strict=True)
    args.evidence.mkdir(exist_ok=True)
    sys.path.insert(0, str(source))
    suite = unittest.defaultTestLoader.discover(str(source), pattern=args.pattern)
    identities = [case.id() for case in cases(suite)]
    if len(identities) != len(set(identities)) or len(identities) != args.expected:
        raise RuntimeError('Exact unique source test roster required')
    started = time.monotonic()
    with ProcessPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(worker, [(str(source), identities[offset::2]) for offset in range(2)]))
    for result in results:
        print(result['log'], end='', flush=True)
    outcomes = [outcome for result in results for outcome in result['outcomes']]
    counts = dict(collections.Counter(row['status'] for row in outcomes))
    observed_ids = [row['id'] for row in outcomes]
    report = {'schema': 'sol-r13-unittest-results', 'expectedTests': args.expected,
              'discoveredTests': len(identities), 'testsRun': sum(result['testsRun'] for result in results),
              'successful': counts == {'PASS': args.expected},
              'workerProcesses': len({result['pid'] for result in results}),
              'workerPIDs': [result['pid'] for result in results]}
    for key in ('failures', 'errors', 'skipped', 'expectedFailures', 'unexpectedSuccesses'):
        report[key] = [value for result in results for value in result[key]]
    passed = (report['successful'] and report['workerProcesses'] == 2 and report['testsRun'] == args.expected
              and len(observed_ids) == len(set(observed_ids)) and set(observed_ids) == set(identities)
              and not any(report[key] for key in ('failures', 'errors', 'skipped', 'expectedFailures', 'unexpectedSuccesses')))
    report['successful'] = passed
    evidence = {'schema': 'sol-r13-unittest-outcomes', 'tests': outcomes, 'counts': counts,
                'workerProcesses': report['workerProcesses'], 'workerPIDs': report['workerPIDs'], 'sourceTestIDs': identities}
    for name, value in [('test-results.json', report), ('test-outcomes.json', evidence)]:
        (args.evidence / name).write_text(json.dumps(value, indent=2) + '\n')
    print(f'Ran {report["testsRun"]} tests in {time.monotonic()-started:.3f}s ({report["workerProcesses"]} isolated worker processes)')
    print('OK' if passed else 'FAILED (see actual worker tracebacks)')
    return 0 if passed else 1


if __name__ == '__main__':
    raise SystemExit(main())
