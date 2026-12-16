$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V655-REPORTES-TEMA-Y-DETALLE'
$release = 'V656-HALLAZGOS-CERRADOS'
$output = (Resolve-Path 'outputs').Path
$roots = @('wwwroot/', 'wwwroot/wwwroot/')
$targets = @('V656_PASO_1_SUBIR_ARCHIVOS.zip', 'V656_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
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
function Update-References([string]$value) { $value.Replace('-V655.js', '-V656.js').Replace($oldRelease, $release) }
function New-Archive($sourceName, $target, [scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$target.partial", [IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V655_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source, $archive)
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.Name -notlike '*-V655.js') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -like 'ExecutiveReports-*-V655.js') {
            $content = ($content | & node scripts/patch-v656-executive.cjs) -join [Environment]::NewLine
            if (!$content -or $LASTEXITCODE -ne 0) { throw "Could not update $($entry.FullName)" }
            $patched++
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($patched -ne ($roots.Count)) { throw "Expected one updated web module per web root, found $patched" }
    foreach ($root in $roots) {
        Write-Entry $archive ($root+'v520-targeted-enhancements-v656.js') ([IO.File]::ReadAllText((Resolve-Path 'public/v520-targeted-enhancements.js')))
        Write-Entry $archive ($root+'assets/executive-reports-v656.css') ([IO.File]::ReadAllText((Resolve-Path 'src/components/vite/executiveFindingsDisclosure.css')) + [Environment]::NewLine + [IO.File]::ReadAllText((Resolve-Path 'src/components/vite/executiveAreaTheme.css')))
    }
}

New-Archive 'V655_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source, $archive)
    foreach ($root in $roots) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V656.js')) { throw "Unexpected index in $root" }
        $index=$index.Replace('/assets/executive-reports-v655.css','/assets/executive-reports-v656.css').Replace('/v520-targeted-enhancements.js?','/v520-targeted-enhancements-v656.js?')
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('legacy-executive-findings-expand-on-demand-V656') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}






