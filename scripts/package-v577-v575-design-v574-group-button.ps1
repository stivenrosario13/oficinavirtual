$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = (Get-ChildItem (Join-Path $root 'outputs') -Filter 'V576_MISMO_DISENO_V575_GRUPOS_ASIGNADOS_*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (!$sourcePath) { throw 'No se encontro el paquete V576 base.' }
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$oldRelease = 'V576-DISENO-V575-GRUPOS-TODAS-RUTAS-20261123'
$release = 'V577-DISENO-V575-BOTON-GRUPOS-V574-20261123'
$destination = Join-Path $root "outputs/V577_DISENO_V575_BOTON_GRUPOS_V574_$stamp.zip"

function Read-TextEntry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-TextEntry($archive, [string]$name, [string]$content) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($content) } finally { $writer.Dispose() }
}
function Add-GroupCount([string]$content) {
    $old = '"Grupos asignados"'
    $new = '`Grupos asignados (${n.groups.length})`'
    if (!$content.Contains($old)) {
        if ($content.Contains('Grupos asignados (${n.groups.length})')) { return $content }
        throw 'No se encontro la etiqueta de Grupos asignados.'
    }
    return $content.Replace($old, $new)
}

$instructions = @'
ACTUALIZACION V577 - DISENO V575 CON BOTON DE GRUPOS V574

- Conserva exactamente el diseno visual de V575.
- Usa arriba el boton de V574: Grupos asignados (0).
- El contador cambia segun los grupos seleccionados.
- No incluye el bloque inferior duplicado.
- Refuerza todas las rutas antiguas del modulo.
- No modifica backend, configuracion, base de datos ni archivos subidos.

Extrae el ZIP sobre la publicacion y confirma los reemplazos. Cierra por
completo Oficina Virtual y abre:
https://realagencias.runasp.net/?_release=V577
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/|\.(dll|exe)$') { throw "Archivo no permitido: $name" }
        if ($name -match '(^|/)LEEME_ACTUALIZAR_V\d+\.txt$') { continue }

        if ($name -match '/index\.html$') {
            $content = (Read-TextEntry $entry).Replace($oldRelease, $release).Replace('/assets/index-V576.js', '/assets/index-V577.js')
            Write-TextEntry $target $name $content
            continue
        }
        if ($name -match '/release-guard\.js$' -or $name -match '/version-web\.json$') {
            Write-TextEntry $target $name ((Read-TextEntry $entry).Replace($oldRelease, $release))
            continue
        }
        if ($name -match '/assets/UsersPermissionsWorkspace-[^/]+\.js$') {
            Write-TextEntry $target $name (Add-GroupCount (Read-TextEntry $entry))
            continue
        }

        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }

    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $main = Read-TextEntry ($source.GetEntry($prefix + 'assets/index-V576.js'))
        $main = $main.Replace('assets/AdminPanel-V576.js', 'assets/AdminPanel-V577.js')
        $main = $main.Replace('assets/UsersPermissionsWorkspace-V576.js', 'assets/UsersPermissionsWorkspace-V577.js')
        $main = $main.Replace('./AdminPanel-V576.js', './AdminPanel-V577.js')
        $main = $main.Replace('./UsersPermissionsWorkspace-V576.js', './UsersPermissionsWorkspace-V577.js')
        Write-TextEntry $target ($prefix + 'assets/index-V577.js') $main

        $admin = Read-TextEntry ($source.GetEntry($prefix + 'assets/AdminPanel-V576.js'))
        $admin = $admin.Replace('./UsersPermissionsWorkspace-V576.js', './UsersPermissionsWorkspace-V577.js')
        Write-TextEntry $target ($prefix + 'assets/AdminPanel-V577.js') $admin

        $workspace = Add-GroupCount (Read-TextEntry ($source.GetEntry($prefix + 'assets/UsersPermissionsWorkspace-V576.js')))
        Write-TextEntry $target ($prefix + 'assets/UsersPermissionsWorkspace-V577.js') $workspace
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V577.txt') $instructions
    }
    Write-TextEntry $target 'LEEME_ACTUALIZAR_V577.txt' $instructions
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/|\.(dll|exe)$') { throw 'El ZIP contiene backend, configuracion o datos.' }
    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        foreach ($file in @('index.html', 'assets/index-V577.js', 'assets/AdminPanel-V577.js', 'assets/UsersPermissionsWorkspace-V577.js')) {
            if (!$archive.GetEntry($prefix + $file)) { throw "Falta $prefix$file" }
        }
        $html = Read-TextEntry ($archive.GetEntry($prefix + 'index.html'))
        $main = Read-TextEntry ($archive.GetEntry($prefix + 'assets/index-V577.js'))
        if (!$html.Contains($release) -or !$html.Contains('/assets/index-V577.js?v=' + $release)) { throw "HTML incorrecto en $prefix" }
        if (!$main.Contains('import("./AdminPanel-V577.js') -or !$main.Contains('import("./UsersPermissionsWorkspace-V577.js')) { throw "Ruta V577 incompleta en $prefix" }

        $workspaces = @($archive.Entries | Where-Object { $_.FullName -like ($prefix + 'assets/UsersPermissionsWorkspace-*.js') })
        foreach ($workspaceEntry in $workspaces) {
            $workspace = Read-TextEntry $workspaceEntry
            if (!$workspace.Contains('Grupos asignados (${n.groups.length})')) { throw "Falta el boton con contador en $($workspaceEntry.FullName)" }
            if (!$workspace.Contains('["identity","permissions","groups"]')) { throw "Falta la tercera pestana en $($workspaceEntry.FullName)" }
            if ($workspace.Contains('access-identity-groups') -or $workspace.Contains('Seleccionar grupos (')) { throw "Existe el bloque inferior en $($workspaceEntry.FullName)" }
        }
    }
} finally { $archive.Dispose() }

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    Release = $release
    V575Design = $true
    V574GroupButtonWithCounter = $true
    DuplicateBottomBlock = $false
} | ConvertTo-Json -Depth 3
