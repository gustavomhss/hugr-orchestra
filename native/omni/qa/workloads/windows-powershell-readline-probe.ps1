# Appended to the unchanged startup command only in the ARM64 scratch diagnostic.
# Delegate to the loaded command and preserve its original result, as VS Code does.
$global:OmniQaOriginalReadLine = $function:PSConsoleHostReadLine
$global:OmniQaReadLineSeen = $false
$global:OmniQaReadLineTrace = $env:HUGR_QA_PSREADLINE_TRACE
function global:Enable-OmniQaCommandTrace {
    $global:OmniQaCommandTrace = $global:OmniQaReadLineTrace + '.command'
    $mode = $env:HUGR_QA_PS_TRACE_MODE
    if (-not $mode) { $mode = 'both' }
    if ($mode -notin @('both', 'lookup', 'breakpoint')) { throw 'Unknown QA trace mode' }
    $clock = [System.Diagnostics.Stopwatch]::StartNew()
    [System.IO.File]::WriteAllText($global:OmniQaCommandTrace + '.timing', ('setup-start {0}' -f $mode) + [char]10)
    [System.IO.File]::WriteAllText($global:OmniQaCommandTrace, 'armed' + [char]10)
    if ($mode -ne 'breakpoint') {
        if ($null -ne $ExecutionContext.InvokeCommand.PreCommandLookupAction) { throw 'Existing command lookup handler' }
        $ExecutionContext.InvokeCommand.PreCommandLookupAction = {
            param($sender, $eventArgs)
            if ($eventArgs.CommandName -ceq 'Write-Output') {
                [System.IO.File]::AppendAllText($global:OmniQaCommandTrace, 'lookup' + [char]10)
            }
        }
    }
    if ($mode -ne 'lookup') {
        $null = Set-PSBreakpoint -Command 'Write-Output' -Action {
            [System.IO.File]::AppendAllText($global:OmniQaCommandTrace, 'dispatch' + [char]10)
        }
    }
    [System.IO.File]::AppendAllText($global:OmniQaCommandTrace + '.timing', ('setup-ms {0}' -f $clock.ElapsedMilliseconds) + [char]10)
}
if ((Get-Module -Name PSReadLine) -and $global:OmniQaOriginalReadLine) {
    function global:PSConsoleHostReadLine {
        if ($global:OmniQaReadLineSeen) {
            $global:OmniQaOriginalReadLine.Invoke()
            return
        }
        $global:OmniQaReadLineSeen = $true
        [System.IO.File]::AppendAllText($global:OmniQaReadLineTrace, 'OMNI_QA_PSREADLINE entered' + [char]10)
        $lines = $global:OmniQaOriginalReadLine.Invoke()
        $length = -1
        $same = $false
        if ($lines.Count -eq 1 -and $lines[0].PSObject.BaseObject -is [string]) {
            $line = [string] $lines[0]
            $length = $line.Length
            $same = [string]::Equals($line, 'Write-Output (''QA'' + (40+2))', [StringComparison]::Ordinal)
        }
        $marker = 'OMNI_QA_PSREADLINE returned length={0} equal={1}' -f $length, $same
        [System.IO.File]::AppendAllText($global:OmniQaReadLineTrace, $marker + [char]10)
        if ($same) { Enable-OmniQaCommandTrace }
        $lines
    }
    [System.IO.File]::WriteAllText($global:OmniQaReadLineTrace, 'OMNI_QA_PSREADLINE armed' + [char]10)
} else {
    [System.IO.File]::WriteAllText($global:OmniQaReadLineTrace, 'OMNI_QA_PSREADLINE unavailable' + [char]10)
}
