param([Parameter(Mandatory)][string]$Baseline)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression.FileSystem

$cecil = Get-ChildItem "$env:USERPROFILE/.nuget/packages/microsoft.net.illink.tasks" -Recurse -Filter Mono.Cecil.dll |
    Where-Object FullName -Match 'tools[\\/]net8\.0' | Select-Object -First 1
if (!$cecil) { throw 'Mono.Cecil from the installed .NET tools is required.' }
[void][Reflection.Assembly]::LoadFrom($cecil.FullName)

$previous = 'RegistroAgencias.SqlServer.V645'
$release = 'RegistroAgencias.SqlServer.V661'
$stage = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("v661-home-summary-" + [guid]::NewGuid().ToString('N')))
$source = Get-Content api/HomeDashboardSummary.cs -Raw
$predicate = [regex]::Match($source, '(?s)OR \(\s*@department<>.*?\);').Value
if (!$predicate) { throw 'The corrected department predicate was not found.' }

$assembly = [Mono.Cecil.AssemblyDefinition]::ReadAssembly((Join-Path $Baseline "$previous.dll"))
try {
    if ($assembly.Name.Name -ne $previous -or $assembly.Name.HasPublicKey) { throw 'Unexpected baseline assembly.' }
    $database = $assembly.MainModule.Types | Where-Object Name -eq 'Database'
    $state = $database.NestedTypes | Where-Object Name -Match '^<HomeSummary>'
    $method = $state.Methods | Where-Object Name -eq 'MoveNext'
    $instruction = @($method.Body.Instructions | Where-Object {
        $_.OpCode.Code -eq [Mono.Cecil.Cil.Code]::Ldstr -and $_.Operand.Contains('DECLARE @visible TABLE')
    })
    if ($instruction.Count -ne 1) { throw 'Expected exactly one HomeSummary SQL literal.' }
    $sql = [string]$instruction[0].Operand
    $broken = [regex]::Match($sql, '(?s)OR \(@department.*?\);').Value
    if (!$broken.EndsWith('s.department_code=@department))))));')) { throw 'Unexpected SQL predicate in the baseline.' }
    $instruction[0].Operand = $sql.Replace($broken, $predicate)
    $assembly.Name.Name = $release
    $assembly.MainModule.Name = "$release.dll"
    $assembly.Write((Join-Path $stage.FullName "$release.dll"))
    $parseBatch = "SET PARSEONLY ON;`nGO`nDECLARE @administrator bit, @groupSupervisor bit, @department nvarchar(100), @canAssign bit, @supportTeam nvarchar(100), @userId nvarchar(100);`n" +
        [string]$instruction[0].Operand + "`nGO`nSET PARSEONLY OFF;`nGO`n"
    [IO.File]::WriteAllText((Join-Path $stage.FullName 'home-summary-validation.sql'), $parseBatch)
} finally { $assembly.Dispose() }

$deps = (Get-Content (Join-Path $Baseline "$previous.deps.json") -Raw).Replace($previous, $release)
[IO.File]::WriteAllText((Join-Path $stage.FullName "$release.deps.json"), $deps)
Copy-Item -LiteralPath (Join-Path $Baseline "$previous.runtimeconfig.json") -Destination (Join-Path $stage.FullName "$release.runtimeconfig.json")
$appHost = [IO.File]::ReadAllBytes((Join-Path $Baseline "$previous.exe"))
$oldEntry = [Text.Encoding]::ASCII.GetBytes("$previous.dll")
$newEntry = [Text.Encoding]::ASCII.GetBytes("$release.dll")
$hostText = [Text.Encoding]::Latin1.GetString($appHost)
$offset = $hostText.IndexOf("$previous.dll", [StringComparison]::Ordinal)
if ($offset -lt 0 -or $oldEntry.Length -ne $newEntry.Length -or
    $offset -ne $hostText.LastIndexOf("$previous.dll", [StringComparison]::Ordinal)) { throw 'Unexpected app host path.' }
[Array]::Copy($newEntry, 0, $appHost, $offset, $newEntry.Length)
[IO.File]::WriteAllBytes((Join-Path $stage.FullName "$release.exe"), $appHost)

$zipPath = Join-Path (Resolve-Path outputs).Path 'V661_API_LADO_A_LADO.zip'
$zip = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($extension in @('exe','dll','deps.json','runtimeconfig.json')) {
        $file = "$release.$extension"
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $stage.FullName $file), $file, [IO.Compression.CompressionLevel]::Optimal)
    }
} finally { $zip.Dispose() }
Write-Output $stage.FullName
Write-Output $zipPath
