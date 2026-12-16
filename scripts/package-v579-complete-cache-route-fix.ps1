$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = (Get-ChildItem (Join-Path $root 'outputs') -Filter 'V578_DISENO_V575_GRUPOS_FORZADO_*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (!$sourcePath) { throw 'No se encontro el paquete V578 base.' }
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$oldRelease = 'V578-DISENO-V575-GRUPOS-FORZADO-20261123'
$release = 'V579-DISENO-V575-GRUPOS-RUTA-COMPLETA-20261123'
$destination = Join-Path $root "outputs/V579_DISENO_V575_GRUPOS_RUTA_COMPLETA_$stamp.zip"

function Read-TextEntry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-TextEntry($archive, [string]$name, [string]$content) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($content) } finally { $writer.Dispose() }
}

$releaseGuard = @"
(function () {
  "use strict";
  var release = "$release";
  var storageKey = "real-agencias-active-release";
  var sessionKey = "real-agencias-cleaned-" + release;

  function openCurrentRelease() {
    var url = new URL(window.location.href);
    if (url.searchParams.get("_release") !== release) {
      url.searchParams.set("_release", release);
      window.location.replace(url.toString());
      return;
    }
    window.location.reload();
  }

  window.addEventListener("vite:preloadError", function (event) {
    event.preventDefault();
    sessionStorage.removeItem(sessionKey);
    openCurrentRelease();
  });

  try {
    localStorage.setItem(storageKey, release);
    if (sessionStorage.getItem(sessionKey) === "1") return;
    sessionStorage.setItem(sessionKey, "1");
    var cleanup = [];
    if ("caches" in window) {
      cleanup.push(caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (key) { return caches.delete(key); }));
      }));
    }
    if ("serviceWorker" in navigator) {
      cleanup.push(navigator.serviceWorker.getRegistrations().then(function (items) {
        return Promise.all(items.map(function (item) { return item.unregister(); }));
      }));
    }
    Promise.allSettled(cleanup).finally(openCurrentRelease);
  } catch {
    openCurrentRelease();
  }
})();
"@

$instructions = @'
ACTUALIZACION V579 - DISENO V575 CON GRUPOS ASIGNADOS

- Conserva exactamente el diseno visual de V575.
- Muestra arriba: Cuenta y perfil | Permisos | Grupos asignados (0).
- Disponible para todos los departamentos y todos los perfiles.
- No incluye el bloque inferior duplicado.
- Corrige las rutas visibles y las rutas internas de precarga que seguian en V577.
- Fuerza una limpieza de cache una vez por sesion.
- No modifica backend, configuracion, base de datos ni archivos subidos.

Extrae el ZIP sobre la publicacion y confirma los reemplazos. Cierra por
completo Oficina Virtual y abre:
https://realagencias.runasp.net/?_release=V579-DISENO-V575-GRUPOS-RUTA-COMPLETA-20261123
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/|\.(dll|exe)$') { throw "Archivo no permitido: $name" }
        if ($name -match '(^|/)LEEME_ACTUALIZAR_V\d+\.txt$') { continue }
        if ($name -match '/assets/(index|AdminPanel|UsersPermissionsWorkspace)-V578-FORZADO\.js$') { continue }

        if ($name -match '/index\.html$') {
            $content = (Read-TextEntry $entry).Replace($oldRelease, $release).Replace('/assets/index-V578-FORZADO.js', '/assets/index-V579-UNICO.js')
            Write-TextEntry $target $name $content
            continue
        }
        if ($name -match '/release-guard\.js$') {
            Write-TextEntry $target $name $releaseGuard
            continue
        }
        if ($name -match '/version-web\.json$') {
            Write-TextEntry $target $name ((Read-TextEntry $entry).Replace($oldRelease, $release))
            continue
        }

        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }

    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $main = Read-TextEntry ($source.GetEntry($prefix + 'assets/index-V578-FORZADO.js'))
        $main = $main.Replace('AdminPanel-V577.js', 'AdminPanel-V579-UNICO.js')
        $main = $main.Replace('UsersPermissionsWorkspace-V577.js', 'UsersPermissionsWorkspace-V579-UNICO.js')
        $main = $main.Replace('AdminPanel-V578-FORZADO.js', 'AdminPanel-V579-UNICO.js')
        $main = $main.Replace('UsersPermissionsWorkspace-V578-FORZADO.js', 'UsersPermissionsWorkspace-V579-UNICO.js')
        Write-TextEntry $target ($prefix + 'assets/index-V579-UNICO.js') $main

        $admin = Read-TextEntry ($source.GetEntry($prefix + 'assets/AdminPanel-V578-FORZADO.js'))
        $admin = $admin.Replace('UsersPermissionsWorkspace-V577.js', 'UsersPermissionsWorkspace-V579-UNICO.js')
        $admin = $admin.Replace('UsersPermissionsWorkspace-V578-FORZADO.js', 'UsersPermissionsWorkspace-V579-UNICO.js')
        Write-TextEntry $target ($prefix + 'assets/AdminPanel-V579-UNICO.js') $admin

        $workspace = Read-TextEntry ($source.GetEntry($prefix + 'assets/UsersPermissionsWorkspace-V578-FORZADO.js'))
        Write-TextEntry $target ($prefix + 'assets/UsersPermissionsWorkspace-V579-UNICO.js') $workspace
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V579.txt') $instructions
    }
    Write-TextEntry $target 'LEEME_ACTUALIZAR_V579.txt' $instructions
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/|\.(dll|exe)$') { throw 'El ZIP contiene backend, configuracion o datos.' }
    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        foreach ($file in @('index.html', 'release-guard.js', 'assets/index-V579-UNICO.js', 'assets/AdminPanel-V579-UNICO.js', 'assets/UsersPermissionsWorkspace-V579-UNICO.js')) {
            if (!$archive.GetEntry($prefix + $file)) { throw "Falta $prefix$file" }
        }
        $html = Read-TextEntry ($archive.GetEntry($prefix + 'index.html'))
        $guard = Read-TextEntry ($archive.GetEntry($prefix + 'release-guard.js'))
        $main = Read-TextEntry ($archive.GetEntry($prefix + 'assets/index-V579-UNICO.js'))
        $admin = Read-TextEntry ($archive.GetEntry($prefix + 'assets/AdminPanel-V579-UNICO.js'))
        $workspace = Read-TextEntry ($archive.GetEntry($prefix + 'assets/UsersPermissionsWorkspace-V579-UNICO.js'))
        if (!$html.Contains($release) -or !$html.Contains('/assets/index-V579-UNICO.js?v=' + $release)) { throw "HTML incorrecto en $prefix" }
        if (!$guard.Contains('real-agencias-cleaned-') -or !$guard.Contains($release)) { throw "Limpieza de cache incompleta en $prefix" }
        if ($main.Contains('AdminPanel-V577.js') -or $main.Contains('UsersPermissionsWorkspace-V577.js') -or $main.Contains('V578-FORZADO.js')) { throw "Quedaron rutas antiguas en $prefix" }
        if (!$main.Contains('AdminPanel-V579-UNICO.js') -or !$main.Contains('UsersPermissionsWorkspace-V579-UNICO.js')) { throw "Rutas V579 incompletas en $prefix" }
        if (!$admin.Contains('UsersPermissionsWorkspace-V579-UNICO.js')) { throw "Ruta administrativa V579 incompleta en $prefix" }
        if (!$workspace.Contains('["identity","permissions","groups"]')) { throw "Falta la tercera pestana en $prefix" }
        if (!$workspace.Contains('Grupos asignados (${n.groups.length})')) { throw "Falta el contador de grupos en $prefix" }
        if ($workspace.Contains('access-identity-groups') -or $workspace.Contains('Seleccionar grupos (')) { throw "Existe el bloque inferior duplicado en $prefix" }
    }
} finally { $archive.Dispose() }

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    Release = $release
    V575Design = $true
    AllPreloadRoutesUpdated = $true
    GroupsForEveryDepartmentAndProfile = $true
    DuplicateBottomBlock = $false
} | ConvertTo-Json -Depth 3
