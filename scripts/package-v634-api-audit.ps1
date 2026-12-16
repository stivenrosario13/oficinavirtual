$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$destination = Join-Path (Resolve-Path 'outputs').Path 'V634_API_AUDITORIA.zip'
if ((Test-Path -LiteralPath $destination) -or (Test-Path -LiteralPath "$destination.partial")) {
    throw "Already exists: $destination"
}
$workspace = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('v634-api-' + [guid]::NewGuid().ToString('N')))
$assemblies = @()
foreach ($version in @('536','554')) {
    $name = "RegistroAgencias.SqlServer.V$version"
    $publish = Join-Path $workspace.FullName $version
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release -o $publish "-p:AssemblyName=$name" -v quiet | Where-Object { $_ -notmatch 'warning ' }
    if ($LASTEXITCODE -ne 0) { throw "Could not publish $name" }
    $currentDeps = Get-Content -LiteralPath (Join-Path $publish "$name.deps.json") -Raw | ConvertFrom-Json
    $baselineDeps = Get-Content -LiteralPath "outputs/_publish_v605_v$version/$name.deps.json" -Raw | ConvertFrom-Json
    $currentLibraries = @($currentDeps.libraries.PSObject.Properties.Name | Where-Object { $_ -notlike 'RegistroAgencias.*' })
    $baselineLibraries = @($baselineDeps.libraries.PSObject.Properties.Name | Where-Object { $_ -notlike 'RegistroAgencias.*' })
    if (Compare-Object $currentLibraries $baselineLibraries) { throw "Unexpected server dependencies for $name" }
    $assemblies += Get-Item -LiteralPath (Join-Path $publish "$name.dll")
}

$archive = [IO.Compression.ZipFile]::Open("$destination.partial", [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($root in @('', 'wwwroot/')) {
        foreach ($assembly in $assemblies) {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $assembly.FullName, ($root + $assembly.Name), [IO.Compression.CompressionLevel]::Optimal)
        }
    }
} finally { $archive.Dispose() }
Move-Item -LiteralPath "$destination.partial" -Destination $destination
Write-Output $destination
