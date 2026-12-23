; The shared Windows check (10 22H2 or later, no server editions), from recon-core.
!include "${PROJECT_DIR}\src\main\core\system-check\system-check.nsh"
!macro preInit
  !insertmacro reconSystemCheck
!macroend
