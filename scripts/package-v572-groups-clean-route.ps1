$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = (Get-ChildItem (Join-Path $root 'outputs') -Filter 'V571_CREAR_USUARIO_CON_GRUPOS_SIN_CACHE_*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (!$sourcePath) { throw 'No se encontro el paquete V571 base.' }
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$destination = Join-Path $root "outputs/V572_GRUPOS_TODOS_PERFILES_RUTA_LIMPIA_$stamp.zip"
$oldRelease = 'V571-CREAR-USUARIO-CON-GRUPOS-20261123'
$release = 'V572-GRUPOS-TODOS-PERFILES-RUTA-LIMPIA-20261123'
$legacyRelease = 'V561-COLOR-PRESTACIONES-V560-20261121'
$publishRoots = @{}

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_v572_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }
    $publishRoots[$assembly] = $publish
}

function Read-TextEntry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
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

$instructions = @'
ACTUALIZACION V572 - GRUPOS PARA TODOS LOS PERFILES

V572 corrige la ruta real de navegacion que todavia cargaba el modulo V561.

1. Deten el sitio y guarda una copia de la publicacion actual.
2. Extrae este ZIP sobre la publicacion y confirma los reemplazos.
3. No borres ni reemplaces web.config, App_Data, Data, uploads, logs o la base.
4. Inicia el sitio y abre nuevamente Oficina Virtual.
5. Confirma en /api/version: V572-GRUPOS-TODOS-PERFILES-RUTA-LIMPIA-20261123.
6. En Usuarios y permisos > Nuevo usuario siempre deben aparecer:
   Cuenta y perfil | Permisos | Grupos asignados.

La pestana de grupos ya no depende de seleccionar Supervision o Supervisor.
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw "Archivo protegido en base: $name" }
        if ($name -match '^(?:wwwroot/)?RegistroAgencias\.SqlServer\.V(?:536|554)(?:\.dll|\.exe|\.deps\.json|\.runtimeconfig\.json)$') { continue }
        if ($name -match '^(?:wwwroot/)?LEEME_ACTUALIZAR_V571\.txt$') { continue }

        if ($name -match '(?:^|/)index\.html$') {
            $content = Read-TextEntry $entry
            $content = Replace-Exactly $content $oldRelease $release 2 'La marca V572 del HTML'
            $content = Replace-Exactly $content '/assets/index-V571.js' '/assets/index-V572.js' 1 'La entrada principal V572'
            Write-TextEntry $target $name $content
            continue
        }

        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }

        if ($name -match '(?:^|/)assets/index-V571\.js$') {
            $content = Read-TextEntry $entry
            $content = Replace-Exactly $content 'assets/AdminPanel-V571.js' 'assets/AdminPanel-V572.js' 1 'El mapa del panel V572'
            $content = Replace-Exactly $content 'assets/UsersPermissionsWorkspace-V571.js' 'assets/UsersPermissionsWorkspace-V572.js' 1 'El mapa de usuarios V572'
            $content = Replace-Exactly $content "./AdminPanel-CE7_n3j7.js?v=$legacyRelease" './AdminPanel-V572.js' 1 'La ruta ejecutada del panel'
            $content = Replace-Exactly $content "./UsersPermissionsWorkspace-bTT4Ph0R.js?v=$legacyRelease" './UsersPermissionsWorkspace-V572.js' 1 'La ruta ejecutada de usuarios'
            $newName = $name.Substring(0, $name.LastIndexOf('/') + 1) + 'index-V572.js'
            Write-TextEntry $target $newName $content
        }
        elseif ($name -match '(?:^|/)assets/AdminPanel-V571\.js$') {
            $content = Read-TextEntry $entry
            $content = Replace-Exactly $content './UsersPermissionsWorkspace-V571.js' './UsersPermissionsWorkspace-V572.js' 1 'La importacion V572 del selector'
            $newName = $name.Substring(0, $name.LastIndexOf('/') + 1) + 'AdminPanel-V572.js'
            Write-TextEntry $target $newName $content
        }
        elseif ($name -match '(?:^|/)assets/UsersPermissionsWorkspace-V571\.js$') {
            $content = Read-TextEntry $entry
            if (!$content.Contains('["identity","permissions","groups"]')) { throw "El modulo fuente no tiene las tres pestanas: $name" }
            $newName = $name.Substring(0, $name.LastIndexOf('/') + 1) + 'UsersPermissionsWorkspace-V572.js'
            Write-TextEntry $target $newName $content
        }
    }

    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
            foreach ($extension in @('.dll', '.exe', '.deps.json', '.runtimeconfig.json')) {
                $file = Join-Path $publishRoots[$assembly] ($assembly + $extension)
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target, $file, $prefix + $assembly + $extension, [IO.Compression.CompressionLevel]::Optimal)
            }
        }
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V572.txt') $instructions
    }
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        foreach ($file in @('index.html', 'assets/index-V572.js', 'assets/AdminPanel-V572.js', 'assets/UsersPermissionsWorkspace-V572.js')) {
            if (!$archive.GetEntry($prefix + $file)) { throw "Falta $prefix$file" }
        }
        $main = Read-TextEntry ($archive.GetEntry($prefix + 'assets/index-V572.js'))
        if ($main.Contains('import("./AdminPanel-CE7_n3j7.js') -or $main.Contains('import("./UsersPermissionsWorkspace-bTT4Ph0R.js')) { throw "La ruta heredada sigue activa en $prefix" }
        if (!$main.Contains('import("./AdminPanel-V572.js') -or !$main.Contains('import("./UsersPermissionsWorkspace-V572.js')) { throw "La ruta V572 no esta activa en $prefix" }
        $workspace = Read-TextEntry ($archive.GetEntry($prefix + 'assets/UsersPermissionsWorkspace-V572.js'))
        if (!$workspace.Contains('["identity","permissions","groups"]')) { throw "Falta Grupos asignados en $prefix" }
    }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw 'El ZIP contiene configuracion o datos protegidos.' }
} finally { $archive.Dispose() }

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    Release = $release
    LegacyRuntimeImports = 0
} | ConvertTo-Json -Depth 3
