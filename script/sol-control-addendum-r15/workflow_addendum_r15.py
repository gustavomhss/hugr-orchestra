"""Derive an unpublished, host-bound Relay draft from the frozen original case.

This module performs no filesystem access and creates no native authority. The
caller must verify the baseline, watcher, source and project before publication.
"""
import copy
import hashlib
import json
from pathlib import PurePosixPath
import re
import shlex

CASE = '/home/runner/work/hugr-orchestra/hugr-orchestra'
OPERATOR = '/home/runner/work/_temp/sol-native-recovery/operator/'
TASK_INTENT = 'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26'
WRAPPER_SHA = '34a0a13bb8a4cddf1b6b61f993fbe27eb2073573096d1842b9f4cd1fff7c7511'
VERSION_SHA = '67785b4fa7a39da0f66d8e8ac237709aab55e9bdaafb007d436c002112056d9b'
SPRINT_SHA = '059b18da01eafba3caec0d5d82606c0d9797aafbf8df0d773d277a086d32b402'
PARAMETERS = ['SOL_BASE_SOURCE_BLOB', 'SOL_BASE_TEST_BLOB', 'SOL_GUARD_BASE',
              'SOL_PLAN_HEAD', 'SOL_PLAN_TREE', 'SOL_WORKTREE']
WRITE_PATHS = ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']
BINDING_KEYS = {'sourceDirectory', 'sourceManifestSHA256', 'baseline', 'baselineSHA256', 'baselineBytes',
                'watchState', 'worktree', 'executionHost', 'taskIntentSHA256', 'caseIdentity'}

# A guard cannot authenticate itself after Python has already executed it. This
# stdlib-only launcher verifies the whole pinned roster and baseline first and
# executes the verified entry bytes, with source/baseline on read-only mounts.
BOOTSTRAP = r'''import hashlib,json,os,stat,sys,types
directory,manifest_sha,baseline,baseline_sha,baseline_bytes,binding_json,entry=sys.argv[1:8]
binding=json.loads(binding_json)
def need(value,message):
 if not value:raise ValueError(message)
def read(path,limit):
 need(os.path.isabs(path) and os.path.realpath(path,strict=True)==path,'noncanonical input')
 fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as f:
  before=os.fstat(f.fileno())
  need(stat.S_ISREG(before.st_mode) and stat.S_IMODE(before.st_mode)==0o400 and before.st_uid==os.getuid() and before.st_nlink==1 and 0<=before.st_size<=limit,'invalid private input')
  data=f.read(limit+1);after=os.fstat(f.fileno());last=os.lstat(path)
  need(len(data)==before.st_size and all(getattr(before,k)==getattr(after,k)==getattr(last,k) for k in ('st_dev','st_ino','st_mode','st_size','st_mtime_ns','st_ctime_ns')),'input changed')
 return data
def readonly(path):
 need(bool(os.statvfs(path).f_flag & os.ST_RDONLY),'read-only mount required')
 try:fd=os.open(path,os.O_WRONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 except OSError:return
 os.close(fd);raise ValueError('write denial required')
readonly(os.path.join(directory,'source-manifest.json'));readonly(baseline)
raw=read(os.path.join(directory,'source-manifest.json'),8*1024*1024)
need(hashlib.sha256(raw).hexdigest()==manifest_sha,'source manifest mismatch')
manifest=json.loads(raw)
need(manifest.get('schema')=='sol-control-addendum-source-r15' and manifest.get('entrypoint')=='coercion_addendum_r15.py' and manifest.get('guardEntrypoint')=='ignored_guard_r15.py','source identity mismatch')
rows=manifest.get('files');need(isinstance(rows,list) and rows,'source roster absent')
seen=set();verified={};hashes={}
for row in rows:
 need(isinstance(row,dict) and set(row)=={'path','bytes','sha256'},'invalid roster row')
 name=row['path'];need(isinstance(name,str) and name and not name.startswith('/') and all(p not in ('','.','..') for p in name.split('/')) and name not in seen,'invalid roster path')
 seen.add(name);path=os.path.join(directory,name);readonly(path);data=read(path,256*1024*1024)
 need(type(row['bytes']) is int and len(data)==row['bytes'] and hashlib.sha256(data).hexdigest()==row['sha256'],'source member mismatch')
 verified[name]=data;hashes[name]=row['sha256']
need(entry==os.path.join(directory,'ignored_guard_r15.py') and {'coercion_addendum_r15.py','ignored_guard_r15.py','ignored_snapshot_r15.py','ignored_watch_r15.py','public_install_r15.py'}<=seen,'entrypoint mismatch')
actual=set()
for folder,dirs,files in os.walk(directory,followlinks=False):
 need(all(not os.path.islink(os.path.join(folder,name)) for name in dirs+files),'source symlink')
 actual.update(os.path.relpath(os.path.join(folder,name),directory) for name in files)
need(actual==seen|{'source-manifest.json'},'source roster incomplete')
base=read(baseline,128*1024*1024)
need(len(base)==int(baseline_bytes) and hashlib.sha256(base).hexdigest()==baseline_sha,'baseline mismatch')
value=json.loads(base);actual=value.get('binding',{})
need(value.get('schema')=='sol-ignored-baseline-r15' and all(actual.get(k)==v for k,v in binding.items()),'owner baseline binding mismatch')
need(value.get('snapshot',{}).get('worktree')==binding['caseIdentity'],'baseline case identity mismatch')
sys.dont_write_bytecode=True
snapshot_path=os.path.join(directory,'ignored_snapshot_r15.py')
snapshot=types.ModuleType('ignored_snapshot_r15');snapshot.__file__=snapshot_path
snapshot.__verified_source_sha256__=hashes['ignored_snapshot_r15.py'];sys.modules[snapshot.__name__]=snapshot
exec(compile(verified['ignored_snapshot_r15.py'],snapshot_path,'exec'),snapshot.__dict__)
sys.argv=[entry,*sys.argv[8:]]
exec(compile(verified['ignored_guard_r15.py'],entry,'exec'),{'__name__':'__main__','__file__':entry})'''


def need(value, message):
    if not value:
        raise ValueError('Control addendum: ' + message)


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True,
                                     separators=(',', ':')).encode()).hexdigest()


def parameters(value):
    raw = json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True)
    return sorted(set(re.findall(r'\$\{([A-Za-z_][A-Za-z_0-9]*)\}', raw)))


def checklist(node):
    value = node['parameters'].get('checklist', [])
    return json.loads(value) if isinstance(value, str) else copy.deepcopy(value)


def trusted_path(value, label):
    need(type(value) is str and re.fullmatch(r'/[A-Za-z0-9_./-]+', value) is not None
         and str(PurePosixPath(value)) == value and '..' not in PurePosixPath(value).parts,
         'Canonical shell-literal ' + label + ' required')
    return value


def derive(original_document: dict, guard_binding: dict) -> dict:
    """Return RelayDocumentCreate fields; original publication remains immutable."""
    need(type(original_document) is dict and digest(original_document) == WRAPPER_SHA,
         'Exact frozen original case wrapper required')
    version = original_document['publishedVersion']
    sprint = original_document['compiledSprint']
    need(digest(version) == original_document['publishedVersionCanonicalJSONSHA256'] == VERSION_SHA
         and digest(sprint) == original_document['compiledSprintCanonicalJSONSHA256'] == SPRINT_SHA
         and original_document['documentID'] == version['id'] == version['workflowId']
         and original_document['publishedVersionID'] == version['versionId']
         and version['active'] is False and version['activeVersionId'] is None and version['isArchived'] is False,
         'Original immutable version or compiled sprint differs')
    need(original_document['parameterNames'] == PARAMETERS and parameters(original_document) == PARAMETERS,
         'The original six workflow parameters differ')
    need(type(guard_binding) is dict and set(guard_binding) == BINDING_KEYS, 'Exact owner binding required')
    source = trusted_path(guard_binding['sourceDirectory'], 'source directory')
    baseline = trusted_path(guard_binding['baseline'], 'baseline')
    watch = trusted_path(guard_binding['watchState'], 'watch state')
    worktree = trusted_path(guard_binding['worktree'], 'worktree')
    need(worktree == CASE and all(path.startswith(OPERATOR) for path in (source, baseline, watch))
         and len({source, baseline, watch}) == 3 and not baseline.startswith(source + '/')
         and not watch.startswith(source + '/'), 'Owner evidence must stay outside CASE and the source package')
    need(all(type(guard_binding[key]) is str and re.fullmatch('[a-f0-9]{64}', guard_binding[key])
             for key in ('sourceManifestSHA256', 'baselineSHA256'))
         and type(guard_binding['baselineBytes']) is int and 0 < guard_binding['baselineBytes'] <= 128 * 1024 * 1024
         and guard_binding['taskIntentSHA256'] == TASK_INTENT, 'Exact source, baseline and original task intent required')
    host = guard_binding['executionHost']
    need(type(host) is dict and set(host) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'}
         and all(type(host[key]) is int and host[key] > 0 for key in ('runID', 'jobID', 'attempt'))
         and type(host['workflowSource']) is str and re.fullmatch('[a-f0-9]{40}', host['workflowSource'])
         and host['branch'] == 'sol-v10-transport', 'Actual execution host identity required')
    identity = guard_binding['caseIdentity']
    need(type(identity) is dict and set(identity) == {'path', 'device', 'inode'} and identity['path'] == CASE
         and all(type(identity[key]) is int and identity[key] > 0 for key in ('device', 'inode')),
         'Actual physical CASE identity required')
    expected_ids = ['candidate.contract', 'candidate.prepare', 'acceptance.verify']
    nodes = version['nodes']
    need(type(nodes) is list and [node['id'] for node in nodes] == ['relay-start', *expected_ids]
         and [wp['id'] for wp in sprint['work_packages']] == expected_ids
         and [wp['id'] for wp in version['meta']['relay']['sprint']['work_packages']] == expected_ids,
         'Original graph and sprint order differ')
    retained = version['meta']['relay']['sprint']['work_packages']
    for index, node in enumerate(nodes[1:]):
        controls = checklist(node)
        need(type(controls) is list and controls == sprint['work_packages'][index]['checklist']
             and controls == (retained[index].get('checklist') or []), 'Original checklist views differ')
    need([item['id'] for item in checklist(nodes[2])] == ['git-pin-and-exact-overlay']
         and [item['id'] for item in checklist(nodes[3])] == ['tui-typecheck', 'repo-guards', 'diagnostic-regression-judge']
         and checklist(nodes[3])[-1].get('diff') is True and not checklist(nodes[3])[-1].get('paths')
         and checklist(nodes[3])[-1].get('judge'), 'Original control anchors differ')
    document = {key: copy.deepcopy(version[key]) for key in
                ('name', 'description', 'nodes', 'connections', 'nodeGroups', 'tags', 'meta', 'isArchived')}
    document['name'] += ' — control addendum'
    updated_nodes = document['nodes']
    updated_sprint = document['meta']['relay']['sprint']['work_packages']

    def command(phase):
        expected = json.dumps({'executionHost': host, 'taskIntentSHA256': TASK_INTENT,
            'caseCommit': '3c199f8ba92a808da542b387ef869dacf73cf9a2', 'caseIdentity': identity,
            'sourceManifestSHA256': guard_binding['sourceManifestSHA256']}, sort_keys=True, separators=(',', ':'))
        argv = ['/usr/bin/bwrap', '--unshare-all', '--unshare-user', '--disable-userns', '--die-with-parent',
                '--new-session', '--cap-drop', 'ALL', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
                '--perms', '1777', '--tmpfs', '/dev/shm', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
                '--setenv', 'TMPDIR', '/dev/shm', '--chdir', '/dev/shm', '--', '/usr/bin/python3', '-I', '-c',
                BOOTSTRAP, source, guard_binding['sourceManifestSHA256'], baseline,
                guard_binding['baselineSHA256'], str(guard_binding['baselineBytes']), expected,
                source + '/ignored_guard_r15.py', 'verify', '--source-directory', source,
                '--source-manifest-sha256', guard_binding['sourceManifestSHA256'], '--baseline', baseline,
                '--baseline-sha256', guard_binding['baselineSHA256'], '--baseline-bytes', str(guard_binding['baselineBytes']),
                '--watch-state', watch, '--phase', phase, '--worktree', worktree]
        return ' '.join(shlex.quote(part) for part in argv)

    def control(name, phase):
        return {'id': name, 'assert': 'Verify the immutable owner baseline and live ignored-path watcher',
                'cmd': command(phase), 'origin': 'sol-control-addendum-r15'}

    wp0 = [control('ignored-baseline-verify', 'wp0')]
    wp1 = [control('ignored-overlay-verify', 'wp1'), *checklist(nodes[2])]
    wp2 = checklist(nodes[3])
    wp2[-1]['paths'] = list(WRITE_PATHS)
    wp2 = [*wp2[:-1], control('ignored-before-judge', 'wp2-before'), wp2[-1],
           control('ignored-after-judge', 'wp2-after')]
    for index, controls in enumerate((wp0, wp1, wp2)):
        previous = nodes[index + 1]['parameters'].get('checklist', [])
        updated_nodes[index + 1]['parameters']['checklist'] = (
            json.dumps(controls, ensure_ascii=False, indent=2) if isinstance(previous, str) else controls)
        updated_sprint[index]['checklist'] = copy.deepcopy(controls)
    document['meta']['solControlAddendum'] = {
        'schema': 'sol-control-addendum-review-context-r15',
        'reviewGuidance': ['Use only actually offered probe options and existing paths within the reviewed snapshot.',
            'Do not repeat the same candidate, option and snapshot; preserve actual not-run results.',
            'Repository test execution follows its existing GitHub Actions policy; do not bypass the guard.'],
        'authorityCreated': False,
    }
    need(parameters(document) == PARAMETERS, 'The addendum changed the six workflow parameters')
    return document
