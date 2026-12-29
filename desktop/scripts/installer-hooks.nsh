; Bangumi Manager custom NSIS hooks
; Supports silent one-click in-app upgrade relaunch via /BM_RELAUNCH=1
!include "FileFunc.nsh"

!macro customInstall
  ; Preserve user vaults and %APPDATA%\bangumi-manager-desktop untouched
  ${GetParameters} $R0
  ${GetOptions} $R0 "/BM_RELAUNCH=" $R1
  ${If} $R1 == "1"
    Exec '"$INSTDIR\Bangumi-Manager.exe"'
  ${EndIf}
!macroend
