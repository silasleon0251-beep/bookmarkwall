param([string]$HostExe = (Join-Path $PSScriptRoot '..\native\dist\BookmarkWall.Host.exe'), [switch]$Large, [switch]$Scope, [switch]$VerifyScope)
$ErrorActionPreference='Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'WidgetWindowProbe.cs')
[void][WidgetWindowProbe]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$original=[Windows.Forms.Cursor]::Position
$dir=Join-Path ([IO.Path]::GetTempPath()) ('bw-preview-test-'+[Guid]::NewGuid().ToString('N'))
$process=$null
try {
 [void][IO.Directory]::CreateDirectory($dir)
 [void][IO.Directory]::CreateDirectory((Join-Path $dir 'cache\favicons'))
 $utf=[Text.UTF8Encoding]::new($false)
 $settings=@{widget=@{enabled=$true;alwaysOnTop=$true;opacity=1;collapsedStyle='icon';theme='light'};system=@{hotkey='';quickHotkey='';widgetHotkey='';startAtLogin=$false}}
 $state=@{version=1;display='collapsed';collapsedStyle='icon';collapsed=@{x=300;y=250;width=56;height=56};expanded=@{x=300;y=250;width=400;height=420};view='all'}
 if($Large){$state.expanded.width=560;$state.expanded.height=800}
 $names=@('DeepSeek','桌游合集','DeepSeek · 探索','OI Wiki','高校招生服务','豆包','悠兔','小红书')
 $domains=@('deepseek.com','game.example','chat.example','oi-wiki.org','example.cn','doubao.com','example.org','xiaohongshu.com')
 $colors=@('#4766e7','#a56a33','#6858c6','#384c5f','#97445b','#bd7f52','#997947','#db4057')
 $items=@()
 $count=if($Large){30}else{8}
 for($i=0;$i -lt $count;$i++){
   $sample=$i % $names.Count
   $key=('{0:x40}' -f ($i+1))
   $items+=@{key=$key;title=$names[$sample];domain=$domains[$sample];url=('https://'+$domains[$sample]);pinned=($i -lt 3);faviconKey=$key;searchText=$names[$sample];tags=@(1..3 | ForEach-Object { "标签 $($i*3+$_)" })}
   $bmp=[Drawing.Bitmap]::new(48,48);$g=[Drawing.Graphics]::FromImage($bmp)
   $brush=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($colors[$sample]));$font=[Drawing.Font]::new('Segoe UI',20,[Drawing.FontStyle]::Bold)
   $g.FillRectangle($brush,0,0,48,48);$g.DrawString($names[$sample].Substring(0,1),$font,[Drawing.Brushes]::White,7,5)
   $bmp.Save((Join-Path $dir ('cache\favicons\'+$key+'.png')),[Drawing.Imaging.ImageFormat]::Png)
   $font.Dispose();$brush.Dispose();$g.Dispose();$bmp.Dispose()
 }
 $index=@{schemaVersion=1;generatedAt=[DateTime]::UtcNow.ToString('o');items=$items;folders=@(1..25 | ForEach-Object {@{name="文件夹 $_";path=@("文件夹 $_")}})}
 foreach($pair in @(@('settings.json',$settings),@('widget-state.json',$state),@('widget-index.json',$index))){
   [IO.File]::WriteAllText((Join-Path $dir $pair[0]),($pair[1] | ConvertTo-Json -Depth 12),$utf)
 }
 $start=[Diagnostics.ProcessStartInfo]::new((Resolve-Path -LiteralPath $HostExe).Path,'--startup')
 $start.UseShellExecute=$false;$start.EnvironmentVariables['BOOKMARKWALL_USER_DATA']=$dir
 $start.EnvironmentVariables['BOOKMARKWALL_TEST_INSTANCE']=[Guid]::NewGuid().ToString('N')
 $process=[Diagnostics.Process]::Start($start)
 Start-Sleep -Milliseconds 800
 [void][WidgetWindowProbe]::SetCursorPos(325,275)
 $deadline=[DateTime]::UtcNow.AddSeconds(8);$rect=$null
 do{
   Start-Sleep -Milliseconds 150
   foreach($entry in [WidgetWindowProbe]::Find([uint32]$process.Id)){
     if($entry -match '书签墙 · 小组件 (-?\d+),(-?\d+),(-?\d+),(-?\d+)$'){
       $r=@([int]$Matches[1],[int]$Matches[2],[int]$Matches[3],[int]$Matches[4])
       if($r[2]-$r[0] -gt 200){$rect=$r;break}
     }
   }
 }while(!$rect -and [DateTime]::UtcNow -lt $deadline)
 if(!$rect){throw 'Expanded widget not found'}
 Start-Sleep -Milliseconds 500
 if($Scope -or $VerifyScope){
   $entry=[WidgetWindowProbe]::Find([uint32]$process.Id) | Where-Object {$_ -like '＊书签墙 · 小组件 *'} | Select-Object -First 1
   if(!$entry){$entry=[WidgetWindowProbe]::Find([uint32]$process.Id) | Where-Object {$_ -match '书签墙 · 小组件'} | Select-Object -First 1}
   $handle=[IntPtr]::new([long]($entry.Split(' ')[0]))
   $button=[WidgetWindowProbe]::FindChildWithText($handle,'全部范围 ▾')
   if($button -eq [IntPtr]::Zero){throw 'Scope button not found'}
   [void][WidgetWindowProbe]::PostMessage($button,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)
   $deadline=[DateTime]::UtcNow.AddSeconds(5);$rect=$null
   do{
     Start-Sleep -Milliseconds 100
     foreach($entry in [WidgetWindowProbe]::Find([uint32]$process.Id)){
       if($entry -match '筛选范围 (-?\d+),(-?\d+),(-?\d+),(-?\d+)$'){
         $rect=@([int]$Matches[1],[int]$Matches[2],[int]$Matches[3],[int]$Matches[4]);break
       }
     }
   }while(!$rect -and [DateTime]::UtcNow -lt $deadline)
   if(!$rect){throw 'Scope picker not found'}
   Start-Sleep -Milliseconds 300
 }
 $w=$rect[2]-$rect[0];$h=$rect[3]-$rect[1]
 $bitmap=[Drawing.Bitmap]::new($w,$h);$graphics=[Drawing.Graphics]::FromImage($bitmap)
 $graphics.CopyFromScreen($rect[0],$rect[1],0,0,[Drawing.Size]::new($w,$h))
 $output=Join-Path $PSScriptRoot $(if($Scope -or $VerifyScope){'..\docs\prototypes\widget-scope-preview.png'}elseif($Large){'..\docs\prototypes\widget-native-large.png'}else{'..\docs\prototypes\widget-native-preview.png'})
 $bitmap.Save($output,[Drawing.Imaging.ImageFormat]::Png);$graphics.Dispose();$bitmap.Dispose()
 Write-Output "Saved $output ($w x $h)"
 if($VerifyScope){
   $pickerHandle=[IntPtr]::new([long]($entry.Split(' ')[0]))
   $search=[WidgetWindowProbe]::FindChildWithClass($pickerHandle,'WindowsForms10.EDIT')
   if($search -eq [IntPtr]::Zero){throw 'Scope search field not found'}
   [WidgetWindowProbe]::SetText($search,'标签 12')
   Start-Sleep -Milliseconds 150
   [void][WidgetWindowProbe]::PostMessage($search,0x0100,[IntPtr]::new(13),[IntPtr]::Zero)
   $deadline=[DateTime]::UtcNow.AddSeconds(4);$selected=$false
   do{
     Start-Sleep -Milliseconds 100
     $selected=[WidgetWindowProbe]::FindChildWithText($handle,'标签：标签 12 ▾') -ne [IntPtr]::Zero
   }while(!$selected -and [DateTime]::UtcNow -lt $deadline)
   if(!$selected){throw 'Scope search and keyboard selection failed'}
   'PASS: scope search and keyboard selection'
 }
}catch{
 Write-Output (Get-Content (Join-Path $dir 'logs\host.log') -Tail 30 -ErrorAction SilentlyContinue)
 if($process){Write-Output ("Exited: "+$process.HasExited);[WidgetWindowProbe]::Find([uint32]$process.Id)}
 throw
}finally{
 [void][WidgetWindowProbe]::SetCursorPos($original.X,$original.Y)
 if($process -and !$process.HasExited){$process.Kill();$process.WaitForExit()}
 if($process){$process.Dispose()}
 if((Split-Path $dir -Leaf) -like 'bw-preview-test-*' -and (Split-Path $dir -Parent) -eq ([IO.Path]::GetTempPath().TrimEnd('\')) -and (Test-Path -LiteralPath $dir)){Remove-Item -LiteralPath $dir -Recurse -Force}
}
