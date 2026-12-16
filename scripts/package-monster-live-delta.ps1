param(
    [Parameter(Mandatory = $true)][string]$BaseZip,
    [Parameter(Mandatory = $true)][string]$NextZip,
    [Parameter(Mandatory = $true)][string]$OutputZip
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-ArchiveFiles($archive) {
    $files = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in $archive.Entries) {
        if (!$entry.Name) { continue }
        $name = $entry.FullName
        if ($name -match '(^/|\\|:|(?:^|/)\.\.?(/|$)|//)') { throw "Unsafe archive path: $name" }
        if ($files.ContainsKey($name)) { throw "Repeated archive path: $name" }
        $stream = $entry.Open()
        try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
        finally { $stream.Dispose() }
        $files.Add($name,[pscustomobject]@{ Entry = $entry; SHA256 = $hash })
    }
    return $files
}

function Read-JsonEntry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { return $reader.ReadToEnd() | ConvertFrom-Json }
    finally { $reader.Dispose() }
}

function Write-TextEntry($archive, $path, $text) {
    $entry = $archive.CreateEntry($path)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($text) } finally { $writer.Dispose() }
}

$old = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $BaseZip).Path)
$new = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $NextZip).Path)
$destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputZip)
$partial = "$destination.partial"
if ((Test-Path -LiteralPath $destination) -or (Test-Path -LiteralPath $partial)) { throw 'The output path already exists.' }

try {
    $previous = Get-ArchiveFiles $old
    $next = Get-ArchiveFiles $new
    $publishName = '^wwwroot/(?:wwwroot/)?(?:assets/.+|index\.html|version-web\.json|release-guard\.js|sw\.js|manifest\.webmanifest|favicon\.svg|loto-real-logo[^/]*|(?:documents|templates|vendor)/.+|v[0-9][^/]*\.(?:js|css))$'
    $entryPoint = '^wwwroot/(?:wwwroot/)?(?:index\.html|version-web\.json)$'
    $documentation = '^(?:wwwroot/)?LEEME[^/]*\.txt$'
    $changes = [Collections.Generic.List[object]]::new()
    foreach ($name in $next.Keys | Sort-Object) {
        if ($name -match $documentation) { continue }
        if ($previous.ContainsKey($name) -and $previous[$name].SHA256 -eq $next[$name].SHA256) { continue }
        if ($name -notmatch $publishName) { throw "Requires a server deployment: $name" }
        if ($previous.ContainsKey($name) -and $name -notmatch $entryPoint) {
            throw "Existing asset changed in place: $name. Publish it at a new versioned path and update its references before generating a live delta."
        }
        $phase = if ($name -match '/index\.html$') { '02_ACTIVAR' } elseif ($name -match '/version-web\.json$') { '03_VERSION' } else { '01_ARCHIVOS_NUEVOS' }
        $changes.Add([pscustomobject]@{ Path = $name; Phase = $phase; SHA256 = $next[$name].SHA256 })
    }
    foreach ($name in $previous.Keys) {
        if (!$next.ContainsKey($name) -and $name -notmatch $publishName -and $name -notmatch $documentation) {
            throw "Server file removed from next publication: $name"
        }
    }
    if ($changes.Count -eq 0) { throw 'No files to publish.' }
    $from = Read-JsonEntry $previous['wwwroot/version-web.json'].Entry
    $to = Read-JsonEntry $next['wwwroot/version-web.json'].Entry
    if (!$from.release -or !$to.release -or $from.release -eq $to.release) { throw 'Distinct web release markers are required.' }
    if ($from.apiRelease -ne $to.apiRelease) { throw 'The server release marker changed.' }
    foreach ($root in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $requiredPaths = @(($root+'index.html'), ($root+'version-web.json'))
        foreach ($requiredPath in $requiredPaths) {
            if (!$next.ContainsKey($requiredPath)) { throw "Missing release entry point: $requiredPath" }
        }
        $version = Read-JsonEntry $next[$root+'version-web.json'].Entry
        if ($version.release -ne $to.release) { throw "Mismatched web root release: $root" }
    }

    $zip = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($change in $changes) {
            $file = $zip.CreateEntry("$($change.Phase)/$($change.Path)",[IO.Compression.CompressionLevel]::Optimal)
            $input = $next[$change.Path].Entry.Open()
            $output = $file.Open()
            try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
        }
        Write-TextEntry $zip 'manifest.json' ([pscustomobject]@{ base = $from.release; target = $to.release; files = $changes.ToArray() } | ConvertTo-Json -Depth 5)
        Write-TextEntry $zip 'LEEME.txt' @"
ACTUALIZACION WEB INCREMENTAL
Base requerida: $($from.release)
Version de destino: $($to.release)

El sitio puede seguir iniciado. Extraiga este ZIP localmente.
1. Suba el contenido de 01_ARCHIVOS_NUEVOS conservando las rutas desde la carpeta de publicacion. Espere a que todas las transferencias terminen.
2. Suba el contenido de 02_ACTIVAR para reemplazar los index.html. Si el servidor permite reemplazo mediante renombrado, suba cada index.html con nombre temporal y renombrelo al final.
3. Suba el contenido de 03_VERSION y verifique /version-web.json y la pantalla inicial.

Las carpetas 01, 02 y 03 indican el orden. No las suba como carpetas del sitio.
Conserve archivos anteriores para las sesiones ya abiertas. El paquete no reemplaza el servidor ni elimina archivos.
Si el sitio ya muestra la version de destino, no necesita subir este paquete.
"@
    } finally { $zip.Dispose() }

    $verified = [IO.Compression.ZipFile]::OpenRead($partial)
    try {
        $files = Get-ArchiveFiles $verified
        if ($files.Count -ne $changes.Count + 2) { throw 'Unexpected file count in incremental ZIP.' }
        foreach ($change in $changes) {
            $key = "$($change.Phase)/$($change.Path)"
            if (!$files.ContainsKey($key) -or $files[$key].SHA256 -ne $change.SHA256) { throw "Invalid packaged file: $key" }
        }
    } finally { $verified.Dispose() }
    Move-Item -LiteralPath $partial -Destination $destination
    [pscustomobject]@{ Zip = $destination; Base = $from.release; Release = $to.release; Files = $changes.Count; Bytes = (Get-Item -LiteralPath $destination).Length } | ConvertTo-Json
} finally { $new.Dispose(); $old.Dispose() }
