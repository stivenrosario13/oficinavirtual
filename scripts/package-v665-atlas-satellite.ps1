$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V663-INICIO-MODERNIZADO'
$release = 'V665-ATLAS-SATELITAL'
$output = (Resolve-Path 'outputs').Path
$roots = @('wwwroot/', 'wwwroot/wwwroot/')
$targets = @('V665_PASO_1_SUBIR_ARCHIVOS.zip', 'V665_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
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
function Update-References([string]$value) { $value.Replace('-V663.js', '-V665.js').Replace($oldRelease, $release) }
function New-Archive($sourceName, $target, [scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$target.partial", [IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V663_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source, $archive)
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.FullName -notmatch '/assets/[^/]+-V663\.js$') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -like 'AdminPanel-*-V663.js') {
            $content = ($content | & node scripts/patch-v664-evidence-atlas.cjs) -join [Environment]::NewLine
            if (!$content -or $LASTEXITCODE -ne 0) { throw "Could not update $($entry.FullName)" }
            $patched++
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($patched -ne (5 * $roots.Count)) { throw "Expected five updated web modules per web root, found $patched" }
    foreach ($root in $roots) {
        Write-Entry $archive ($root+'assets/evidence-atlas-v665.css') ([IO.File]::ReadAllText((Resolve-Path 'src/components/vite/evidenceAtlasMap.css')))
    }
}

New-Archive 'V663_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source, $archive)
    foreach ($root in $roots) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V665.js')) { throw "Unexpected index in $root" }
        $index=$index.Replace('</head>','<link rel="stylesheet" href="/assets/evidence-atlas-v665.css"></head>')
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('evidence-atlas-satellite-layer-V665') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}














