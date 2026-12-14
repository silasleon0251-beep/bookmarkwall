!macro customInstall
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "BookmarkWallHost" '"$INSTDIR\resources\host\BookmarkWall.Host.exe" --startup'
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "BookmarkWallHost"
!macroend
