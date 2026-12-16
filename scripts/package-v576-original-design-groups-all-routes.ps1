$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = (Get-ChildItem (Join-Path $root 'outputs') -Filter 'V572_GRUPOS_TODOS_PERFILES_RUTA_LIMPIA_*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (!$sourcePath) { throw 'No se encontro la base visual V572.' }
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$oldRelease = 'V572-GRUPOS-TODOS-PERFILES-RUTA-LIMPIA-20261123'
$release = 'V576-DISENO-V575-GRUPOS-TODAS-RUTAS-20261123'
$destination = Join-Path $root "outputs/V576_MISMO_DISENO_V575_GRUPOS_ASIGNADOS_$stamp.zip"

function Read-TextEntry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-TextEntry($archive, [string]$name, [string]$content) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($content) } finally { $writer.Dispose() }
}

$instructions = @'
ACTUALIZACION V576 - MISMO DISENO V575 CON GRUPOS ASIGNADOS

- Conserva exactamente los recursos visuales originales de V575.
- Muestra arriba: Cuenta y perfil | Permisos | Grupos asignados.
- No muestra el bloque inferior duplicado.
- Refuerza todas las rutas antiguas del modulo para impedir que vuelva a
  aparecer el formulario de solamente dos pestanas.
- No incluye backend, configuracion, base de datos ni archivos subidos.

Extrae el ZIP sobre la publicacion y confirma los reemplazos. Despues cierra
completamente Oficina Virtual y abre:
https://realagencias.runasp.net/?_release=V576
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -notmatch '^wwwroot/(?:wwwroot/)?') { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw "Archivo protegido encontrado: $name" }
        if ($name -match '\.(?:dll|exe|deps\.json|runtimeconfig\.json)$' -or $name -match '/LEEME_ACTUALIZAR_V\d+\.txt$') { continue }
        if ($name -match '/assets/index-V572\.js$' -or $name -match '/assets/AdminPanel-V572\.js$') { continue }

        if ($name -match '/index\.html$') {
            $content = Read-TextEntry $entry
            $content = $content.Replace($oldRelease, $release)
            $content = $content.Replace('/assets/index-V572.js', '/assets/index-V576.js?v=' + $release)
            Write-TextEntry $target $name $content
            continue
        }
        if ($name -match '/release-guard\.js$') {
            $content = Read-TextEntry $entry
            $content = [regex]::Replace($content, 'var release = document\.querySelector\([^\r\n]+', 'var release = document.querySelector(''meta[name="app-release"]'')?.getAttribute("content") || "' + $release + '";')
            $content = $content.Replace('if (window.localStorage.getItem(storageKey) === release) return;', "if (window.localStorage.getItem(storageKey) === release) {`n      reloadWithRelease();`n      return;`n    }")
            Write-TextEntry $target $name $content
            continue
        }
        if ($name -match '/version-web\.json$') {
            $content = Read-TextEntry $entry
            $content = [regex]::Replace($content, '"release"\s*:\s*"[^"]+"', '"release": "' + $release + '"', 1)
            Write-TextEntry $target $name $content
            continue
        }
        if ($name -match '/assets/UsersPermissionsWorkspace-[^/]+\.js$') {
            $prefix = $name.Substring(0, $name.IndexOf('assets/'))
            $canonical = Read-TextEntry ($source.GetEntry($prefix + 'assets/UsersPermissionsWorkspace-V572.js'))
            Write-TextEntry $target $name $canonical
            continue
        }

        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }

    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $main = Read-TextEntry ($source.GetEntry($prefix + 'assets/index-V572.js'))
        $main = $main.Replace('assets/AdminPanel-V572.js', 'assets/AdminPanel-V576.js')
        $main = $main.Replace('assets/UsersPermissionsWorkspace-V572.js', 'assets/UsersPermissionsWorkspace-V576.js')
        $main = $main.Replace('./AdminPanel-V572.js', './AdminPanel-V576.js')
        $main = $main.Replace('./UsersPermissionsWorkspace-V572.js', './UsersPermissionsWorkspace-V576.js')
        Write-TextEntry $target ($prefix + 'assets/index-V576.js') $main

        $admin = Read-TextEntry ($source.GetEntry($prefix + 'assets/AdminPanel-V572.js'))
        $admin = $admin.Replace('./UsersPermissionsWorkspace-V572.js', './UsersPermissionsWorkspace-V576.js')
        Write-TextEntry $target ($prefix + 'assets/AdminPanel-V576.js') $admin

        $workspace = Read-TextEntry ($source.GetEntry($prefix + 'assets/UsersPermissionsWorkspace-V572.js'))
        Write-TextEntry $target ($prefix + 'assets/UsersPermissionsWorkspace-V576.js') $workspace
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V576.txt') $instructions
    }
    Write-TextEntry $target 'LEEME_ACTUALIZAR_V576.txt' $instructions
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/|\.(dll|exe)$') { throw 'El ZIP contiene backend, configuracion o datos.' }
    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        foreach ($file in @('index.html', 'release-guard.js', 'assets/index-V576.js', 'assets/AdminPanel-V576.js', 'assets/UsersPermissionsWorkspace-V576.js')) {
            if (!$archive.GetEntry($prefix + $file)) { throw "Falta $prefix$file" }
        }
        $html = Read-TextEntry ($archive.GetEntry($prefix + 'index.html'))
        $main = Read-TextEntry ($archive.GetEntry($prefix + 'assets/index-V576.js'))
        if (!$html.Contains($release) -or !$html.Contains('/assets/index-V576.js?v=' + $release)) { throw "HTML incorrecto en $prefix" }
        if (!$main.Contains('import("./AdminPanel-V576.js') -or !$main.Contains('import("./UsersPermissionsWorkspace-V576.js')) { throw "Ruta V576 incompleta en $prefix" }

        $workspaces = @($archive.Entries | Where-Object { $_.FullName -like ($prefix + 'assets/UsersPermissionsWorkspace-*.js') })
        if ($workspaces.Count -lt 5) { throw "No se reforzaron todas las rutas de usuarios en $prefix" }
        foreach ($workspaceEntry in $workspaces) {
            $workspace = Read-TextEntry $workspaceEntry
            if (!$workspace.Contains('["identity","permissions","groups"]')) { throw "Falta Grupos asignados en $($workspaceEntry.FullName)" }
            if ($workspace.Contains('access-identity-groups') -or $workspace.Contains('Seleccionar grupos (')) { throw "Bloque inferior duplicado en $($workspaceEntry.FullName)" }
        }
    }
} finally { $archive.Dispose() }

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    Release = $release
    OriginalV575Design = $true
    WorkspaceRoutesReinforced = $true
    TopGroupTab = $true
    DuplicateBottomBlock = $false
} | ConvertTo-Json -Depth 3
