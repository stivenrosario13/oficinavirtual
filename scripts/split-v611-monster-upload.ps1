$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$base = (Resolve-Path 'outputs/V611_MOVIL_INCREMENTAL_20261127171218531.zip').Path
$output = (Resolve-Path 'outputs').Path
$steps = @(
    @{ File = 'V611_PASO_1_SUBIR_ARCHIVOS.zip'; Phases = @('01_ARCHIVOS_NUEVOS'); Count = 222 },
    @{ File = 'V611_PASO_2_ACTIVAR.zip'; Phases = @('02_ACTIVAR','03_VERSION'); Count = 4 }
)

$source = [IO.Compression.ZipFile]::OpenRead($base)
try {
    foreach ($step in $steps) {
        $destination = Join-Path $output $step.File
        $partial = "$destination.partial"
        if ((Test-Path -LiteralPath $destination) -or (Test-Path -LiteralPath $partial)) {
            throw "Output already exists: $destination"
        }
        $target = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
        try {
            $count = 0
            foreach ($entry in $source.Entries) {
                if ($entry.FullName -notmatch '^([^/]+)/(wwwroot/(?:wwwroot/)?(?:assets/[^/]+|index\.html|version-web\.json))$') { continue }
                if ($Matches[1] -notin $step.Phases) { continue }
                $name = $Matches[2]
                $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
                $input = $entry.Open()
                $outputStream = $copy.Open()
                try { $input.CopyTo($outputStream) } finally { $outputStream.Dispose(); $input.Dispose() }
                $count++
            }
            if ($count -ne $step.Count) { throw "Unexpected file count for $($step.File): $count" }
        } finally { $target.Dispose() }
        Move-Item -LiteralPath $partial -Destination $destination
        Write-Output $destination
    }
} finally { $source.Dispose() }
