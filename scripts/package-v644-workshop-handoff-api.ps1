param([ValidatePattern('^V[0-9]+$')][string]$Release = 'V644')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$name = "RegistroAgencias.SqlServer.$Release"
$work = Join-Path $env:TEMP ("$Release-side-by-side-" + [guid]::NewGuid().ToString('N'))
$log = Join-Path $env:TEMP "$Release-publish.log"
& dotnet publish api/RegistroAgencias.Api.csproj -c Release -o $work "-p:AssemblyName=$name" -v quiet *> $log
if ($LASTEXITCODE) { Get-Content $log -Tail 15; throw 'API publish failed.' }
$baseName = 'RegistroAgencias.SqlServer.V554'
$base = (Get-Content "outputs/_publish_v605_v554/$baseName.deps.json" -Raw).Replace($baseName, $name) | ConvertFrom-Json
$current = Get-Content (Join-Path $work "$name.deps.json") -Raw | ConvertFrom-Json
if (Compare-Object $base.libraries.PSObject.Properties.Name $current.libraries.PSObject.Properties.Name) {
    throw 'The API dependencies differ from the published baseline.'
}
$target = Join-Path (Resolve-Path outputs).Path "${Release}_API_LADO_A_LADO.zip"
$temporary = "$target.$([guid]::NewGuid().ToString('N')).partial"
$zip = [IO.Compression.ZipFile]::Open($temporary, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($extension in 'exe', 'dll', 'deps.json', 'runtimeconfig.json') {
        $file = "$name.$extension"
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $work $file), $file, [IO.Compression.CompressionLevel]::Optimal)
    }
} finally { $zip.Dispose() }
[IO.File]::Move($temporary, $target, $true)
Write-Output $target
