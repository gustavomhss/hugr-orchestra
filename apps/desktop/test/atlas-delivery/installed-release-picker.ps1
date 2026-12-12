param([Parameter(Mandatory=$true)][int]$DesktopPID, [Parameter(Mandatory=$true)][string]$Directory)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

if ($DesktopPID -le 0 -or ![IO.Path]::IsPathFullyQualified($Directory) -or ![IO.Directory]::Exists($Directory)) {
  throw 'Expected an existing absolute project directory and a valid Desktop PID'
}
$expected = [IO.Path]::GetFullPath($Directory).TrimEnd([IO.Path]::DirectorySeparatorChar)
if ($expected.Length -lt 3) { throw 'Refuse a filesystem root as the project directory' }

$root = [System.Windows.Automation.AutomationElement]::RootElement
$children = [System.Windows.Automation.TreeScope]::Children
$descendants = [System.Windows.Automation.TreeScope]::Descendants
$any = [System.Windows.Automation.Condition]::TrueCondition
$type = [System.Windows.Automation.AutomationElement]::ControlTypeProperty
$editType = [System.Windows.Automation.PropertyCondition]::new($type, [System.Windows.Automation.ControlType]::Edit)
$buttonType = [System.Windows.Automation.PropertyCondition]::new($type, [System.Windows.Automation.ControlType]::Button)
$deadline = [DateTime]::UtcNow.AddSeconds(30)
$stage = 'dialog'
while ([DateTime]::UtcNow -lt $deadline) {
  Start-Sleep -Milliseconds 200
  $dialogs = @($root.FindAll($children, $any) | Where-Object {
    $_.Current.ProcessId -eq $DesktopPID -and $_.Current.ClassName -eq '#32770' -and !$_.Current.IsOffscreen
  })
  if ($dialogs.Count -gt 1) { throw 'More than one owned native dialog' }
  if ($dialogs.Count -eq 0) { continue }
  $dialog = $dialogs[0]

  # Shell dialogs can create the edit after the modal appears. 1148 can be the
  # combo box around the actual edit. Exclude the search box and address bar.
  $stage = 'folder field'
  $fields = @($dialog.FindAll($descendants, $editType) | Where-Object {
    if ($_.Current.ProcessId -ne $DesktopPID -or !$_.Current.IsEnabled -or $_.Current.IsOffscreen) { return $false }
    if ($_.Current.Name -match '^Folder\s*:?$' -or $_.Current.AutomationId -in @('1152', '1148')) { return $true }
    $ancestor = [System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($_)
    while ($null -ne $ancestor -and $ancestor.Current.ClassName -ne '#32770') {
      if ($ancestor.Current.AutomationId -in @('FileNameControlHost', '1148')) { return $true }
      $ancestor = [System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($ancestor)
    }
    return $false
  })
  if ($fields.Count -gt 1) { throw 'Multiple candidate native folder fields' }
  if ($fields.Count -eq 0) { continue }
  $field = $fields[0]
  $value = $null
  if (!$field.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$value) -or $value.Current.IsReadOnly) { continue }

  $stage = 'folder confirmation button'
  $buttons = @($dialog.FindAll($descendants, $buttonType) | Where-Object {
    $_.Current.ProcessId -eq $DesktopPID -and !$_.Current.IsOffscreen -and
      ($_.Current.AutomationId -eq '1' -or $_.Current.Name -eq 'Select Folder')
  })
  if ($buttons.Count -gt 1) { throw 'Multiple native confirmation buttons' }
  if ($buttons.Count -eq 0) { continue }
  $button = $buttons[0]
  if ($field.Current.IsKeyboardFocusable) { $field.SetFocus() }
  $value.SetValue($expected)
  while (!$button.Current.IsEnabled -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 100 }
  if (!$button.Current.IsEnabled) { throw 'Native folder confirmation button remained disabled' }
  if ($dialog.Current.ProcessId -ne $DesktopPID -or $button.Current.ProcessId -ne $DesktopPID -or
      ![string]::Equals($value.Current.Value, $expected, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Native dialog ownership or folder path changed before selection'
  }
  $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  Write-Output '{"nativeDialog":"selected"}'
  exit 0
}
throw "Native folder picker timed out while waiting for $stage"
