$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    zig cc -target x86_64-windows-gnu -O2 -shared -s bass_dsp.c -o bass_dsp.dll
    if ($LASTEXITCODE) { throw 'DSP build failed' }
} finally { Pop-Location }
