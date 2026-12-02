param(
  [Parameter(Mandatory = $true)][int]$OwnerPid,
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$Button,
  [Parameter(Mandatory = $true)][string]$Detail,
  [Parameter(Mandatory = $true)][string]$Image
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class MonitorWindows {
    private delegate bool EnumProc(IntPtr handle, IntPtr state);
    [DllImport("user32")] private static extern bool EnumWindows(EnumProc callback, IntPtr state);
    [DllImport("user32")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint process);
    [DllImport("user32")] private static extern IntPtr GetWindow(IntPtr handle, uint action);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr handle, StringBuilder text, int size);
    [DllImport("user32", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr handle, StringBuilder name, int size);

    public static IntPtr[] ForProcess(uint process) {
        var windows = new List<IntPtr>();
        EnumWindows((handle, state) => {
            uint owner;
            GetWindowThreadProcessId(handle, out owner);
            if (owner == process) windows.Add(handle);
            return true;
        }, IntPtr.Zero);
        return windows.ToArray();
    }
    public static uint OwnerProcess(IntPtr handle) {
        uint owner;
        GetWindowThreadProcessId(GetWindow(handle, 4), out owner);
        return owner;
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
}
'@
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
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
    $elements = $window.FindAll(
      [System.Windows.Automation.TreeScope]::Descendants,
      [System.Windows.Automation.Condition]::TrueCondition)
    $detailPresent = $false
    $target = $null
    foreach ($element in $elements) {
      $name = $element.Current.Name
      if ($name -and $name.Contains($Detail)) { $detailPresent = $true }
      if ($element.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
          $name -ceq $Button -and $element.Current.IsEnabled) {
        if ($target) { throw "Native confirmation exposed duplicate decision buttons" }
        $target = $element
      }
    }
    if (!$detailPresent -or !$target) { throw "The native dialog did not expose the bound detail and decision button" }
    $bounds = $window.Current.BoundingRectangle
    $bitmap = [System.Drawing.Bitmap]::new([int]$bounds.Width, [int]$bounds.Height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
      $graphics.CopyFromScreen([int]$bounds.Left, [int]$bounds.Top, 0, 0, $bitmap.Size)
      $bitmap.Save($Image, [System.Drawing.Imaging.ImageFormat]::Png)
    } catch {
      [Console]::Error.WriteLine("Native dialog image unavailable: " + $_.Exception.Message)
    } finally {
      $graphics.Dispose()
      $bitmap.Dispose()
    }
    $target.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Write-Output "invoked"
    exit 0
  }
  Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)

$inventory = ConvertTo-Json -InputObject @($observed) -Compress
throw "Timed out waiting for the owned native dialog: $Title. Packaged process windows: $inventory"
