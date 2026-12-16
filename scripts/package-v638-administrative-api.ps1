$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$name = 'RegistroAgencias.SqlServer.V554'
$target = Join-Path (Resolve-Path 'outputs').Path 'V638_API_V554.zip'
if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.partial")) { throw "Already exists: $target" }
$publish = Join-Path ([IO.Path]::GetTempPath()) ('v638-administrative-api-' + [guid]::NewGuid().ToString('N'))
& dotnet publish api/RegistroAgencias.Api.csproj -c Release -o $publish "-p:AssemblyName=$name" -v quiet | Where-Object { $_ -notmatch 'warning ' }
if ($LASTEXITCODE -ne 0) { throw 'Administrative API build failed.' }
$current = Get-Content -LiteralPath (Join-Path $publish "$name.deps.json") -Raw | ConvertFrom-Json
$baseline = Get-Content -LiteralPath "outputs/_publish_v605_v554/$name.deps.json" -Raw | ConvertFrom-Json
if (Compare-Object $current.libraries.PSObject.Properties.Name $baseline.libraries.PSObject.Properties.Name) {
    throw 'Backend dependencies differ from the deployed V554 package.'
}
$archive = [IO.Compression.ZipFile]::Open("$target.partial", [IO.Compression.ZipArchiveMode]::Create)
try {
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $publish "$name.dll"), "$name.dll", [IO.Compression.CompressionLevel]::Optimal)
} finally { $archive.Dispose() }
Move-Item -LiteralPath "$target.partial" -Destination $target
Write-Output $target
