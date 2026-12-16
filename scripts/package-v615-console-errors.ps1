$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V614-SELLOS-Y-RETIRO-QR-CHEQUES'
$release = 'V615-SESION-DIRECTORIO-Y-RETIRO-QR'
$output = (Resolve-Path 'outputs').Path
$destinations = @('V615_PASO_1_SUBIR_ARCHIVOS.zip','V615_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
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
function Update-References([string]$value) { $value.Replace('-V614.js','-V615.js').Replace($oldRelease,$release) }

$assets = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V614_CHEQUES_PASO_1_SUBIR_ARCHIVOS.zip'))
$activation = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V614_CHEQUES_PASO_2_ACTIVAR.zip'))
try {
    $target = [IO.Compression.ZipFile]::Open("$($destinations[0]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        $patched = 0
        foreach ($entry in $assets.Entries) {
            $source = Read-Entry $entry
            if ($source.Contains('/api/admin/presence?active=') -or $entry.Name -match '^(TicketCenter|ProfileSettings|labor-benefits-workflow)-') {
                $source = ($source | & node scripts/patch-v615-console-errors.cjs $entry.Name) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$source) { throw "Could not patch $($entry.FullName)" }
                $patched++
            }
            Write-Entry $target ($entry.FullName.Replace('-V614.js','-V615.js')) (Update-References $source)
        }
        if ($patched -ne 20) { throw "Expected 20 updated modules across the two web roots, found $patched" }
    } finally { $target.Dispose() }

    $target = [IO.Compression.ZipFile]::Open("$($destinations[1]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
            $index = Read-Entry ($activation.GetEntry($root+'index.html'))
            if (!$index.Contains($oldRelease) -or !$index.Contains('index-V599-UNICO-V614.js')) { throw "Unexpected index in $root" }
            Write-Entry $target ($root+'index.html') (Update-References $index)
            $version = Update-References (Read-Entry ($activation.GetEntry($root+'version-web.json')))
            $version = $version.Replace('"changes": [','"changes": ['+"`n    `"session-presence-department-catalog-and-check-qr-validation-v615`",")
            Write-Entry $target ($root+'version-web.json') $version
        }
    } finally { $target.Dispose() }
} finally { $assets.Dispose(); $activation.Dispose() }

foreach ($destination in $destinations) {
    Move-Item -LiteralPath "$destination.partial" -Destination $destination
    Write-Output $destination
}
