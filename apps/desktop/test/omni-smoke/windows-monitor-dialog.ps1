param(
  [Parameter(Mandatory = $true)][int]$OwnerPid,
  [Parameter(Mandatory = $true)][string]$OwnerBirth,
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$Button,
  [Parameter(Mandatory = $true)][string]$Expected,
  [Parameter(Mandatory = $true)][string]$Image
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime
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
    [DllImport("user32")] private static extern bool IsChild(IntPtr parent, IntPtr child);
    [DllImport("user32")] private static extern IntPtr WindowFromPoint(WinPoint point);
    [DllImport("user32", SetLastError = true)] private static extern bool SetCursorPos(int x, int y);
    [DllImport("user32", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr handle, StringBuilder text, int size);
    [DllImport("user32", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr handle, StringBuilder name, int size);
    [DllImport("user32", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern IntPtr SendText(IntPtr handle, uint message, IntPtr wParam, StringBuilder data, uint flags, uint milliseconds, out IntPtr result);
    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput { public int dx, dy; public uint data, flags, time; public UIntPtr extra; }
    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion { [FieldOffset(0)] public MouseInput mouse; }
    [StructLayout(LayoutKind.Sequential)]
    private struct Input { public uint type; public InputUnion value; }
    [StructLayout(LayoutKind.Sequential)]
    private struct WinPoint { public int x, y; }
    [DllImport("user32", SetLastError = true)] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("kernel32")] private static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
    [DllImport("kernel32")] private static extern bool GetProcessTimes(IntPtr process, out FILETIME created, out FILETIME exit, out FILETIME kernel, out FILETIME user);
    [DllImport("kernel32")] private static extern bool CloseHandle(IntPtr handle);

    public struct Rect { public int Left, Top, Right, Bottom; }

    public static uint Process(IntPtr handle) {
        uint owner;
        GetWindowThreadProcessId(handle, out owner);
        return owner;
    }
    public static bool IsOwnedBy(IntPtr handle, uint process) {
        return Process(handle) == process;
    }
    public static bool IsOwnedModal(IntPtr handle, uint process) {
        return OwnerProcess(handle) == process;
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
    public static bool Click(IntPtr button, IntPtr modal, uint process, string ownerBirth, string label) {
        if (Process(button) != process || GetAncestor(button, 2) != modal || GetForegroundWindow() != modal ||
            !IsWindowVisible(button) || !IsWindowEnabled(button) || Class(button) != "Button" || Text(button) != label) return false;
        if (Birth(process).ToString() != ownerBirth) return false;
        Rect bounds = Bounds(button);
        int x = bounds.Left + (bounds.Right - bounds.Left) / 2;
        int y = bounds.Top + (bounds.Bottom - bounds.Top) / 2;
        if (!SetCursorPos(x, y)) return false;
        IntPtr hit = WindowFromPoint(new WinPoint { x = x, y = y });
        if ((hit != button && !IsChild(button, hit)) || Process(hit) != process || GetAncestor(hit, 2) != modal) return false;
        if (Birth(process).ToString() != ownerBirth || GetForegroundWindow() != modal || Text(button) != label) return false;
        var inputs = new[] {
            new Input { type = 0, value = new InputUnion { mouse = new MouseInput { flags = 0x0002 } } },
            new Input { type = 0, value = new InputUnion { mouse = new MouseInput { flags = 0x0004 } } },
        };
        return SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(Input))) == (uint)inputs.Length;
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
}
'@

$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Storage.FileAccessMode, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapPixelFormat, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapAlphaMode, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]

function Wait-WinRT($operation, [Type]$resultType) {
  $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  if (!$method) { throw "Windows OCR asynchronous bridge is unavailable" }
  return $method.MakeGenericMethod($resultType).Invoke($null, @($operation)).GetAwaiter().GetResult()
}

function Read-WindowsOcr([string]$Path) {
  $language = [Windows.Globalization.Language]::new('en-US')
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
  if (!$engine -or $engine.RecognizerLanguage.LanguageTag -ne 'en-US') { throw "Windows en-US OCR is unavailable" }
  $ocrPath = [IO.Path]::ChangeExtension($Path, '.ocr.png')
  $source = [System.Drawing.Bitmap]::new($Path)
  $scaled = [System.Drawing.Bitmap]::new(($source.Width * 2), ($source.Height * 2))
  $graphics = [System.Drawing.Graphics]::FromImage($scaled)
  try {
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.DrawImage($source, [System.Drawing.Rectangle]::new(0, 0, $scaled.Width, $scaled.Height))
    $scaled.Save($ocrPath, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $graphics.Dispose()
    $scaled.Dispose()
    $source.Dispose()
  }
  $file = Wait-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ocrPath)) ([Windows.Storage.StorageFile])
  $stream = Wait-WinRT ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  try {
    $decoder = Wait-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-WinRT ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
      [Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
      $result = Wait-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
      return ($result.Lines | ForEach-Object { $_.Text }) -join "`n"
    } finally {
      $bitmap.Dispose()
    }
  } finally {
    $stream.Dispose()
  }
}

function Normalize-Ocr([string]$Value) {
  return [regex]::Replace([regex]::Replace($Value.Normalize([Text.NormalizationForm]::FormKC), '\s+', ' ').Trim(), '\s*:\s*', ':')
}

$statement = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Expected)) | ConvertFrom-Json
$ownerBirth = [MonitorWindows]::Birth([uint32]$OwnerPid)
if (!$ownerBirth -or $ownerBirth.ToString() -cne $OwnerBirth) { throw "The packaged dialog owner no longer has its captured Windows creation time" }
$required = @($statement.text | ForEach-Object { Normalize-Ocr $_ })
if ($statement.memberPid) {
  $birth = [MonitorWindows]::Birth([uint32]$statement.memberPid)
  # CIM dates have microsecond precision. The dialog itself must contain the complete native FILETIME.
  if (!$birth -or [Math]::Floor([decimal]$birth / 10) -ne [Math]::Floor([decimal]$statement.cimBirth / 10)) {
    throw "The selected process no longer has its captured Windows creation time"
  }
  $memberIdentityPattern = '(?<![0-9])' + [regex]::Escape([string]$statement.memberPid) + '[^\p{L}\p{N}]{1,3}' + [regex]::Escape([string]$birth) + '(?![0-9])'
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
    if ([MonitorWindows]::GetForegroundWindow() -ne $handle) { [void][MonitorWindows]::SetForegroundWindow($handle) }
    if ([MonitorWindows]::GetForegroundWindow() -ne $handle) { throw "The owned native dialog could not be brought to the foreground" }
    # DirectUIHWND owns the rendered statement, so approval is bound to Windows OCR of this owned screenshot.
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
      $detail = Read-WindowsOcr $Image
    } catch { throw "The owned native dialog screenshot or Windows OCR failed: " + $_.Exception.Message }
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
    $normalizedDetail = Normalize-Ocr $detail
    $missing = @($required | Where-Object { !$_ -or $normalizedDetail.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -lt 0 })
    if ($statement.memberPid) {
      $memberLines = @($detail -split "`r?`n" | Where-Object { [regex]::IsMatch($_, $memberIdentityPattern) })
      if ($memberLines.Count -ne 1) { $missing += "Member PID and creation time: $($statement.memberPid):$birth" }
    }
    if ($statement.generation) {
      $generationPattern = '(?<![A-Za-z0-9])Generation:\s*"?([0-9]+|[Il])"?(?![A-Za-z0-9])'
      $generationMatch = [regex]::Match($normalizedDetail, $generationPattern, [Text.RegularExpressions.RegexOptions]::IgnoreCase)
      $observedGeneration = $generationMatch.Groups[1].Value.Replace('I', '1').Replace('i', '1').Replace('l', '1').Replace('L', '1')
      if (!$generationMatch.Success -or $observedGeneration -cne [string]$statement.generation) {
        $missing += "Generation: " + $statement.generation
      }
    }
    if ($statement.targetUUID) {
      $targetLine = @($detail -split "`r?`n" | Where-Object {
        [regex]::IsMatch((Normalize-Ocr $_), '(?i)(?:^|\s)Target:')
      } | Select-Object -First 1)[0]
      $targetMatch = [regex]::Match([string]$targetLine,
        '(?i)(?<![0-9a-z])([0-9a-fOIl]{8}-[0-9a-fOIl]{4}-[0-9a-fOIl]{4}-[0-9a-fOIl]{4}-[0-9a-fOIl]{12})(?![0-9a-z])')
      $observedTarget = $targetMatch.Groups[1].Value.ToLowerInvariant().Replace('o', '0').Replace('i', '1').Replace('l', '1')
      if (!$targetMatch.Success -or $observedTarget -cne ([string]$statement.targetUUID).ToLowerInvariant()) {
        $missing += "Target UUID: " + $statement.targetUUID
      }
    }
    if ($statement.archiveName) {
      $archiveLine = @($detail -split "`r?`n" | Where-Object {
        [regex]::IsMatch((Normalize-Ocr $_), [regex]::Escape('Pinned artifact installer'), [Text.RegularExpressions.RegexOptions]::IgnoreCase)
      } | Select-Object -First 1)[0]
      $archiveNamePattern = [regex]::Escape([string]$statement.archiveName).Replace('1_', '[1Il]_')
      if (!$archiveLine -or ![regex]::IsMatch([string]$archiveLine, '(?<![A-Za-z0-9_.-])' + $archiveNamePattern + '(?![A-Za-z0-9_.-])', [Text.RegularExpressions.RegexOptions]::IgnoreCase)) {
        $missing += "Archive filename: " + $statement.archiveName
      }
    }
    if ($statement.archiveUUID) {
      $idLine = @($detail -split "`r?`n" | Where-Object {
        [regex]::IsMatch($_, '(?i)^\s*ID\s*[^0-9a-z\r\n]{1,3}\s*"?[0-9a-fOIl]{8}-[0-9a-fOIl]{4}-[0-9a-fOIl]{4}-[0-9a-fOIl]{4}-[0-9a-fOIl]{12}')
      } | Select-Object -First 1)[0]
      $idMatch = [regex]::Match([string]$idLine,
        '(?i)^\s*ID\s*[^0-9a-z\r\n]{1,3}\s*"?([0-9a-fOIl]{8}-[0-9a-fOIl]{4}-[0-9a-fOIl]{4}-[0-9a-fOIl]{4}-[0-9a-fOIl]{12})(?![0-9a-z-])')
      $observedID = $idMatch.Groups[1].Value.ToLowerInvariant().Replace('o', '0').Replace('i', '1').Replace('l', '1')
      if (!$idMatch.Success -or $observedID -cne ([string]$statement.archiveUUID).ToLowerInvariant()) {
        $missing += "Archive ID: " + $statement.archiveUUID
      }
    }
    if ($missing.Count -ne 0 -or $target -eq [IntPtr]::Zero) {
      $inventory = ConvertTo-Json -InputObject @($controls) -Compress
      throw "The native dialog did not expose the bound statement and decision button. Missing: $missing. OCR: $detail. Child controls: $inventory"
    }
    if ([MonitorWindows]::GetForegroundWindow() -ne $handle) { [void][MonitorWindows]::SetForegroundWindow($handle) }
    if ([MonitorWindows]::Title($handle) -cne $Title -or ![MonitorWindows]::IsOwnedBy($handle, [uint32]$OwnerPid) -or
        ![MonitorWindows]::IsOwnedModal($handle, [uint32]$OwnerPid) -or
        ![MonitorWindows]::Click($target, $handle, [uint32]$OwnerPid, $OwnerBirth, $Button)) {
      throw "The exact foreground owned button did not receive a hit-tested native input click"
    }
    $closed = $false
    $closeDeadline = [DateTime]::UtcNow.AddSeconds(5)
    do {
      $closed = !([MonitorWindows]::ForProcess($OwnerPid) | Where-Object { [MonitorWindows]::Title($_) -ceq $Title -and [MonitorWindows]::IsWindowVisible($_) })
      if (!$closed) { Start-Sleep -Milliseconds 100 }
    } while (!$closed -and [DateTime]::UtcNow -lt $closeDeadline)
    if (!$closed) { throw "The owned confirmation did not close after authentic native input" }
    [PSCustomObject]@{ invoked = $true; title = $Title; decision = $Button; owner = $OwnerPid; detail = $detail; control = $Button; ocrImage = [IO.Path]::GetFileName([IO.Path]::ChangeExtension($Image, '.ocr.png')) } |
      ConvertTo-Json -Compress
    exit 0
  }
  Start-Sleep -Milliseconds 200
} while ([DateTime]::UtcNow -lt $deadline)

$inventory = ConvertTo-Json -InputObject @($observed) -Compress
throw "Timed out waiting for the owned native dialog: $Title. Packaged process windows: $inventory"
