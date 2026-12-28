param([switch]$SansOuverture)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$dest = Join-Path $env:LOCALAPPDATA 'Programs\PokerAnalysis'
if (Get-Process PokerAnalysis -ErrorAction SilentlyContinue) { throw 'Fermez Poker Analysis avant la mise a jour.' }
if (![Environment]::Is64BitOperatingSystem) { throw 'Windows x64 requis.' }

function Installer-Paquet($id) {
    winget install --id $id --exact --source winget --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "Installation impossible : $id" }
}
Write-Host '1/3  Composants Microsoft'
$edge = [Environment]::GetFolderPath('ProgramFilesX86')
if (!(Test-Path "$edge\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe") -and
    !(Test-Path "$env:LOCALAPPDATA\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe")) {
    Installer-Paquet Microsoft.EdgeWebView2Runtime
}
$stage = Join-Path $env:TEMP ('PokerAnalysis-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $stage | Out-Null
$version = '1.0.4443.33'
$zip = Join-Path $stage 'sdk.zip'
$ProgressPreference = 'SilentlyContinue'
Invoke-WebRequest -UseBasicParsing "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $zip
if ((Get-FileHash $zip).Hash -ne 'A570CB0767DB31C525040C4F889AA32CEDBD71FF92D5FC2E0E98B85F9530D44B') { throw 'SDK WebView2 invalide.' }
Expand-Archive $zip -DestinationPath "$stage\sdk"
$lib = "$stage\sdk\lib\net462"
$bin = "$stage\bin"
New-Item -ItemType Directory "$bin\app" -Force | Out-Null
Write-Host 'Python local pour la lecture des chiffres et symboles'
$python = Join-Path $stage 'python.zip'
Invoke-WebRequest -UseBasicParsing 'https://www.python.org/ftp/python/3.13.17/python-3.13.17-embed-amd64.zip' -OutFile $python
if ((Get-FileHash $python).Hash -ne '9E35319BFFEDAB8B36AD44D8F377CB4F1733BCEC257A0B6D04D94F01486DDB38') { throw 'Archive Python invalide.' }
Expand-Archive $python -DestinationPath "$bin\python"
Copy-Item "$PSScriptRoot\lecture.py","$PSScriptRoot\profils.json" "$bin\python"
Copy-Item "$lib\Microsoft.Web.WebView2.Core.dll","$lib\Microsoft.Web.WebView2.WinForms.dll","$stage\sdk\runtimes\win-x64\native\WebView2Loader.dll" $bin
foreach ($item in 'src','web','exemples','app.webmanifest','index.html') {
    Copy-Item -LiteralPath (Join-Path $root $item) -Destination "$bin\app" -Recurse
}
$png = [IO.File]::ReadAllBytes("$root\web\icon-192.png")
$ico = [IO.BinaryWriter]::new([IO.File]::Create("$stage\app.ico"))
$ico.Write([byte[]](0,0,1,0,1,0,192,192,0,0,1,0,32,0))
$ico.Write([int]$png.Length)
$ico.Write([int]22)
$ico.Write($png)
$ico.Close()
Write-Host '2/3  Compilation et test de Poker Analysis'
$framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$refs = @('Foundation','Graphics','Media','Storage','Globalization') | ForEach-Object { "/r:$env:WINDIR\System32\WinMetadata\Windows.$_.winmd" }
& "$framework\csc.exe" /nologo /target:winexe /platform:x64 "/win32icon:$stage\app.ico" "/out:$bin\PokerAnalysis.exe" "/r:$bin\Microsoft.Web.WebView2.Core.dll" "/r:$bin\Microsoft.Web.WebView2.WinForms.dll" /r:System.Runtime.dll /r:System.Threading.Tasks.dll /r:System.Runtime.InteropServices.WindowsRuntime.dll /r:System.Collections.dll /r:System.Web.Extensions.dll "/r:$framework\System.Runtime.WindowsRuntime.dll" $refs "$PSScriptRoot\LectureWindows.cs" "$PSScriptRoot\PokerAnalysis.cs"
if ($LASTEXITCODE -ne 0) { throw 'Compilation impossible.' }
$test = Start-Process "$bin\PokerAnalysis.exe" -ArgumentList '--test' -WindowStyle Hidden -PassThru
if (!$test.WaitForExit(60000) -or $test.ExitCode -ne 0) { throw 'Test de demarrage en echec.' }
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item "$bin\*" $dest -Recurse -Force
Copy-Item "$PSScriptRoot\Desinstaller.ps1" $dest -Force
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in 'Desktop','Programs') {
    $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($folder)) 'Poker Analysis.lnk'))
    $link.TargetPath = "$dest\PokerAnalysis.exe"
    $link.Arguments = ''
    $link.WorkingDirectory = $dest
    $link.IconLocation = "$dest\PokerAnalysis.exe,0"
    $link.WindowStyle = 1
    $link.Save()
}
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PokerAnalysis'
New-Item -Path $key -Force | Out-Null
Set-ItemProperty $key DisplayName 'Poker Analysis'
Set-ItemProperty $key DisplayIcon "$dest\PokerAnalysis.exe"
Set-ItemProperty $key UninstallString ('"' + (Join-Path $PSHOME 'pwsh.exe') + '" -NoProfile -File "' + $dest + '\Desinstaller.ps1"')
if ((Split-Path $stage) -eq $env:TEMP -and (Split-Path $stage -Leaf) -like 'PokerAnalysis-*') {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
Write-Host '3/3  Vision locale'
$ollama = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
if (!(Test-Path $ollama)) {
    $existing = Get-Command ollama.exe -ErrorAction SilentlyContinue
    if ($existing) { $ollama = $existing.Source } else { Installer-Paquet Ollama.Ollama }
}
$env:OLLAMA_HOST = '127.0.0.1:11434'
$api = 'http://127.0.0.1:11434/api'
$modele = 'qwen3-vl:2b-instruct'
if (!(Get-Process ollama -ErrorAction SilentlyContinue)) {
    Start-Process $ollama -ArgumentList 'serve' -WindowStyle Hidden
}
for ($i = 0; $i -lt 15; $i++) {
    try {
        $liste = Invoke-RestMethod "$api/tags" -TimeoutSec 2 -MaximumRedirection 0
        break
    } catch { Start-Sleep 1 }
}
if (!$liste) { throw 'Ollama local indisponible. Relancez Installer.cmd apres le demarrage du service.' }
if ($modele -notin $liste.models.name) {
    & $ollama pull $modele
    if ($LASTEXITCODE -ne 0) { throw 'Modele absent. Relancez Installer.cmd pour reprendre.' }
}
$fiche = Invoke-RestMethod "$api/show" -Method Post -ContentType 'application/json' -MaximumRedirection 0 -TimeoutSec 15 -Body (@{model=$modele} | ConvertTo-Json)
if ('vision' -notin $fiche.capabilities) { throw 'Vision indisponible. Mettez Ollama a jour.' }
Write-Host "Modele verifie : $modele (vision)"
Write-Host 'Poker Analysis est installe sur le Bureau.'
if (!$SansOuverture) { Start-Process "$dest\PokerAnalysis.exe" -WindowStyle Normal }
