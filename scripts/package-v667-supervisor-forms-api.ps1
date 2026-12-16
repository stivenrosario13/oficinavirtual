param([Parameter(Mandatory)][string]$Baseline)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression.FileSystem

$cecil = Get-ChildItem "$env:USERPROFILE/.nuget/packages/microsoft.net.illink.tasks" -Recurse -Filter Mono.Cecil.dll |
    Where-Object FullName -Match 'tools[\\/]net8\.0' | Select-Object -First 1
if (!$cecil) { throw 'Mono.Cecil from the installed .NET tools is required.' }
[void][Reflection.Assembly]::LoadFrom($cecil.FullName)

$previous = 'RegistroAgencias.SqlServer.V666'
$release = 'RegistroAgencias.SqlServer.V667'
$stage = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("v667-supervisor-forms-" + [guid]::NewGuid().ToString('N')))
$assembly = [Mono.Cecil.AssemblyDefinition]::ReadAssembly((Join-Path $Baseline "$previous.dll"))
try {
    if ($assembly.Name.Name -ne $previous -or $assembly.Name.HasPublicKey) { throw 'Unexpected baseline assembly.' }
    $file = $assembly.MainModule.GetType('InstitutionalFile')
    $actor = $assembly.MainModule.GetType('DocumentActor')
    $sameUser = $file.Methods | Where-Object Name -eq 'SameUser'
    $getRole = $actor.Methods | Where-Object Name -eq 'get_Role'
    $getId = $actor.Methods | Where-Object Name -eq 'get_Id'
    $getRequest = $file.Methods | Where-Object Name -eq 'get_AdministrativeRequest'
    $getOwner = $file.Methods | Where-Object Name -eq 'get_OwnerUserName'
    $equal = $file.Methods | Where-Object HasBody | ForEach-Object { $_.Body.Instructions } |
        Where-Object { $_.Operand -is [Mono.Cecil.MethodReference] -and $_.Operand.FullName -eq 'System.Boolean System.String::op_Equality(System.String,System.String)' } |
        Select-Object -First 1 -ExpandProperty Operand
    if (!$sameUser -or !$getRole -or !$getId -or !$getRequest -or !$getOwner -or !$equal) {
        throw 'Could not resolve the existing institutional document authorization types.'
    }

    # Preserve the deployed API and apply the same owner check as InstitutionalFile.cs.
    $op = [Mono.Cecil.Cil.OpCodes]
    foreach ($name in @('Accessible','AccessibleForChanges')) {
        $method = $file.Methods | Where-Object Name -eq $name
        if (!$method -or $method.Parameters[0].ParameterType.Name -ne 'DocumentActor' -or $method.Body.HasExceptionHandlers) {
            throw "Unexpected signature for $name."
        }
        $il = $method.Body.GetILProcessor()
        $start = $method.Body.Instructions[0]
        foreach ($instruction in @(
            $il.Create($op::Ldarg_1)
            $il.Create($op::Callvirt,$getRole)
            $il.Create($op::Ldstr,'GroupAdministrator')
            $il.Create($op::Call,$equal)
            $il.Create($op::Brfalse,$start)
            $il.Create($op::Ldarg_0)
            $il.Create($op::Call,$getRequest)
            $il.Create($op::Brfalse,$start)
            $il.Create($op::Ldarg_0)
            $il.Create($op::Call,$getOwner)
            $il.Create($op::Ldarg_1)
            $il.Create($op::Callvirt,$getId)
            $il.Create($op::Call,$sameUser)
            $il.Create($op::Brtrue,$start)
            $il.Create($op::Ldc_I4_0)
            $il.Create($op::Ret)
        )) { $il.InsertBefore($start,$instruction) }
    }
    $assembly.Name.Name = $release
    $assembly.MainModule.Name = "$release.dll"
    $assembly.Write((Join-Path $stage.FullName "$release.dll"))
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

$zipPath = Join-Path (Resolve-Path outputs).Path 'V667_API_LADO_A_LADO.zip'
$zip = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($extension in @('exe','dll','deps.json','runtimeconfig.json')) {
        $file = "$release.$extension"
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $stage.FullName $file), $file, [IO.Compression.CompressionLevel]::Optimal)
    }
} finally { $zip.Dispose() }
Write-Output $stage.FullName
Write-Output $zipPath
