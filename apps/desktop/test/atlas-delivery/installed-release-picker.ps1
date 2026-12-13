param([Parameter(Mandatory=$true)][int]$DesktopPID, [Parameter(Mandatory=$true)][string]$Directory)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
if ($DesktopPID -le 0 -or ![IO.Path]::IsPathFullyQualified($Directory) -or ![IO.Directory]::Exists($Directory)) {
  throw 'Expected an existing absolute project directory and a valid Desktop PID'
}
$expected = [IO.Path]::GetFullPath($Directory).TrimEnd([IO.Path]::DirectorySeparatorChar)
if ([IO.Path]::GetFileName($expected) -notmatch '^installed-project-[0-9]+$') { throw 'Expected a disposable project' }
$trace = Join-Path ([IO.Path]::GetDirectoryName($expected)) 'evidence/picker.txt'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class Picker {
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr w, uint kind);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr w);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr w);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder buf, int size);
  public static string Class(IntPtr w) { var buf = new StringBuilder(256); GetClassName(w,buf,256); return buf.ToString(); }
  public static bool Owned(IntPtr w,IntPtr root,uint pid) {
    uint owner;
    return w!=IntPtr.Zero && GetWindowThreadProcessId(w,out owner)!=0 && owner==pid &&
      GetAncestor(w,2)==root && IsWindowVisible(w) && IsWindowEnabled(w);
  }
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr w, int id);
  [DllImport("user32.dll",CharSet=CharSet.Unicode,EntryPoint="SendMessageW",ExactSpelling=true)]
  static extern IntPtr Write(IntPtr window, uint message, IntPtr size, string text);
  [DllImport("user32.dll",CharSet=CharSet.Unicode,EntryPoint="SendMessageW",ExactSpelling=true)]
  static extern IntPtr Read(IntPtr window, uint message, IntPtr size, StringBuilder text);
  [DllImport("user32.dll",EntryPoint="PostMessageW",ExactSpelling=true)]
  static extern bool Post(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  public static string Text(IntPtr window) {
    var value = new StringBuilder(4096);
    Read(window, 0x000D, (IntPtr)value.Capacity, value);
    return value.ToString();
  }
  public static void Require(IntPtr w,IntPtr root,uint pid,string cls,int id) {
    if(!Owned(root,root,pid) || Class(root)!="#32770" || Text(root)!="Open project" ||
       !Owned(w,root,pid) || GetAncestor(w,1)!=root || GetDlgItem(root,id)!=w || GetDlgCtrlID(w)!=id || Class(w)!=cls)
      throw new InvalidOperationException("Native dialog identity changed");
  }
  public static void Choose(IntPtr root,uint pid,string expected) {
    var edit=GetDlgItem(root,1152);
    var button=GetDlgItem(root,1);
    Require(edit,root,pid,"Edit",1152);
    Require(button,root,pid,"Button",1);
    if(Text(button).Replace("&","")!="Select Folder") throw new InvalidOperationException("Wrong confirmation button");
    // The hosted Shell exposes both controls as generic panes. Use WM_SETTEXT and
    // WM_GETTEXT on the native Folder edit, then BM_CLICK on the native button.
    if(Write(edit,0x000C,IntPtr.Zero,expected)==IntPtr.Zero || Text(edit)!=expected)
      throw new InvalidOperationException("Folder field readback failed");
    System.Threading.Thread.Sleep(250);
    Require(edit,root,pid,"Edit",1152);
    Require(button,root,pid,"Button",1);
    if(Text(edit)!=expected || Text(button).Replace("&","")!="Select Folder")
      throw new InvalidOperationException("Selection changed before confirmation");
    if(!Post(button,0x00F5,IntPtr.Zero,IntPtr.Zero)) throw new InvalidOperationException("Native selection failed");
  }
}
'@
$root = [System.Windows.Automation.AutomationElement]::RootElement
$any = [System.Windows.Automation.Condition]::TrueCondition
$deadline = [DateTime]::UtcNow.AddSeconds(28)
$dialog = $null
while ([DateTime]::UtcNow -lt $deadline) {
  $choices = @($root.FindAll([System.Windows.Automation.TreeScope]::Children,$any) | Where-Object {
    $_.Current.ProcessId -eq $DesktopPID -and $_.Current.ClassName -eq '#32770' -and !$_.Current.IsOffscreen
  })
  if ($choices.Count -gt 1) { throw 'Ambiguous modal dialog' }
  if ($choices.Count -eq 1) { $dialog = $choices[0]; break }
  Start-Sleep -Milliseconds 150
}
if ($null -eq $dialog) { throw 'No native modal' }
$handle = [IntPtr]::new($dialog.Current.NativeWindowHandle)

if ($dialog.Current.Name -ne 'Open project') { throw 'Expected the project picker' }
do {
  Start-Sleep -Milliseconds 150
  $edit = [Picker]::GetDlgItem($handle,1152)
  $button = [Picker]::GetDlgItem($handle,1)
  if ([Picker]::Owned($edit,$handle,$DesktopPID) -and [Picker]::Owned($button,$handle,$DesktopPID)) { break }
  if ([DateTime]::UtcNow -ge $deadline) { throw 'Native Edit:1152 and Button:1 did not become available' }
} while ($true)
"Dialog $($dialog.Current.Name) pid=$DesktopPID edit=$([Picker]::Class($edit)) button=$([Picker]::Text($button))" | Set-Content $trace
[Picker]::Choose($handle,$DesktopPID,$expected)
while ([Picker]::Owned($handle,$handle,$DesktopPID)) {
  if ([DateTime]::UtcNow -ge $deadline) { throw 'The native folder dialog stayed open after selection' }
  Start-Sleep -Milliseconds 100
}
Write-Output '{"nativeDialog":"selected","method":"win32-folder-edit-and-button"}'
