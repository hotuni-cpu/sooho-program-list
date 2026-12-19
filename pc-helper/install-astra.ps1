# Per-user registration only. This script does not install or enable browser extensions.
$ErrorActionPreference='Stop'
$dir=Join-Path $env:LOCALAPPDATA 'Sooho\Astra'
$exe=Join-Path $dir 'SoohoAstra.exe'
$hostFile=Join-Path $dir 'com.sooho.astra.json'
$protocol='HKCU:\Software\Classes\sooho-astra'
$native='HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.sooho.astra'
$command='"'+$exe+'" --open "%1"'
if ((Test-Path $protocol) -and ((Get-Item "$protocol\shell\open\command").GetValue('') -ne $command)){throw 'Protocol already used'}
if ((Test-Path $native) -and ((Get-Item $native).GetValue('') -ne $hostFile)){throw 'Host already used'}
New-Item -ItemType Directory -Force -Path $dir | Out-Null
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:$exe" "$PSScriptRoot\AstraLauncher.cs"
if ($LASTEXITCODE -ne 0){throw 'Launcher build failed'}
[IO.File]::WriteAllText((Join-Path $dir 'helper-path.txt'),$PSScriptRoot)
$data=@{name='com.sooho.astra';description='Sooho Astra';path=$exe;type='stdio';allowed_origins=@('chrome-extension://cmjckiodihaajdippbelmliecflhmnmi/')}
[IO.File]::WriteAllText($hostFile,($data | ConvertTo-Json))
foreach($path in @($protocol,"$protocol\shell","$protocol\shell\open","$protocol\shell\open\command",$native)){
    if(!(Test-Path $path)){New-Item -Path $path -Force | Out-Null}
}
Set-Item -Path $protocol -Value 'URL:Sooho Astra'
New-ItemProperty -Path $protocol -Name 'URL Protocol' -PropertyType String -Value '' -Force | Out-Null
Set-Item -Path "$protocol\shell\open\command" -Value $command
Set-Item -Path $native -Value $hostFile
if ((Get-Item "$protocol\shell\open\command").GetValue('') -ne $command -or (Get-Item $native).GetValue('') -ne $hostFile){throw 'Registry verification failed'}
Write-Output "OK $exe"
