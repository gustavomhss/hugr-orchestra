// Read base priorities in the same hosted shell -> Node launch path as the diagnostic.
// No scheduling changes, latency samples or application binary.
import {spawn,execFileSync} from "node:child_process";
import {once} from "node:events";
import {readFileSync,writeFileSync,statSync,realpathSync} from "node:fs";
import {createHash} from "node:crypto";
import {cpus,release} from "node:os";
import {delimiter,isAbsolute,join} from "node:path";
import assert from "node:assert/strict";
assert.equal(process.env.GITHUB_RUN_ATTEMPT,"1");
assert.equal(process.platform,"win32");
assert.equal(process.arch,"x64");
const git=realpathSync(process.env.PATH.split(delimiter).filter(isAbsolute).map(dir=>join(dir,"git.exe"))
  .find(path=>statSync(path,{throwIfNoEntry:false})?.isFile()));
const gitHash=createHash("sha256").update(readFileSync(git)).digest("hex");
assert.equal(gitHash,"e7a4965b06aa75ac8f1ed6799e19567c30a268e4f12412e748d162c04414d0f0");
const reader=`
$ErrorActionPreference="Stop"
function Read-Base([int]$number) {
  $p=[System.Diagnostics.Process]::GetProcessById($number)
  [ordered]@{name=$p.ProcessName; class=$p.PriorityClass.ToString(); base=$p.BasePriority;
    threads=@($p.Threads | ForEach-Object { $_.BasePriority } | Sort-Object -Unique)}
}
[ordered]@{
  parent=Read-Base $env:OBS_PARENT
  node=Read-Base $env:OBS_NODE
  git=Read-Base $env:OBS_GIT
  observer=Read-Base $PID
} | ConvertTo-Json -Depth 5 -Compress`;
const child=spawn(git,["hash-object","--stdin"],{stdio:["pipe","pipe","pipe"],timeout:45000});
const done=once(child,"close");
let stdout="",stderr="";
child.stdout.on("data",data=>stdout+=data);
child.stderr.on("data",data=>stderr+=data);
await once(child,"spawn");
let processes;
try {
  processes=JSON.parse(execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-Command",reader],
    {encoding:"utf8",timeout:30000,env:{...process.env,OBS_NODE:String(process.pid),
      OBS_PARENT:String(process.ppid),OBS_GIT:String(child.pid)}}));
} finally {
  child.stdin.end();
  const [code,signal]=await done;
  assert.equal(code,0);
  assert.equal(signal,null);
  assert.equal(stderr,"");
  assert.equal(stdout.trim(),"e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
}
assert.equal(processes.node.name.toLowerCase(),"node");
assert.equal(processes.git.name.toLowerCase(),"git");
for(const p of Object.values(processes)) assert(p.base>0 && p.threads.length>0);
const result={diagnosticOnly:true,run:process.env.GITHUB_RUN_ID,head:process.env.GITHUB_SHA,
  image:process.env.ImageVersion,kernel:release(),model:cpus()[0].model,gitHash,processes};
console.log(result);
writeFileSync("priority.json",JSON.stringify(result,null,2)+"\n",{flag:"wx"});
