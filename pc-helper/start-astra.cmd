@echo off
setlocal
cd /d "%~dp0"
for /f "usebackq delims=" %%P in (`powershell.exe -NoProfile -Command "$pkg=Get-AppxPackage -Name OpenAI.Codex; if ($pkg) { Join-Path $pkg.InstallLocation 'app\resources\codex.exe' } else { (Get-Command codex -ErrorAction Stop).Source }"`) do set "ASTRA_CLI=%%P"
if not exist "%ASTRA_CLI%" (
  echo Install Codex and sign in with ChatGPT first.
  if /i not "%~1"=="quiet" pause
  exit /b 1
)
python "%~dp0astra-review.py" "%ASTRA_CLI%"
if errorlevel 1 if /i not "%~1"=="quiet" pause
