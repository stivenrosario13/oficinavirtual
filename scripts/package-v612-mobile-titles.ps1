param([switch]$Desktop)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$version = if ($Desktop) { 'V613' } else { 'V612' }
$baseVersion = if ($Desktop) { 'V612' } else { 'V611' }
$base = (Resolve-Path "outputs/${baseVersion}_PASO_2_ACTIVAR.zip").Path
$output = (Resolve-Path 'outputs').Path
$previous = if ($Desktop) { 'V612-MOVIL-TITULOS-CENTRADOS' } else { 'V611-MOVIL-NAVEGACION-INFERIOR' }
$release = if ($Desktop) { 'V613-TITULOS-CENTRADOS-MOVIL-Y-ESCRITORIO' } else { 'V612-MOVIL-TITULOS-CENTRADOS' }
$asset = "assets/portal-mobile-page-titles-$version.css"
$css = Get-Content -Raw -LiteralPath 'src/portal-mobile-page-titles.css'
$destinations = @("${version}_PASO_1_SUBIR_ESTILOS.zip","${version}_PASO_2_ACTIVAR.zip") | ForEach-Object { Join-Path $output $_ }
foreach ($destination in $destinations) {
    if ((Test-Path -LiteralPath $destination) -or (Test-Path -LiteralPath "$destination.partial")) { throw "Already exists: $destination" }
}

function Write-Entry($archive,[string]$path,[string]$value) {
    $entry = $archive.CreateEntry($path,[IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}

$source = [IO.Compression.ZipFile]::OpenRead($base)
try {
    $files = [IO.Compression.ZipFile]::Open("$($destinations[0]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) { Write-Entry $files ($root+$asset) $css }
    } finally { $files.Dispose() }

    $activation = [IO.Compression.ZipFile]::Open("$($destinations[1]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
            $index = Read-Entry ($source.GetEntry($root+'index.html'))
            $oldMeta = '<meta name="app-release" content="'+$previous+'"'
            if (!$index.Contains($oldMeta) -or !$index.Contains('index-V599-UNICO-V611.js') -or !$index.Contains('</head>')) {
                throw "Unexpected V611 index in $root"
            }
            $index = $index.Replace($oldMeta,('<meta name="app-release" content="'+$release+'"'))
            if ($Desktop) {
                if (!$index.Contains('assets/portal-mobile-page-titles-V612.css')) { throw "Missing V612 stylesheet in $root" }
                $index = $index.Replace('assets/portal-mobile-page-titles-V612.css',$asset)
            } else {
                $index = $index.Replace('</head>',('<link rel="stylesheet" href="/'+$asset+'">'+"`n</head>"))
            }
            Write-Entry $activation ($root+'index.html') $index

            $metadata = Read-Entry ($source.GetEntry($root+'version-web.json'))
            if (($metadata | ConvertFrom-Json).release -ne $previous) { throw "Unexpected version marker in $root" }
            $metadata = $metadata.Replace($previous,$release)
            $metadata = $metadata.Replace('"changes": [','"changes": ['+"`n    `"centered-page-titles-without-header-duplicate-$version`",")
            Write-Entry $activation ($root+'version-web.json') $metadata
        }
    } finally { $activation.Dispose() }
} finally { $source.Dispose() }

foreach ($destination in $destinations) {
    Move-Item -LiteralPath "$destination.partial" -Destination $destination
    Write-Output $destination
}
