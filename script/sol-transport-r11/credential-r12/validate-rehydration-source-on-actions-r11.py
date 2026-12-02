#!/usr/bin/env python3
"""Linux Actions only: pure synthetic guards and exact qualified TS source proof."""
import argparse,ast,datetime,hashlib,json,os,pathlib,platform,subprocess,sys
P=pathlib.Path(__file__).resolve().parent
NATIVE_SHA='2076457e7f6b2db73e98c93db32116777a5204d70ef3accd3447f773579390ad'
QUALIFIED_MANIFEST_SHA='be6845ee3a8cdc7555330ceb31646c82f10b9e92d1b517ed8ba66174e9db7b75'
def sha(raw):return hashlib.sha256(raw).hexdigest()
def main():
 p=argparse.ArgumentParser();p.add_argument('--manifest-sha256',required=True);p.add_argument('--output-directory',required=True);a=p.parse_args()
 if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('Linux Actions only.')
 raw=(P/'package-manifest.json').read_bytes();assert sha(raw)==a.manifest_sha256;m=json.loads(raw)
 assert m['schema']=='sol-credential-rehydration-source-package-r11'
 for entry in m['files']:
  data=(P/entry['path']).read_bytes();assert len(data)==entry['bytes'] and sha(data)==entry['sha256']
  if entry['path'].endswith('.py'):ast.parse(data,filename=entry['path'])
 qualified=(P/'qualified-source/package-manifest-v10.json').read_bytes();assert sha(qualified)==QUALIFIED_MANIFEST_SHA
 native=(P/'credential-native-v10.ts').read_bytes();assert len(native)==6295 and sha(native)==NATIVE_SHA
 source=json.loads(qualified);pin=next(x for x in source['files'] if x['path']=='credential-native-v10.ts')
 assert pin['sha256']==NATIVE_SHA and pin['bytes']==len(native)
 out=pathlib.Path(a.output_directory);out.mkdir(mode=0o700)
 argv=[sys.executable,str(P/'test-rehydrate-credential-r11.py'),'-v']
 run=subprocess.run(argv,capture_output=True,timeout=120,cwd=out);log=run.stdout+run.stderr
 (out/'validation-0.log').write_bytes(log)
 record={'schema':'sol-credential-rehydration-source-validation-r11','observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
         'sourceManifestSHA256':sha(raw),'qualifiedSourceManifestSHA256':QUALIFIED_MANIFEST_SHA,
         'executionRunID':os.environ.get('GITHUB_RUN_ID'),'sourceGuardsSucceeded':run.returncode==0,
         'nativeProgramSHA256':NATIVE_SHA,'nativeProgramByteExact':True,'typescriptCompilationRepeated':False,
         'nativeProgramExecuted':False,'nativeDatabaseOpened':False,'credentialKeyOpened':False,'providerRequestMade':False,
         'results':[{'argv':argv,'exitCode':run.returncode,'logSHA256':sha(log),'logBytes':len(log)}]}
 (out/'source-validation-readback.json').write_text(json.dumps(record,indent=2)+'\n');print(json.dumps(record))
 assert record['sourceGuardsSucceeded'],'Source validation failed; preserve source and logs.'
if __name__=='__main__':main()
