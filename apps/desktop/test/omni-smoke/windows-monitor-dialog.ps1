param(
  [Parameter(Mandatory = $true)][int]$OwnerPid,
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$Button,
  [Parameter(Mandatory = $true)][string]$Detail,
  [Parameter(Mandatory = $true)][string]$Image
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
$desktop = [System.Windows.Automation.AutomationElement]::RootElement
$owner = [System.Windows.Automation.PropertyCondition]::new(
  [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $OwnerPid)
$deadline = [DateTime]::UtcNow.AddSeconds(15)

do {
  $windows = $desktop.FindAll([System.Windows.Automation.TreeScope]::Children, $owner)
  foreach ($window in $windows) {
    if ($window.Current.Name -cne $Title) { continue }
    if ($window.Current.ClassName -ne "#32770" -or $window.Current.IsOffscreen) {
      throw "Found the title in a non-visible or non-native window"
    }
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

throw "Timed out waiting for the owned native dialog: $Title"
