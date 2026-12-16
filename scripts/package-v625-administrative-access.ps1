$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V623-CAJA-NOMBRE-ANTES-DEL-QR'
$release = 'V625-RECEPCION-Y-RETIRO-ADMINISTRATIVO'
$output = (Resolve-Path 'outputs').Path
$destinations = @('V625_PASO_1_SUBIR_ARCHIVOS.zip','V625_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($destination in $destinations) {
    if ((Test-Path -LiteralPath $destination) -or (Test-Path -LiteralPath "$destination.partial")) { throw "Already exists: $destination" }
}

function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive,[string]$path,[string]$value) {
    $entry = $archive.CreateEntry($path,[IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-References([string]$value) { $value.Replace('-V623.js','-V625.js').Replace($oldRelease,$release) }

$build = Join-Path $env:TEMP ('board-v625-'+[guid]::NewGuid().ToString('N'))
& node scripts/build-administrative-requests-board.mjs $build V625
if ($LASTEXITCODE -ne 0) { throw 'Could not compile the administrative board' }
$board = [IO.File]::ReadAllText((Join-Path $build 'administrative-requests-board-V588.js'))
$css = [IO.File]::ReadAllText((Resolve-Path 'src/components/vite/administrativeOwnerLookup.css'))
$assets = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V623_PASO_1_SUBIR_ARCHIVOS.zip'))
$activation = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V624_PASO_2_ACTIVAR.zip'))
try {
    $target = [IO.Compression.ZipFile]::Open("$($destinations[0]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        $patched = 0
        foreach ($entry in $assets.Entries) {
            $source = Read-Entry $entry
            if ($entry.Name -match '^(AdministrativeRequests|AdministrativePortal|AdministrativeWorkspace)-' -or ($entry.Name -match '^index-' -and $source.Contains('function pc({section:o,onSelect:h,canWorkshop:S=!1})'))) {
                $source = ($source | & node scripts/patch-v625-administrative-access.cjs $entry.Name) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$source) { throw "Could not patch $($entry.FullName)" }
                $patched++
            }
            if ($entry.Name -match '^administrative-requests-board-.*-V623\.js$') { $source=$board }
            Write-Entry $target ($entry.FullName.Replace('-V623.js','-V625.js')) (Update-References $source)
        }
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) { Write-Entry $target ($root+'assets/administrative-owner-lookup-V625.css') $css }
        if ($patched -ne 28) { throw "Expected 28 updated modules across the two web roots, found $patched" }
    } finally { $target.Dispose() }

    $target = [IO.Compression.ZipFile]::Open("$($destinations[1]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
            $index = Read-Entry ($activation.GetEntry($root+'index.html'))
            if (!$index.Contains('V624-DISENO-SOLICITUDES-ALMACEN') -or !$index.Contains('index-V599-UNICO-V623.js')) { throw "Unexpected index in $root" }
            Write-Entry $target ($root+'index.html') (Update-References $index.Replace('V624-DISENO-SOLICITUDES-ALMACEN',$release).Replace('</head>','<link rel="stylesheet" href="/assets/administrative-owner-lookup-V625.css"></head>'))
            $version = (Update-References (Read-Entry ($activation.GetEntry($root+'version-web.json')))).Replace('V624-DISENO-SOLICITUDES-ALMACEN',$release)
            $version = $version.Replace('"changes": [','"changes": ['+"`n    `"administrative-qr-access-and-reception-lookup-v625`",")
            Write-Entry $target ($root+'version-web.json') $version
        }
    } finally { $target.Dispose() }
} finally { $assets.Dispose(); $activation.Dispose() }

foreach ($destination in $destinations) {
    Move-Item -LiteralPath "$destination.partial" -Destination $destination
    Write-Output $destination
}
