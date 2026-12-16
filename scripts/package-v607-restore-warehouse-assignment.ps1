$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item 'outputs/V606_SELLOS_INSTITUCIONALES_INCIDENTES_20261126180015566.zip'
$previous = 'V606-SELLOS-INSTITUCIONALES-INCIDENTES-20261126'
$release = 'V607-RESTAURAR-ASIGNACION-ALMACEN'
$destination = Join-Path $base.DirectoryName ('V607_RESTAURAR_ASIGNACION_ALMACEN_{0}.zip' -f (Get-Date -Format yyyyMMddHHmmssfff))
$originalHelpers = 'const le=a=>a.trim().toLocaleLowerCase("es"),Oe=a=>a.trim().toLocaleUpperCase("es");'
$assignmentStart = 'function ua(a,r,C){'

$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$target = [IO.Compression.ZipFile]::Open("$destination.partial", [IO.Compression.ZipArchiveMode]::Create)
try {
    $patched = 0
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        $name = $entry.FullName.Replace('-V606.js','-V607.js')
        $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open()
        $output = $copy.Open()
        try {
            if ($entry.Name -match '\.(js|html|json)$') {
                $reader = [IO.StreamReader]::new($input)
                $value = $reader.ReadToEnd().Replace($previous,$release).Replace('-V606.js','-V607.js')
                if ($entry.Name -match '^InstitutionalDocumentDetail-.*\.js$') {
                    if ($value.Contains($originalHelpers) -or [regex]::Matches($value,[regex]::Escape($assignmentStart)).Count -ne 1) {
                        throw "Unexpected allocation module: $name"
                    }
                    $value = $value.Replace($assignmentStart,$originalHelpers+$assignmentStart)
                    $patched++
                }
                if ($entry.Name -eq 'version-web.json') {
                    $value = $value.Replace('"changes": [','"changes": [' + "`n    `"restore-original-warehouse-assignment-helpers-v607`",")
                }
                $writer = [IO.StreamWriter]::new($output,[Text.UTF8Encoding]::new($false),1024,$true)
                try { $writer.Write($value) } finally { $writer.Dispose(); $reader.Dispose() }
            } else {
                $input.CopyTo($output)
            }
        } finally { $output.Dispose(); $input.Dispose() }
    }
    if ($patched -ne 4) { throw "Expected 4 patched modules; found $patched." }
    $readme = $target.CreateEntry('LEEME_ACTUALIZAR_V607.txt')
    $writer = [IO.StreamWriter]::new($readme.Open())
    try { $writer.Write('Actualizar sobre V606 conservando web.config. Restaura la asignacion de equipos y seriales. Servidor, datos y flujo QR se conservan.') } finally { $writer.Dispose() }
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath "$destination.partial" -Destination $destination
$hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt","$hash  $([IO.Path]::GetFileName($destination))`r`n")
Write-Output $destination
