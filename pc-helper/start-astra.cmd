@echo off
setlocal
cd /d "%~dp0"
if /i not "%~1"=="quiet" (
  powershell.exe -NoProfile -Command "Get-NetTCPConnection -LocalPort 47863 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Get-CimInstance Win32_Process -Filter ('ProcessId=' + $_.OwningProcess) } | Where-Object { $_.CommandLine -match 'astra-review' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Start-Sleep -Milliseconds 800 }"
  if exist "%LOCALAPPDATA%\Sooho\Astra\helper-path.txt" powershell.exe -NoProfile -Command "[IO.File]::WriteAllText($env:LOCALAPPDATA + '\Sooho\Astra\helper-path.txt', (Get-Location).Path)"
)
for /f "usebackq delims=" %%P in (`powershell.exe -NoProfile -Command "$pkg=Get-AppxPackage -Name OpenAI.Codex; if ($pkg) { Join-Path $pkg.InstallLocation 'app\resources\codex.exe' } else { (Get-Command codex -ErrorAction Stop).Source }"`) do set "ASTRA_CLI=%%P"
if not exist "%ASTRA_CLI%" (
  echo Codex not found. Claude only.
  python "%~dp0astra-review.py"
) else (
  python "%~dp0astra-review.py" "%ASTRA_CLI%"
)
if errorlevel 1 if /i not "%~1"=="quiet" pause
