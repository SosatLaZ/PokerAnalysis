@echo off
setlocal
cd /d "%~dp0"
where pwsh.exe >nul 2>nul
if not errorlevel 1 (
  set "PS7=pwsh.exe"
) else (
  set "PS7=%ProgramFiles%\PowerShell\7\pwsh.exe"
  if not exist "%ProgramFiles%\PowerShell\7\pwsh.exe" (
    winget install --id Microsoft.PowerShell --exact --source winget --accept-package-agreements --accept-source-agreements
    if errorlevel 1 goto failed
  )
)
"%PS7%" -NoProfile -File "%~dp0windows\Installer.ps1"
if not errorlevel 1 exit /b 0
:failed
echo Installation interrompue.
pause
exit /b 1
