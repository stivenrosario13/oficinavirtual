$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = Join-Path $root 'outputs/V568_GRUPOS_OPCIONALES_Y_BANDEJA_TICKETS_SIN_CAMBIAR_DISENO_20261123172234.zip'
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$destination = Join-Path $root "outputs/V569_RECARGA_GRUPOS_Y_BANDEJA_TICKETS_SIN_CAMBIAR_DISENO_$stamp.zip"
$publishRoots = @{}
$release = 'V569-RECARGA-GRUPOS-Y-BANDEJA-TICKETS-20261123'
$oldFrontendRelease = 'V566-RECARGA-VISOR-PDF-DISENO-V561-20261123'
$oldAssetRelease = 'V561-COLOR-PRESTACIONES-V560-20261121'

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_v569_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }
    $publishRoots[$assembly] = $publish
}

function Write-TextEntry($archive, [string]$name, [string]$content) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($content) } finally { $writer.Dispose() }
}

function Replace-Exactly([string]$content, [string]$old, [string]$new, [int]$expected, [string]$label) {
    $count = ([regex]::Matches($content, [regex]::Escape($old))).Count
    if ($count -ne $expected) { throw "$label esperaba $expected coincidencias y aparecieron $count." }
    return $content.Replace($old, $new)
}

function Patched-FrontendEntry([string]$name, [string]$content) {
    if ($name -match '(?:^|/)index\.html$') {
        return Replace-Exactly $content $oldFrontendRelease $release 3 'El cache-bust del HTML'
    }
    if ($name -match '(?:^|/)assets/index-ORIGINAL-V558\.js$') {
        $content = Replace-Exactly $content "assets/AdminPanel-CE7_n3j7.js?v=$oldAssetRelease" "assets/AdminPanel-CE7_n3j7.js?v=$release" 1 'La referencia del panel administrativo'
        return Replace-Exactly $content "assets/UsersPermissionsWorkspace-bTT4Ph0R.js?v=$oldAssetRelease" "assets/UsersPermissionsWorkspace-bTT4Ph0R.js?v=$release" 1 'La referencia de Usuarios y permisos'
    }
    if ($name -match '(?:^|/)assets/AdminPanel-CE7_n3j7\.js$') {
        return Replace-Exactly $content "./UsersPermissionsWorkspace-bTT4Ph0R.js?v=$oldAssetRelease" "./UsersPermissionsWorkspace-bTT4Ph0R.js?v=$release" 1 'La importacion de Usuarios y permisos'
    }
    return $content
}

$instructions = @'
ACTUALIZACION V569 - RECARGA FORZADA DE GRUPOS Y BANDEJA DE TICKETS

La V568 actualizo el backend, pero el HTML conservaba la marca V566 y Chrome
podia reutilizar los modulos anteriores. V569 cambia las referencias de carga
para obligar al navegador a descargar la pantalla corregida.

1. Deten el sitio y guarda una copia de la publicacion actual.
2. Extrae este ZIP sobre la carpeta donde instalaste V568 y confirma reemplazos.
3. No borres ni reemplaces web.config, App_Data, Data, uploads, logs o la base.
4. Inicia el sitio y abre la pagina normalmente. La aplicacion recargara una vez.
5. Confirma en /api/version:
   V569-RECARGA-GRUPOS-Y-BANDEJA-TICKETS-20261123
6. En Usuarios y permisos, Nuevo usuario debe mostrar arriba:
   Cuenta y perfil | Permisos | Grupos asignados.
7. Michael Miguel debe cerrar sesion y volver a entrar para actualizar su bandeja.

La asignacion de grupos sigue siendo opcional. No contiene claves, web.config,
App_Data, base de datos, archivos cargados ni otros datos privados.
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw "Archivo protegido en base: $name" }
        if ($name -match '^(?:wwwroot/)?RegistroAgencias\.SqlServer\.V(?:536|554)(?:\.dll|\.exe|\.deps\.json|\.runtimeconfig\.json)$') { continue }
        if ($name -match '^(?:wwwroot/)?LEEME_ACTUALIZAR_V568\.txt$') { continue }
        if ($name -match '(?:^|/)(index\.html|assets/index-ORIGINAL-V558\.js|assets/AdminPanel-CE7_n3j7\.js)$') {
            $reader = [IO.StreamReader]::new($entry.Open())
            try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
            Write-TextEntry $target $name (Patched-FrontendEntry $name $content)
            continue
        }
        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }
    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
            foreach ($extension in @('.dll', '.exe', '.deps.json', '.runtimeconfig.json')) {
                $file = Join-Path $publishRoots[$assembly] ($assembly + $extension)
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target, $file, $prefix + $assembly + $extension, [IO.Compression.CompressionLevel]::Optimal)
            }
        }
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V569.txt') $instructions
    }
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    foreach ($name in @('wwwroot/index.html','wwwroot/wwwroot/index.html','wwwroot/assets/index-ORIGINAL-V558.js','wwwroot/wwwroot/assets/index-ORIGINAL-V558.js','wwwroot/assets/AdminPanel-CE7_n3j7.js','wwwroot/wwwroot/assets/AdminPanel-CE7_n3j7.js')) {
        $entry = $archive.GetEntry($name); if (!$entry) { throw "Falta $name" }
        $reader = [IO.StreamReader]::new($entry.Open()); try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if (!$content.Contains($release)) { throw "No se aplico la recarga V569 en $name" }
    }
    foreach ($name in @('wwwroot/assets/UsersPermissionsWorkspace-bTT4Ph0R.js','wwwroot/wwwroot/assets/UsersPermissionsWorkspace-bTT4Ph0R.js')) {
        $entry = $archive.GetEntry($name); $reader = [IO.StreamReader]::new($entry.Open()); try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if (!$content.Contains('["identity","permissions","groups"]') -or !$content.Contains('puedes guardar el usuario sin asignarle ningún grupo')) { throw "El selector corregido no esta en $name" }
    }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw 'El ZIP contiene configuracion o datos protegidos.' }
} finally { $archive.Dispose() }

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    PreservedBase = 'V568'
} | ConvertTo-Json -Depth 3
