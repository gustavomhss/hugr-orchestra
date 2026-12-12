param([Parameter(Mandatory=$true)][int]$DesktopPID, [Parameter(Mandatory=$true)][string]$Directory)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$deadline = [DateTime]::UtcNow.AddSeconds(30)
$root = [System.Windows.Automation.AutomationElement]::RootElement
$dialog = $null
while ([DateTime]::UtcNow -lt $deadline -and $null -eq $dialog) {
  $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children,
    [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($window in $windows) {
    if ($window.Current.ProcessId -eq $DesktopPID -and $window.Current.ClassName -eq '#32770') { $dialog = $window; break }
  }
  if ($null -eq $dialog) { Start-Sleep -Milliseconds 200 }
}
if ($null -eq $dialog) { throw 'Owned native folder dialog was not found' }
$edit = $dialog.FindFirst([System.Windows.Automation.TreeScope]::Descendants,
  [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty, '1148'))
if ($null -eq $edit) { throw 'Native folder path field was not found' }
$pattern = $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
$pattern.SetValue($Directory)
$button = $dialog.FindFirst([System.Windows.Automation.TreeScope]::Descendants,
  [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty, '1'))
if ($null -eq $button) { throw 'Native folder confirmation button was not found' }
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Write-Output '{"nativeDialog":"selected"}'
