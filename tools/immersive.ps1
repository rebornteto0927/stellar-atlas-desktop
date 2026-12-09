param(
  [switch]$On,
  [switch]$Off,
  [int]$Watch = 0
)

$ErrorActionPreference = "Stop"
$statePath = Join-Path $env:TEMP "stellar-atlas-immersive.json"

Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class ImmersiveWin {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@

function Get-AppWindow {
  $p = Get-Process -ErrorAction SilentlyContinue |
    Where-Object {
      $_.MainWindowHandle -ne 0 -and
      $_.MainWindowTitle -like "*Stellar Atlas*"
    } |
    Select-Object -First 1
  if ($p) { return $p }
  return $null
}

function Get-Taskbars {
  $list = @()
  foreach ($cls in @("Shell_TrayWnd", "Shell_SecondaryTrayWnd")) {
    $h = [ImmersiveWin]::FindWindow($cls, $null)
    if ($h -ne [IntPtr]::Zero) { $list += $h }
  }
  return $list
}

function Restore-Immersive {
  if (-not (Test-Path -LiteralPath $statePath)) { return }
  try {
    $s = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
    $hwnd = [IntPtr][int64]$s.hwnd
    if ([ImmersiveWin]::IsWindow($hwnd)) {
      [ImmersiveWin]::SetWindowLong($hwnd, -16, [int]$s.style) | Out-Null
      [ImmersiveWin]::SetWindowLong($hwnd, -20, [int]$s.exStyle) | Out-Null
      $w = [int]$s.right - [int]$s.left
      $h = [int]$s.bottom - [int]$s.top
      [ImmersiveWin]::SetWindowPos($hwnd, [IntPtr]::Zero, [int]$s.left, [int]$s.top, $w, $h, 0x0020 -bor 0x0040) | Out-Null
      [ImmersiveWin]::ShowWindow($hwnd, 9) | Out-Null
      [ImmersiveWin]::SetForegroundWindow($hwnd) | Out-Null
    }
    foreach ($tb in @($s.taskbars)) {
      $h = [IntPtr][int64]$tb
      if ($h -ne [IntPtr]::Zero) { [ImmersiveWin]::ShowWindow($h, 1) | Out-Null }
    }
  } catch {
  }
  Remove-Item -LiteralPath $statePath -Force -ErrorAction SilentlyContinue
}

if ($Watch -gt 0) {
  while (Get-Process -Id $Watch -ErrorAction SilentlyContinue) {
    Start-Sleep -Seconds 1
  }
  Restore-Immersive
  exit 0
}

if ($Off) {
  Restore-Immersive
  exit 0
}

if (-not $On) { $On = $true }

if ($On) {
  if (Test-Path -LiteralPath $statePath) {
    # A previous session may have been interrupted.
    Restore-Immersive
  }
  $app = Get-AppWindow
  if (-not $app) { exit 1 }
  $hwnd = $app.MainWindowHandle
  $style = [ImmersiveWin]::GetWindowLong($hwnd, -16)
  $exStyle = [ImmersiveWin]::GetWindowLong($hwnd, -20)
  $rect = New-Object ImmersiveWin+RECT
  [ImmersiveWin]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
  $taskbars = Get-Taskbars
  $state = [ordered]@{
    pid = $app.Id
    hwnd = $hwnd.ToInt64()
    style = $style
    exStyle = $exStyle
    left = $rect.Left
    top = $rect.Top
    right = $rect.Right
    bottom = $rect.Bottom
    taskbars = @($taskbars | ForEach-Object { $_.ToInt64() })
  }
  $state | ConvertTo-Json -Compress | Set-Content -LiteralPath $statePath -Encoding UTF8

  # Borderless popup + visible + clip children.
  $popupStyle = -1845493760
  [ImmersiveWin]::SetWindowLong($hwnd, -16, $popupStyle) | Out-Null
  $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  [ImmersiveWin]::SetWindowPos($hwnd, [IntPtr]::Zero, $screen.Left, $screen.Top, $screen.Width, $screen.Height, 0x0020 -bor 0x0040) | Out-Null
  [ImmersiveWin]::ShowWindow($hwnd, 3) | Out-Null
  [ImmersiveWin]::SetForegroundWindow($hwnd) | Out-Null
  foreach ($tb in $taskbars) {
    [ImmersiveWin]::ShowWindow($tb, 0) | Out-Null
  }

  # Restore the shell automatically if the app is closed while fullscreen.
  Start-Process -FilePath "powershell.exe" -WindowStyle Hidden -ArgumentList @(
    "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden",
    "-File", $PSCommandPath, "-Watch", $app.Id
  ) | Out-Null
}
