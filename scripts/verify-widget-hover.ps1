param([string]$HostExe = (Join-Path $PSScriptRoot '..\native\dist\BookmarkWall.Host.exe'))
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'WidgetWindowProbe.cs')
[void][WidgetWindowProbe]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
Add-Type -AssemblyName System.Windows.Forms
$original = [System.Windows.Forms.Cursor]::Position
$dir = Join-Path ([IO.Path]::GetTempPath()) ('bw-hover-test-' + [Guid]::NewGuid().ToString('N'))
$process = $null
try {
    [void][IO.Directory]::CreateDirectory($dir)
    $utf8 = [Text.UTF8Encoding]::new($false)
    $settings = @{ widget = @{ enabled = $true; alwaysOnTop = $true; collapsedStyle = 'icon' }; system = @{ hotkey = ''; quickHotkey = ''; widgetHotkey = ''; startAtLogin = $false } }
    $state = @{ version = 1; display = 'collapsed'; collapsedStyle = 'icon'; collapsed = @{ x = 300; y = 250; width = 56; height = 56 }; expanded = @{ x = 300; y = 250; width = 360; height = 520 } }
    [IO.File]::WriteAllText((Join-Path $dir 'settings.json'), ($settings | ConvertTo-Json -Depth 8), $utf8)
    [IO.File]::WriteAllText((Join-Path $dir 'widget-state.json'), ($state | ConvertTo-Json -Depth 8), $utf8)
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = (Resolve-Path -LiteralPath $HostExe).Path
    $start.Arguments = '--startup'
    $start.UseShellExecute = $false
    $start.EnvironmentVariables['BOOKMARKWALL_USER_DATA'] = $dir
    $start.EnvironmentVariables['BOOKMARKWALL_TEST_INSTANCE'] = [Guid]::NewGuid().ToString('N')
    $process = [Diagnostics.Process]::Start($start)
    function Wait-WidgetSize([bool]$Expanded) {
        $deadline = [DateTime]::UtcNow.AddSeconds(8)
        do {
            Start-Sleep -Milliseconds 100
            if ($process.HasExited) { throw 'Test host exited unexpectedly' }
            foreach ($entry in [WidgetWindowProbe]::Find([uint32]$process.Id)) {
                if ($entry -match '书签墙 · 小组件 (-?\d+),(-?\d+),(-?\d+),(-?\d+)$') {
                    $width = [int]$Matches[3] - [int]$Matches[1]
                    if (($Expanded -and $width -gt 200) -or (!$Expanded -and $width -lt 100)) { return }
                }
            }
        } while ([DateTime]::UtcNow -lt $deadline)
        throw "Widget did not reach expanded=$Expanded"
    }
    [void][WidgetWindowProbe]::SetCursorPos(50, 50)
    Wait-WidgetSize $false
    [void][WidgetWindowProbe]::SetCursorPos(325, 275)
    Wait-WidgetSize $true
    [void][WidgetWindowProbe]::SetCursorPos(50, 50)
    Wait-WidgetSize $false
    'PASS: compact -> hover expanded -> leave compact'
}
finally {
    [void][WidgetWindowProbe]::SetCursorPos($original.X, $original.Y)
    if ($process -and !$process.HasExited) { $process.Kill(); $process.WaitForExit() }
    if ($process) { $process.Dispose() }
    if ((Split-Path $dir -Leaf) -like 'bw-hover-test-*' -and (Split-Path $dir -Parent) -eq ([IO.Path]::GetTempPath().TrimEnd('\')) -and (Test-Path -LiteralPath $dir)) {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}
