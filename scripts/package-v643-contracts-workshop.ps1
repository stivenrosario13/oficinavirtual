$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V642-ALMACEN-AGENCIAS-NUEVAS'
$release = 'V643-CONTRATOS-TALLER-REVISADOS'
$output = (Resolve-Path 'outputs').Path
$template = (Resolve-Path 'public/plantilla-agencias-nuevas.xlsx').Path
$roots = @('wwwroot/', 'wwwroot/wwwroot/')
$targets = @('V643_PASO_1_SUBIR_ARCHIVOS.zip', 'V643_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($target in $targets) {
    if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.partial")) { throw "Already exists: $target" }
}
function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive, [string]$path, [string]$value) {
    $entry = $archive.CreateEntry($path, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-References([string]$value) { $value.Replace('-V642.js', '-V643.js').Replace($oldRelease, $release) }
function New-Archive($sourceName, $target, [scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$target.partial", [IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V642_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source, $archive)
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.Name -eq 'administrative-intake-v641.css') {
            Write-Entry $archive ($entry.FullName.Replace('v641.css', 'v643.css')) ([IO.File]::ReadAllText((Resolve-Path 'src/components/vite/administrativeIntake.css')))
            continue
        }
        if ($entry.Name -notlike '*-V642.js') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -like 'WorkshopBoard-*-V642.js' -or $entry.Name -like 'AdministrativeRequests-*-V642.js') {
            $content = ($content | & node scripts/patch-v643-contracts-workshop.cjs $entry.Name) -join [Environment]::NewLine
            if (!$content -or $LASTEXITCODE -ne 0) { throw "Could not update $($entry.FullName)" }
            $patched++
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($patched -ne (4 * $roots.Count)) { throw "Expected four updated modules per web root, found $patched" }
    foreach ($root in $roots) {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $template, ($root+'plantilla-agencias-nuevas.xlsx'))
    }
}

New-Archive 'V642_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source, $archive)
    foreach ($root in $roots) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html'))).Replace('administrative-intake-v641.css','administrative-intake-v643.css')
        if (!$index.Contains('index-V599-UNICO-V643.js')) { throw "Unexpected index in $root" }
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('contracts-workshop-reviewed-V643') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
