# Launch one Windows app for a Rubylight / Sunshine single-app entry, then
# put its main window on the display this stream is showing and maximize it.
#
# Rubylight command (adjust the path):
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\moonlight\launch-single-app.ps1" -Exe "C:\Program Files\Microsoft VS Code\Code.exe"
#
# If the app is already running, the script brings that window forward
# instead of starting a second copy.

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Exe,

    [string]$Arguments = '',

    # Zero-based index into [System.Windows.Forms.Screen]::AllScreens.
    # -1 uses the primary display, which is the one Rubylight streams when
    # the virtual display is primary.
    [int]$DisplayIndex = -1,

    [int]$WaitSeconds = 20
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Exe)) {
    Write-Error "Executable not found: $Exe"
    exit 1
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class DuoWin {
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
"@

$SW_RESTORE = 9
$SW_MAXIMIZE = 3

function Get-TargetScreen {
    $screens = [System.Windows.Forms.Screen]::AllScreens
    if ($DisplayIndex -ge 0 -and $DisplayIndex -lt $screens.Length) {
        return $screens[$DisplayIndex]
    }
    return [System.Windows.Forms.Screen]::PrimaryScreen
}

function Get-AppProcesses {
    $name = [System.IO.Path]::GetFileNameWithoutExtension($Exe)
    return @(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero })
}

function Wait-AppWindow {
    $deadline = (Get-Date).AddSeconds($WaitSeconds)
    do {
        $hit = Get-AppProcesses | Select-Object -First 1
        if ($hit) { return $hit }
        Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $deadline)
    return $null
}

$existing = Get-AppProcesses | Select-Object -First 1
if (-not $existing) {
    $start = @{
        FilePath = $Exe
        PassThru = $true
    }
    if ($Arguments) { $start.ArgumentList = $Arguments }
    Start-Process @start | Out-Null
}

$proc = Wait-AppWindow
if (-not $proc) {
    Write-Error "No main window appeared for $Exe within $WaitSeconds seconds."
    exit 2
}

$hwnd = $proc.MainWindowHandle
if ([DuoWin]::IsIconic($hwnd)) {
    [void][DuoWin]::ShowWindow($hwnd, $SW_RESTORE)
}

$screen = Get-TargetScreen
$area = $screen.WorkingArea
[void][DuoWin]::MoveWindow($hwnd, $area.X, $area.Y, $area.Width, $area.Height, $true)
[void][DuoWin]::ShowWindow($hwnd, $SW_MAXIMIZE)
[void][DuoWin]::SetForegroundWindow($hwnd)

Write-Output ("Focused {0} on {1} ({2}x{3})" -f $proc.ProcessName, $screen.DeviceName, $area.Width, $area.Height)
