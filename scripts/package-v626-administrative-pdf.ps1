$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V625-RECEPCION-Y-RETIRO-ADMINISTRATIVO'
$release = 'V626-FORMULARIOS-SELLOS-LEGIBLES'
$output = (Resolve-Path 'outputs').Path
$destinations = @('V626_PASO_1_SUBIR_ARCHIVOS.zip','V626_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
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
function Update-References([string]$value) { $value.Replace('-V625.js','-V626.js').Replace($oldRelease,$release) }

$assets = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V625_PASO_1_SUBIR_ARCHIVOS.zip'))
$activation = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V625_PASO_2_ACTIVAR.zip'))
try {
    $target = [IO.Compression.ZipFile]::Open("$($destinations[0]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        $patched = 0
        foreach ($entry in $assets.Entries) {
            $source = Read-Entry $entry
            if ($entry.Name -match '^(labor-benefits-workflow|administrative-form-data|InstitutionalDocumentDetail)-') {
                $source = ($source | & node scripts/patch-v626-administrative-pdf.cjs $entry.Name) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$source) { throw "Could not patch $($entry.FullName)" }
                $patched++
            }
            Write-Entry $target ($entry.FullName.Replace('-V625.js','-V626.js')) (Update-References $source)
        }
        if ($patched -ne 12) { throw "Expected twelve updated modules across the two web roots, found $patched" }
    } finally { $target.Dispose() }

    $target = [IO.Compression.ZipFile]::Open("$($destinations[1]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
            $index = Read-Entry ($activation.GetEntry($root+'index.html'))
            if (!$index.Contains($oldRelease) -or !$index.Contains('index-V599-UNICO-V625.js')) { throw "Unexpected index in $root" }
            Write-Entry $target ($root+'index.html') (Update-References $index)
            $version = Update-References (Read-Entry ($activation.GetEntry($root+'version-web.json')))
            $version = $version.Replace('"changes": [','"changes": ['+"`n    `"administrative-pdf-readable-aligned-stamps-v626`",")
            Write-Entry $target ($root+'version-web.json') $version
        }
    } finally { $target.Dispose() }
} finally { $assets.Dispose(); $activation.Dispose() }

foreach ($destination in $destinations) {
    Move-Item -LiteralPath "$destination.partial" -Destination $destination
    Write-Output $destination
}
