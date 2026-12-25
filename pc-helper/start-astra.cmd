@echo off
setlocal
cd /d "%~dp0"
if /i not "%~1"=="quiet" (
  if exist "%LOCALAPPDATA%\Sooho\Astra\helper-path.txt" powershell.exe -NoProfile -Command "[IO.File]::WriteAllText($env:LOCALAPPDATA + '\Sooho\Astra\helper-path.txt', (Get-Location).Path)"
  powershell.exe -NoProfile -Command "foreach ($i in 1..8) { $old = @(Get-NetTCPConnection -LocalPort 47863 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue } | Where-Object { $_.ProcessName -match '^py' }); if ($old.Count -eq 0) { break }; $old | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500 }"
)
for /f "usebackq delims=" %%P in (`powershell.exe -NoProfile -Command "$pkg=Get-AppxPackage -Name OpenAI.Codex; if ($pkg) { Join-Path $pkg.InstallLocation 'app\resources\codex.exe' } else { (Get-Command codex -ErrorAction Stop).Source }"`) do set "ASTRA_CLI=%%P"
if not exist "%ASTRA_CLI%" (
  echo Codex not found. Claude only.
  python "%~dp0astra-review.py"
) else (
  python "%~dp0astra-review.py" "%ASTRA_CLI%"
)
if errorlevel 1 if /i not "%~1"=="quiet" pause
