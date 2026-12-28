$ErrorActionPreference = 'Stop'
$dest = Join-Path $env:LOCALAPPDATA 'Programs\PokerAnalysis'
if ($PSScriptRoot -ne $dest -or !(Test-Path "$dest\PokerAnalysis.exe")) { throw 'Installation inconnue.' }
if (Get-Process PokerAnalysis -ErrorAction SilentlyContinue) { throw 'Fermez Poker Analysis.' }
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in 'Desktop','Programs') {
    $path = Join-Path ([Environment]::GetFolderPath($folder)) 'Poker Analysis.lnk'
    if ((Test-Path $path) -and $shell.CreateShortcut($path).TargetPath -eq "$dest\PokerAnalysis.exe") {
        Remove-Item -LiteralPath $path
    }
}
Remove-Item -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PokerAnalysis'
Remove-Item -LiteralPath $dest -Recurse -Force
