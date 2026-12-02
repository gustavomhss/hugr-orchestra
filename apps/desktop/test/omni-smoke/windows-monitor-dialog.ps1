param(
  [Parameter(Mandatory = $true)][int]$OwnerPid,
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$Button,
  [Parameter(Mandatory = $true)][string]$Expected,
  [Parameter(Mandatory = $true)][string]$Image
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using FILETIME = System.Runtime.InteropServices.ComTypes.FILETIME;

public static class MonitorWindows {
    private delegate bool EnumProc(IntPtr handle, IntPtr state);
    [DllImport("user32")] private static extern bool EnumWindows(EnumProc callback, IntPtr state);
    [DllImport("user32")] private static extern bool EnumChildWindows(IntPtr parent, EnumProc callback, IntPtr state);
    [DllImport("user32")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint process);
    [DllImport("user32")] private static extern IntPtr GetWindow(IntPtr handle, uint action);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32")] public static extern bool IsWindowEnabled(IntPtr handle);
    [DllImport("user32")] private static extern IntPtr GetAncestor(IntPtr handle, uint flags);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32")] private static extern bool GetWindowRect(IntPtr handle, out Rect bounds);
    [DllImport("user32", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr handle, StringBuilder text, int size);
    [DllImport("user32", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr handle, StringBuilder name, int size);
    [DllImport("user32", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern IntPtr SendText(IntPtr handle, uint message, IntPtr wParam, StringBuilder data, uint flags, uint milliseconds, out IntPtr result);
    [DllImport("user32", EntryPoint = "SendMessageTimeoutW", ExactSpelling = true)]
    private static extern IntPtr SendClick(IntPtr handle, uint message, IntPtr wParam, IntPtr data, uint flags, uint milliseconds, out IntPtr result);
    [DllImport("kernel32")] private static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
    [DllImport("kernel32")] private static extern bool GetProcessTimes(IntPtr process, out FILETIME created, out FILETIME exit, out FILETIME kernel, out FILETIME user);
    [DllImport("kernel32")] private static extern bool CloseHandle(IntPtr handle);

    public struct Rect { public int Left, Top, Right, Bottom; }

    public static uint Process(IntPtr handle) {
        uint owner;
        GetWindowThreadProcessId(handle, out owner);
        return owner;
    }

    public static IntPtr[] ForProcess(uint process) {
        var windows = new List<IntPtr>();
        EnumWindows((handle, state) => {
            if (Process(handle) == process) windows.Add(handle);
            return true;
        }, IntPtr.Zero);
        return windows.ToArray();
    }
    public static IntPtr[] Children(IntPtr modal, uint process) {
        var windows = new List<IntPtr>();
        EnumChildWindows(modal, (handle, state) => {
            if (Process(handle) == process && GetAncestor(handle, 2) == modal) windows.Add(handle);
            return windows.Count < 32;
        }, IntPtr.Zero);
        return windows.ToArray();
    }
    public static uint OwnerProcess(IntPtr handle) {
        return Process(GetWindow(handle, 4));
    }
    public static string Title(IntPtr handle) {
        var text = new StringBuilder(512);
        GetWindowText(handle, text, text.Capacity);
        return text.ToString();
    }
    public static string Class(IntPtr handle) {
        var text = new StringBuilder(128);
        GetClassName(handle, text, text.Capacity);
        return text.ToString();
    }
    public static string Text(IntPtr handle) {
        var text = new StringBuilder(4096);
        IntPtr length;
        // WM_GETTEXT with SMTO_BLOCK and SMTO_ABORTIFHUNG. The result counts characters without the terminating null.
        if (SendText(handle, 0x000D, new IntPtr(text.Capacity), text, 3, 150, out length) == IntPtr.Zero ||
            length.ToInt64() >= text.Capacity - 1) return null;
        return text.ToString();
    }
    public static Rect Bounds(IntPtr handle) {
        Rect result;
        if (!GetWindowRect(handle, out result)) throw new InvalidOperationException("Native dialog bounds unavailable");
        return result;
    }
    public static ulong Birth(uint id) {
        IntPtr process = OpenProcess(0x1000, false, id); // PROCESS_QUERY_LIMITED_INFORMATION
        if (process == IntPtr.Zero) return 0;
        try {
            FILETIME created, exit, kernel, user;
            if (!GetProcessTimes(process, out created, out exit, out kernel, out user)) return 0;
            return ((ulong)unchecked((uint)created.dwHighDateTime) << 32) | unchecked((uint)created.dwLowDateTime);
        } finally {
            CloseHandle(process);
        }
    }
    public static bool Click(IntPtr button, IntPtr modal, uint process, string label) {
        if (Process(button) != process || GetAncestor(button, 2) != modal || GetForegroundWindow() != modal ||
            !IsWindowVisible(button) || !IsWindowEnabled(button) || Class(button) != "Button" || Text(button) != label) return false;
        IntPtr response;
        return SendClick(button, 0x00F5, IntPtr.Zero, IntPtr.Zero, 3, 1000, out response) != IntPtr.Zero; // BM_CLICK
    }
}
'@
$statement = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Expected)) | ConvertFrom-Json
$required = @($statement.text)
if ($statement.memberPid) {
  $birth = [MonitorWindows]::Birth([uint32]$statement.memberPid)
  # CIM dates have microsecond precision. The dialog itself must contain the complete native FILETIME.
  if (!$birth -or [Math]::Floor([decimal]$birth / 10) -ne [Math]::Floor([decimal]$statement.cimBirth / 10)) {
    throw "The selected process no longer has its captured Windows creation time"
  }
  $required += '"' + $statement.memberPid + ':' + $birth + '"'
}
$deadline = [DateTime]::UtcNow.AddSeconds(15)

do {
  $observed = @()
  foreach ($handle in [MonitorWindows]::ForProcess($OwnerPid)) {
    $caption = [MonitorWindows]::Title($handle)
    $class = [MonitorWindows]::Class($handle)
    $visible = [MonitorWindows]::IsWindowVisible($handle)
    $owner = [MonitorWindows]::OwnerProcess($handle)
    $observed += [PSCustomObject]@{ title = $caption; class = $class; visible = $visible; owner = $owner }
    if ($caption -cne $Title) { continue }
    if ($class -ne "#32770" -or !$visible -or $owner -ne $OwnerPid) {
      throw "Found the title in a non-visible or non-native window"
    }
    # Capture the actual owned modal even when its text cannot be read by the driver.
    try {
      $bounds = [MonitorWindows]::Bounds($handle)
      $bitmap = [System.Drawing.Bitmap]::new(($bounds.Right - $bounds.Left), ($bounds.Bottom - $bounds.Top))
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bitmap.Size)
        $bitmap.Save($Image, [System.Drawing.Imaging.ImageFormat]::Png)
      } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
      }
    } catch {
      [Console]::Error.WriteLine("Native dialog image unavailable: " + $_.Exception.Message)
    }
    $controls = @()
    $target = [IntPtr]::Zero
    foreach ($child in [MonitorWindows]::Children($handle, $OwnerPid)) {
      if (![MonitorWindows]::IsWindowVisible($child)) { continue }
      $class = [MonitorWindows]::Class($child)
      $name = [MonitorWindows]::Text($child)
      $controls += [PSCustomObject]@{ class = $class; text = $name }
      if ($class -ceq "Button" -and $name -ceq $Button -and [MonitorWindows]::IsWindowEnabled($child)) {
        if ($target -ne [IntPtr]::Zero) { throw "Native confirmation exposed duplicate decision buttons" }
        $target = $child
      }
    }
    $detail = ($controls | Where-Object { $_.class -cne "Button" } | ForEach-Object { $_.text }) -join "`n"
    $missing = @($required | Where-Object { !$_ -or !$detail.Contains($_) })
    if ($missing.Count -ne 0 -or $target -eq [IntPtr]::Zero) {
      $inventory = ConvertTo-Json -InputObject @($controls) -Compress
      throw "The native dialog did not expose the bound statement and decision button. Missing: $missing. Child controls: $inventory"
    }
    if ([MonitorWindows]::GetForegroundWindow() -ne $handle) { [void][MonitorWindows]::SetForegroundWindow($handle) }
    if ([MonitorWindows]::Title($handle) -cne $Title -or [MonitorWindows]::Process($handle) -ne $OwnerPid -or
        [MonitorWindows]::OwnerProcess($handle) -ne $OwnerPid -or ![MonitorWindows]::Click($target, $handle, $OwnerPid, $Button)) {
      throw "The exact foreground owned button could not be invoked"
    }
    [PSCustomObject]@{ invoked = $true; title = $Title; decision = $Button; owner = $OwnerPid; detail = $detail } |
      ConvertTo-Json -Compress
    exit 0
  }
  Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)

$inventory = ConvertTo-Json -InputObject @($observed) -Compress
throw "Timed out waiting for the owned native dialog: $Title. Packaged process windows: $inventory"
