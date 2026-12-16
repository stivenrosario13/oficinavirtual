$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$version = 'V624'
$base = (Resolve-Path 'outputs/V623_PASO_2_ACTIVAR.zip').Path
$output = (Resolve-Path 'outputs').Path
$previous = 'V623-CAJA-NOMBRE-ANTES-DEL-QR'
$release = 'V624-DISENO-SOLICITUDES-ALMACEN'
$asset = "assets/portal-request-board-layout-$version.css"
$css = [IO.File]::ReadAllText((Resolve-Path 'src/portal-request-board-layout.css'))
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
            if (!$index.Contains($oldMeta) -or !$index.Contains('index-V599-UNICO-V623.js') -or !$index.Contains('</head>')) {
                throw "Unexpected V623 index in $root"
            }
            $index = $index.Replace($oldMeta,('<meta name="app-release" content="'+$release+'"'))
            $index = $index.Replace('</head>',('<link rel="stylesheet" href="/'+$asset+'">'+"`n</head>"))
            Write-Entry $activation ($root+'index.html') $index

            $metadata = Read-Entry ($source.GetEntry($root+'version-web.json'))
            if (($metadata | ConvertFrom-Json).release -ne $previous) { throw "Unexpected version marker in $root" }
            $metadata = $metadata.Replace($previous,$release)
            $metadata = $metadata.Replace('"changes": [','"changes": ['+"`n    `"request-board-layout-and-single-heading-$version`",")
            Write-Entry $activation ($root+'version-web.json') $metadata
        }
    } finally { $activation.Dispose() }
} finally { $source.Dispose() }

foreach ($destination in $destinations) {
    Move-Item -LiteralPath "$destination.partial" -Destination $destination
    Write-Output $destination
}
