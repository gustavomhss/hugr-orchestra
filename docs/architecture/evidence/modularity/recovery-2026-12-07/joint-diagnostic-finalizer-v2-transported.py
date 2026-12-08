import time
bh=time.monotonic()
B="0a0f635a3a3431bcf537c5c9f8d98fc4882fad40af842538a0926c9aeeabf438"
D=bh+55
C=False
W=False
h=None
l=None
ab=None
k=None
r=None
E=False
s=False
ac=False
N=None
O=None
aq=False
al=False
cc=None
cd=False
X=[]
try:
 import signal
 def bi(_number,_frame):
  raise TimeoutError("FINALIZER_DEADLINE")
 def t(n):
  if time.monotonic()>=n:
   raise TimeoutError("FINALIZER_DEADLINE")
  signal.signal(signal.SIGALRM,bi)
  signal.setitimer(signal.ITIMER_REAL,max(0.000001,n-time.monotonic()))
 t(D-15)
 import base64,hashlib,importlib.util,json,math,os,re,stat,sys
 from pathlib import Path
 P=("SHARED_ADMISSION_AND_MATERIALIZATION","CANONICAL_READER_DIAGNOSTIC","B9_EXISTING_ARTIFACT_DIAGNOSTIC","DEBIAN_OUTER_HEADER_DIAGNOSTIC","INDEPENDENT_FINALIZATION")
 bj=("BOOTSTRAP","ADMISSION","METADATA","DOWNLOAD","ZIP","CLASSIFICATION","RAW_AR","NATIVE_HEADERS","READER","PROCESS_CLEANUP","FINALIZATION")
 ar=("ADMISSION_REJECTED","OWNERSHIP_REJECTED","STATE_REJECTED","TRACKED_REJECTED","SOURCE_REJECTED","NETWORK_REJECTED","ASSET_REJECTED","ZIP_REJECTED","JSON_REJECTED","NATIVE_REJECTED","SCHEMA_REJECTED","COMMAND_FAILED","DEADLINE_EXCEEDED","CLEANUP_FAILED","UNSUPPORTED_STRUCTURE","OTHER")
 ad={"diagnostic-summary.json":32768,"canonical-reader-substeps.json":65536,"b9-failure-classification.json":8192,"debian-entry-observation.json":16384,"cleanup.json":16384}
 def a(d):
  if not d:
   raise RuntimeError("FINALIZER_REJECTED")
 def bk(items):
  F={}
  for at,d in items:
   a(at not in F)
   F[at]=d
  return F
 def G(g):
  def bl(d):
   F=float(d)
   a(math.isfinite(F))
   return F
  return json.loads(g.decode("utf-8"),object_pairs_hook=bk,parse_float=bl,parse_constant=lambda _value:(_ for _ in()).throw(RuntimeError("JSON_REJECTED")))
 def au(d):
  return(json.dumps(d,sort_keys=True,ensure_ascii=True,separators=(",",":"),allow_nan=False)+"\n").encode()
 def Y(g):
  return hashlib.sha256(g).hexdigest()
 def av(g):
  return hashlib.sha1(b"blob "+str(len(g)).encode()+b"\0"+g).hexdigest()
 def aw(e,cap):
  c=e.lstat()
  a(stat.S_ISREG(c.st_mode)and not stat.S_ISLNK(c.st_mode)and stat.S_IMODE(c.st_mode)==0o600and c.st_nlink==1and c.st_size<=cap)
  return c
 def u(f,cap):
  e=h/f
  Q=aw(e,cap)
  g=e.read_bytes()
  Z=aw(e,cap)
  a(len(g)==Q.st_size and(Q.st_dev,Q.st_ino,Q.st_size,Q.st_mtime_ns)==(Z.st_dev,Z.st_ino,Z.st_size,Z.st_mtime_ns))
  return g
 def ax(d):
  a(type(d)is dict and set(d)=={"phase","operation","code"}and d["phase"]in P and d["operation"]in bj and d["code"]in ar)
  return dict(d)
 bm=["RUN_API","RUN_ASSERTIONS","PRODUCT_COMMIT_API","QUALIFICATION_COMMIT_API","ANCESTRY_AND_TREE_ASSERTIONS","EXACT_DELTA_API","EXACT_DELTA_ASSERTIONS","REQUEST_SOURCE_API","REQUEST_BYTES_ASSERTIONS","WRAPPER_SOURCE_API","WRAPPER_BYTES_ASSERTIONS","CANONICAL_WORKFLOW_API","CANONICAL_RULES_API","JOB_ATTEMPT_API","CANONICAL_JOB_SELECTION","EXACT_JOB_ASSERTIONS","PRIVATE_CACHE_CREATE","JOB_LOG_COMMAND","CANONICAL_REPORT_LINES","NONEMPTY_REPORT_ASSERTION","CURRENT_CONFIG_REALPATH","CURRENT_CONFIG_READ","CURRENT_CONFIG_BLOB_ASSERTION","HISTORICAL_CONFIG_API","HISTORICAL_CONFIG_ASSERTION","CONFIG_PARSE","CANONICAL_PRELOAD_APPLICABILITY","EXPECTED_APPLICABILITY_ASSERTION","CANONICAL_VERDICT","CANONICAL_ACCEPTANCE_ASSERTION","PRIVATE_CACHE_CLEANUP","REPORT_FINALIZATION"]
 def bn(v):
  f="phase-primary-"+str(P.index(v))+".json"
  try:
   d=G(u(f,16384))
  except FileNotFoundError:
   return None
  a(type(d)is dict and set(d)=={"format","identity","planSha256","phase","firstFailure","readerFailure"}and d["format"]==1and d["identity"]==z and d["planSha256"]==B and d["phase"]==v)
  H=ax(d["firstFailure"])
  a(H["phase"]==v)
  m=d["readerFailure"]
  if m is not None:
   a(v==P[1]and type(m)is dict and set(m)=={"request","substep","status","errorKind","exitCode","signal"}and m["request"]in(None,"B5-B7","B8")and m["substep"]in bm and m["status"]in("ASSERTION_REJECTED","COMMAND_FAILED","DEADLINE_EXCEEDED","CLEANUP_FAILED")and m["errorKind"]in("ASSERTION","JSON_PARSE","TYPE_ERROR","ETIMEDOUT","ENOBUFS","ENOENT","EACCES","EPIPE","OTHER")and(m["exitCode"]is None or type(m["exitCode"])is int and 0<=m["exitCode"]<=255)and m["signal"]in(None,"SIGTERM","SIGKILL","OTHER"))
   j=m["status"]if m["status"]in("DEADLINE_EXCEEDED","CLEANUP_FAILED")else"COMMAND_FAILED"
   a(H=={"phase":v,"operation":"READER","code":j})
  return H
 def ae(j):
  return{"phase":"INDEPENDENT_FINALIZATION","operation":"FINALIZATION","code":j}
 def bo(ay):
  az=Path("/proc/"+str(ay)+"/stat").read_text(encoding="ascii")
  af=az[az.rfind(")")+2:].split()
  return{"pid":ay,"pgid":int(af[2]),"session":int(af[3]),"start":int(af[19])}
 def I(bp):
  try:
   os.killpg(bp,0)
   return True
  except ProcessLookupError:
   return False
 def bq(b,n):
  if not I(b["pgid"]):
   return
  try:
   ag=bo(b["pid"])
   a(ag["pgid"]==b["pgid"]and ag["session"]==b["pgid"]and ag["start"]==b["start"])
  except FileNotFoundError:
   a(not I(b["pgid"]))
   return
  os.killpg(b["pgid"],signal.SIGTERM)
  br=min(n-0.5,time.monotonic()+0.5)
  while I(b["pgid"])and time.monotonic()<br:
   time.sleep(0.02)
  if I(b["pgid"]):
   os.killpg(b["pgid"],signal.SIGKILL)
  while I(b["pgid"])and time.monotonic()<n:
   time.sleep(0.02)
  a(not I(b["pgid"]))
 def bs(n):
  a(N is not None)
  J=[]
  def o(e,p,cap=None,cache=False):
   a(time.monotonic()<n)
   c=e.lstat()
   K=stat.S_IMODE(c.st_mode)
   a(e.resolve(strict=True)==e and c.st_uid==os.geteuid()and not stat.S_ISLNK(c.st_mode))
   if p:
    a(stat.S_ISDIR(c.st_mode)and K in((0o700,0o755)if cache else(0o700,)))
   else:
    a(stat.S_ISREG(c.st_mode)and c.st_nlink==1and(K&~0o666==0and K&0o600==0o600if cache else K==0o600)and(cap is None or c.st_size<=cap))
   a(len(J)<32768)
   J.append((e,p,c.st_dev,c.st_ino,c.st_mode))
   return c
  def bt(e):
   o(e,True,cache=True)
   w=list(e.iterdir())
   a(len(w)<=1)
   for q in w:
    a(re.fullmatch(r"run-log-[1-9][0-9]{0,19}-[0-9]{1,20}\.zip",q.name)is not None)
    o(q,False,cache=True)
  o(h,True)
  x={"owner.json":16384,"plan.json":65536,"usage.json":16384,"processes.json":16384,"ready.json":16384,"tracked-before.json":16384,"control-state.json":1048576,"phase-context.json":16384,"phase-result.json":262144,"phase-progress.json":16384,"reader-context.json":16384,"reader-progress.json":65536,"reader-result.json":65536,"reader-caches.json":16384}
  for f in("owner.json","usage.json","processes.json","tracked-before.json","control-state.json","phase-context.json","phase-result.json","phase-progress.json","reader-context.json","reader-progress.json","reader-result.json","reader-caches.json"):
   x[f+".next"]=x[f]
  x.update({f:T["bytes"]for f,T in N["payloads"].items()})
  x.update({"phase-primary-"+str(ap)+".json":16384for ap in range(4)})
  a({c.name for c in h.iterdir()}<=set(x)|{"parts","private","public"})
  for e in h.iterdir():
   if e.name in x:
    o(e,False,x[e.name])
  ah=h/"parts"
  o(ah,True)
  y={b["name"]:b for b in N["parts"]}
  a(len(y)==len(N["parts"])and all(re.fullmatch(r"[0-9]{4}\.b64",f)and b["bytes"]<=16384for f,b in y.items()))
  L={e.name for e in ah.iterdir()}
  a(L<=set(y))
  ba=(h/"ready.json").exists()
  if ba:
   d=G(u("ready.json",16384))
   a(set(d)=={"format","identity","planSha256","qualificationTree"}and d["format"]==1and d["identity"]==z and d["planSha256"]==B and re.fullmatch(r"[0-9a-f]{40}",d["qualificationTree"])and L==set(y))
  else:
   a(O!="success")
  for f in L:
   e=ah/f
   o(e,False,y[f]["bytes"])
   if ba:
    g=e.read_bytes()
    a(len(g)==y[f]["bytes"]and Y(g)==y[f]["sha256"])
  ai=h/"private"
  o(ai,True)
  L={e.name for e in ai.iterdir()}
  a(L<={"admission","reader","b9","debian"})
  R={}
  if(h/"reader-caches.json").exists():
   d=G(u("reader-caches.json",16384))
   a(set(d)=={"format","identity","planSha256","entries"}and d["format"]==1and d["identity"]==z and d["planSha256"]==B and type(d["entries"])is list and len(d["entries"])<=2)
   for b in d["entries"]:
    a(type(b)is dict and set(b)=={"name","device","inode"}and type(b["name"])is str and re.fullmatch(r"cache-[A-Za-z0-9]{6}",b["name"])and b["name"]not in R and type(b["device"])is int and b["device"]>=0and type(b["inode"])is int and b["inode"]>0)
    R[b["name"]]=b
  for f in L:
   p=ai/f
   o(p,True)
   w={e.name for e in p.iterdir()}
   if f=="reader":
    a(w<=set(R))
    for q in w:
     cache=p/q
     c=o(cache,True)
     a(c.st_dev==R[q]["device"]and c.st_ino==R[q]["inode"])
     a({e.name for e in cache.iterdir()}<={"gh"})
     if(cache/"gh").exists()or(cache/"gh").is_symlink():
      a(stat.S_ISDIR((cache/"gh").lstat().st_mode))
      bt(cache/"gh")
   else:
    leaves={"admission":{},"b9":{"input.zip":14346918},"debian":{"input.deb":294917192}}[f]
    a(w<=set(leaves))
    for q in w:
     o(p/q,False,leaves[q])
  i=h/"public"
  o(i,True)
  a(not list(i.iterdir()))
  return[row for row in reversed(J)if row[0]not in(h/"owner.json",h/"plan.json",h/"public")]+[row for f in("public","plan.json","public","owner.json")for row in J if row[0]==h/f]
 def ce():
  global cd
  cd=True
  t(D-15)
  a(C and ab is not None)
  for b in ab:
   bq(b,min(D-15,time.monotonic()+2))
  return bs(D-15)
 def bu(J,n):
  for e,p,bv,bw,K in J:
   a(time.monotonic()<n)
   c=e.lstat()
   a(e.resolve(strict=True)==e and(c.st_dev,c.st_ino,c.st_mode)==(bv,bw,K))
   if e in(h,h/"public"):
    continue
   if e in(h/"plan.json",h/"owner.json"):
    a({b.name for b in h.iterdir()}==({"public","owner.json","plan.json"}if e.name=="plan.json"else{"public","owner.json"})and not list((h/"public").iterdir()))
   if p:
    e.rmdir()
   else:
    a(c.st_nlink==1)
    e.unlink()
 W=True
 aj,ak,bb=os.environ["GITHUB_RUN_ID"],os.environ["GITHUB_RUN_ATTEMPT"],os.environ["GITHUB_SHA"]
 a(re.fullmatch(r"[1-9][0-9]{0,19}",aj)and ak=="1"and re.fullmatch(r"[0-9a-f]{40}",bb))
 z={"run":int(aj),"attempt":int(ak),"qualification":bb}
 bx=Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
 h=bx/("modular-joint-triage-"+aj+"-"+ak)
 c=h.lstat()
 a(h.resolve(strict=True)==h and stat.S_ISDIR(c.st_mode)and stat.S_IMODE(c.st_mode)==0o700)
 l=G(u("owner.json",16384))
 a(set(l)=={"format","identity","planSha256","origin","globalDeadline","workDeadline"}and l["format"]==1and l["identity"]==z and l["planSha256"]==B and type(l["origin"])in(int,float)and math.isfinite(l["origin"])and 0<l["origin"]<=time.monotonic()and l["globalDeadline"]==l["origin"]+1080and l["workDeadline"]==l["origin"]+1020)
 D=min(D,l["globalDeadline"])
 C=True
 t(D-15)
 for v in P[:4]:
  try:
   H=bn(v)
   if k is None and H is not None:
    k=H
  except BaseException as M:
   al=True
   X.append("STATE_REJECTED")
   if isinstance(M,TimeoutError):
    raise
 aa=G(u("processes.json",16384))
 a(type(aa)is list and len(aa)<=1)
 for b in aa:
  a(type(b)is dict and set(b)=={"pid","pgid","start","phase"}and type(b["pid"])is int and b["pid"]>1and b["pgid"]==b["pid"]and type(b["start"])is int and b["start"]>0and b["phase"]in P[:4])
 ab=aa
 O=os.environ.get("JOINT_OBSERVE_OUTCOME")
 a(O in("success","failure","cancelled","skipped"))
 a(not os.environ.get("GH_TOKEN")and not os.environ.get("GITHUB_TOKEN"))
 bc=u("plan.json",65536)
 a(Y(bc)==B)
 S=G(bc)
 a(S["format"]==1and S["freeze"]=="b1a8861c2222492248b2af79b82911daac9939be"and set(S["payloads"])=={"controller.py","reader.mjs","runtime.json"})
 N=S
 for f,T in S["payloads"].items():
  g=u(f,262144)
  a(len(g)==T["bytes"]and Y(g)==T["sha256"]and av(g)==T["blob"]and g.decode("utf-8").encode("utf-8")==g)
 cc=ce()
 a(time.monotonic()<D-15)
 bd=importlib.util.spec_from_file_location("frozen_joint_controller",h/"controller.py")
 be=importlib.util.module_from_spec(bd)
 bd.loader.exec_module(be)
 U={"planSha256":B,"verificationDeadline":D-15,"firstFailure":k,"sourceVerified":False,"producerOutcome":O,"terminalPass":False,"primaryRejected":al}
 try:
  r=be.prepare_finalization(U)
 finally:
  if U.get("firstFailure")is not None:
   k=ax(U["firstFailure"])
  al=U.get("primaryRejected")is True
  if al and k is None:
   k=ae("STATE_REJECTED")
  E=U.get("sourceVerified")is True
  aq=U.get("terminalPass")is True
 a(time.monotonic()<D-15)
 ac=True
except BaseException as M:
 j="DEADLINE_EXCEEDED"if isinstance(M,TimeoutError)else getattr(M,"code","STATE_REJECTED")
 if not W or j not in ar:
  j="STATE_REJECTED"
 if W:
  k=k or ae(j)
  X.append(j)
finally:
 if W:
  if not cd:
   try:
    cc=ce()
   except BaseException as M:
    j="DEADLINE_EXCEEDED"if isinstance(M,TimeoutError)else"CLEANUP_FAILED"
    k=k or ae(j)
    X.append(j)
  try:
   t(D-5)
   a(C and ab is not None)
   for b in ab:
    bq(b,min(D-5,time.monotonic()+2))
   a(cc is not None and bs(D-5)==cc)
   bu(cc,D-5)
   i=h/"public"
   c=i.lstat()
   a(i.resolve(strict=True)==i and stat.S_ISDIR(c.st_mode)and stat.S_IMODE(c.st_mode)==0o700and not list(i.iterdir()))
   a([c.name for c in h.iterdir()]==["public"])
   a(time.monotonic()<D-5)
   s=True
  except BaseException as M:
   j="DEADLINE_EXCEEDED"if isinstance(M,TimeoutError)else"CLEANUP_FAILED"
   k=k or ae(j)
   X.append(j)
  try:
   t(D)
   a(C)
   if r is None:
    r={"diagnostic-summary.json":{"format":1,"status":"FAIL","identity":z,"authorityFreeze":"b1a8861c2222492248b2af79b82911daac9939be","historicalProduct":"35797b320201efbb64230f08e948b61a736e0a21","phases":[],"firstFailure":k,"sourceVerified":E,"cleanupVerified":False,"deadlineVerified":False,"testsRerun":False,"assetsExecuted":False,"productChanges":False,"originalFailuresChanged":False,"newQualificationDeclared":False},"canonical-reader-substeps.json":{"format":1,"phase":"CANONICAL_READER_DIAGNOSTIC","status":"ASSERTION_REJECTED","observation":None,"stateUnavailable":True,"testsRerun":False,"rawLogsRetained":False,"privateValuesAndDigestsRetained":False,"originalFailureChanged":False,"productQualificationDeclared":False},"b9-failure-classification.json":{"format":1,"phase":"B9_EXISTING_ARTIFACT_DIAGNOSTIC","status":"FAIL","observation":None,"stateUnavailable":True,"originalFailureChanged":False,"newQualificationDeclared":False},"debian-entry-observation.json":{"format":1,"phase":"DEBIAN_OUTER_HEADER_DIAGNOSTIC","status":"FAIL","observation":None,"stateUnavailable":True,"originalFailureChanged":False,"newQualificationDeclared":False},}
   a(set(r)==set(ad)-{"cleanup.json"})
   A=r["diagnostic-summary.json"]
   A["firstFailure"]=k
   A["sourceVerified"]=E
   A["cleanupVerified"]=s
   A["deadlineVerified"]=time.monotonic()<D
   if not s or not E or not ac or not aq or O!="success"or k is not None:
    A["status"]="FAIL"
   r["cleanup.json"]={"format":1,"status":"AUTHENTICATED_CLEAN"if s else"FAILED","ownerAuthenticated":C,"processesVerified":s,"privateStateRemoved":s,"trackedSourceVerified":E,"preparationCompleted":ac,"firstFailure":k,"secondaryCodes":X[:8],"deadlineVerified":time.monotonic()<D,"noUnownedRemoval":True,"newQualificationDeclared":False}
   i=h/"public"
   a(i.resolve(strict=True)==i and stat.S_ISDIR(i.lstat().st_mode)and stat.S_IMODE(i.lstat().st_mode)==0o700and not list(i.iterdir()))
   V={}
   for f in ad:
    g=au(r[f])
    a(len(g)<=ad[f])
    V[f]=g
   a(sum(map(len,V.values()))<=139264)
   am=[{"path":f,"bytes":len(g),"sha256":Y(g),"blob":av(g),"chunks":(len(g)+6143)//6144}for f,g in V.items()]
   by={"type":"manifest","format":1,"identity":z,"authorityFreeze":"b1a8861c2222492248b2af79b82911daac9939be","files":am,"rawDataPublished":False,"newQualificationDeclared":False}
   an=[by]
   for b in am:
    g=V[b["path"]]
    for ap,ao in enumerate(range(0,len(g),6144)):
     an.append({"type":"chunk","path":b["path"],"index":ap,"offset":ao,"data":base64.b64encode(g[ao:ao+6144]).decode("ascii")})
   an.append({"type":"complete","format":1,"identity":z,"files":am,"status":A["status"],"cleanupVerified":s,"sourceVerified":E,"newQualificationDeclared":False})
   bf=[b"MODULAR_JOINT_TRIAGE_V1 "+au(ca)for ca in an]
   a(sum(map(len,bf))<=393216and time.monotonic()<D)
   for f,g in V.items():
    with(i/f).open("xb")as cb:
     os.chmod(i/f,0o600)
     cb.write(g)
   for bz in bf:
    a(time.monotonic()<D)
    sys.stdout.buffer.write(bz)
    sys.stdout.buffer.flush()
   a(time.monotonic()<D)
   with open(os.environ["GITHUB_OUTPUT"],"a",encoding="utf-8")as bg:
    bg.write("public_ready=true\n")
    bg.write("public="+str(i)+"\n")
   a(time.monotonic()<D)
   signal.setitimer(signal.ITIMER_REAL,0)
   sys.exit(0if A["status"]=="PASS"else 1)
  except SystemExit:
   raise
  except BaseException:
   try:
    t(D)
    j="FINALIZATION_FAILED"if C else"OWNERSHIP_UNAUTHENTICATED"
    print("MODULAR_JOINT_TRIAGE_V1 "+json.dumps({"type":"incomplete","code":j,"newQualificationDeclared":False},separators=(",",":")),flush=True)
   except BaseException:
    pass
   sys.exit(1)
 else:
  try:
   t(D)
   print('MODULAR_JOINT_TRIAGE_V1 {"type":"incomplete","code":"BOOTSTRAP_FAILED","newQualificationDeclared":false}',flush=True)
  except BaseException:
   pass
  raise SystemExit(1)
