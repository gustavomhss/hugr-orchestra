param([ValidateSet('snapshot', 'kill', 'host')][string]$Action = 'snapshot')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

# Only the observer reads a command line; exported flags are a fixed, credential-free vocabulary.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AtlasNativeArguments {
  [DllImport("shell32.dll", SetLastError=true)] private static extern IntPtr CommandLineToArgvW([MarshalAs(UnmanagedType.LPWStr)] string line, out int count);
  [DllImport("kernel32.dll")] private static extern IntPtr LocalFree(IntPtr memory);
  [DllImport("kernel32.dll")] private static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll", SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)]
  private static extern bool IsWow64Process2(IntPtr process, out ushort processMachine, out ushort nativeMachine);
  public static ushort[] HostMachine() {
    ushort processMachine, nativeMachine;
    if (!IsWow64Process2(GetCurrentProcess(), out processMachine, out nativeMachine)) throw new System.ComponentModel.Win32Exception();
    return new ushort[] { processMachine, nativeMachine };
  }
  public static string[] Split(string line) {
    int count;
    IntPtr memory = CommandLineToArgvW(line, out count);
    if (memory == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    try {
      string[] result = new string[count];
      for (int index = 0; index < count; index++) result[index] = Marshal.PtrToStringUni(Marshal.ReadIntPtr(memory, index * IntPtr.Size));
      return result;
    } finally { LocalFree(memory); }
  }
}
'@

if ($Action -eq 'host') {
  $machine=[AtlasNativeArguments]::HostMachine()
  ConvertTo-Json -Compress -InputObject @{schemaVersion=1;observer='IsWow64Process2';pid=$PID;processMachine=$machine[0];nativeMachine=$machine[1]}
  exit 0
}

function Flags($line) {
  if ([string]::IsNullOrWhiteSpace($line)) { return @{available=$false} }
  $arguments = [AtlasNativeArguments]::Split($line)
  $unsafe = @($arguments | Where-Object { $_ -eq '--no-sandbox' -or $_.StartsWith('--no-sandbox=') -or $_ -eq '--disable-sandbox' -or $_ -eq '--disable-setuid-sandbox' })
  $recognized = @($arguments | Where-Object { $_ -in @('--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', '--lang=en-US') })
  return @{available=$true;noSandbox=($unsafe.Count -gt 0);recognized=$recognized}
}

if ($Action -eq 'snapshot') {
  $rows = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,ExecutablePath,CommandLine | ForEach-Object {
    if ($null -eq $_.CreationDate) {
      @{pid=[int]$_.ProcessId;unknown=$true;reason='creation-time-unavailable'}
    } else {
      @{pid=[int]$_.ProcessId;ppid=[int]$_.ParentProcessId;startTicks=$_.CreationDate.ToFileTimeUtc().ToString();
        state='live';executable=[string]$_.ExecutablePath;flags=(Flags $_.CommandLine)}
    }
  })
  if ($rows.Count -eq 0 -or @($rows | Where-Object {$_.pid -eq $PID}).Count -ne 1) { throw 'Incomplete native process table' }
  ConvertTo-Json -Depth 8 -Compress -InputObject @{schemaVersion=1;observer='Win32_Process';pid=$PID;rows=$rows}
  exit 0
}

# Emergency-only: pin an OS handle, compare its creation time, kill through that handle, and wait for exit.
$identities = ConvertFrom-Json ([Console]::In.ReadToEnd())
$actions = @()
foreach ($identity in $identities) {
  if ($identity.pid -isnot [long] -and $identity.pid -isnot [int]) { throw 'Invalid cleanup PID' }
  if ([int]$identity.pid -le 0 -or [string]$identity.startTicks -notmatch '^\d+$') { throw 'Invalid cleanup identity' }
  $process = $null
  try {
    try { $process=[Diagnostics.Process]::GetProcessById([int]$identity.pid); $handle=$process.Handle }
    catch [ArgumentException] { $actions += @{pid=$identity.pid;birth=$identity.startTicks;action='already-exited'}; continue }
    $current = Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$identity.pid) -Property CreationDate
    if ($process.HasExited) { $actions += @{pid=$identity.pid;birth=$identity.startTicks;action='already-exited'}; continue }
    if ($null -eq $current -or $null -eq $current.CreationDate) { throw 'Cleanup birth is unknown' }
    if ($current.CreationDate.ToFileTimeUtc().ToString() -cne [string]$identity.startTicks) {
      $actions += @{pid=$identity.pid;birth=$identity.startTicks;action='replaced-no-action'}; continue
    }
    if ([Math]::Abs($process.StartTime.ToFileTimeUtc() - [long]$identity.startTicks) -ge 10) { throw 'Cleanup handle birth mismatch' }
    $process.Kill()
    if (!$process.WaitForExit(2000)) { throw 'Emergency process exit unconfirmed' }
    $actions += @{pid=$identity.pid;birth=$identity.startTicks;action='forced-termination'}
  } finally { if ($null -ne $process) {$process.Dispose()} }
}
ConvertTo-Json -Depth 5 -Compress -InputObject @{qualification='failure-cleanup-only';actions=$actions}
