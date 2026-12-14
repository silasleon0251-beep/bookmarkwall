param(
  [string]$HostName = 'BookmarkWall.Host',
  [string]$ElectronName = '书签墙'
)

function Get-PrivateWorkingSetMb {
  param([string]$Name)
  $items = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -eq $Name -or $_.Name -like "$Name#*" }
  $total = 0
  foreach ($item in $items) { $total += [double]$item.WorkingSetPrivate }
  return [math]::Round($total / 1MB, 1)
}

$hostMb = Get-PrivateWorkingSetMb $HostName
$electronMb = Get-PrivateWorkingSetMb $ElectronName
$electronCount = @(Get-Process -Name $ElectronName -ErrorAction SilentlyContinue).Count
$hostCount = @(Get-Process -Name $HostName -ErrorAction SilentlyContinue).Count

"| 项目 | 实测 |"
"|---|---:|"
"| 宿主进程数 | $hostCount |"
"| 宿主专用工作集 | $hostMb MB |"
"| Electron 进程数 | $electronCount |"
"| Electron 专用工作集 | $electronMb MB |"
""
"验收参考：收起 <= 25 MB，展开 <= 45 MB，快捷面板打开 <= 55 MB，关闭主窗口后 Electron 进程数 = 0。"
