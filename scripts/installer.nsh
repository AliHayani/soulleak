; The default "is Soulleak closed?" check starts PowerShell several times, in the installer and again in the
; uninstaller. This picks electron-builder's own tasklist version of the same check, which is much quicker.
!include "getProcessInfo.nsh"
Var pid

!macro customCheckAppRunning
  Var /GLOBAL IsPowerShellAvailable
  StrCpy $IsPowerShellAvailable 1
  !insertmacro _CHECK_APP_RUNNING
!macroend
