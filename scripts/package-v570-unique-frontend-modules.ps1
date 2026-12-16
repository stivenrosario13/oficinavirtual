$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = Join-Path $root 'outputs/V569_RECARGA_GRUPOS_Y_BANDEJA_TICKETS_SIN_CAMBIAR_DISENO_20261123173045.zip'
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$destination = Join-Path $root "outputs/V570_MODULOS_NUEVOS_GRUPOS_Y_BANDEJA_TICKETS_$stamp.zip"
$publishRoots = @{}
$oldRelease = 'V569-RECARGA-GRUPOS-Y-BANDEJA-TICKETS-20261123'
$release = 'V570-MODULOS-NUEVOS-GRUPOS-Y-TICKETS-20261123'

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_v570_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }
    $publishRoots[$assembly] = $publish
}

function Write-TextEntry($archive, [string]$name, [string]$content) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($content) } finally { $writer.Dispose() }
}

function Read-TextEntry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Replace-Exactly([string]$content, [string]$old, [string]$new, [int]$expected, [string]$label) {
    $count = ([regex]::Matches($content, [regex]::Escape($old))).Count
    if ($count -ne $expected) { throw "$label esperaba $expected coincidencias y aparecieron $count." }
    return $content.Replace($old, $new)
}

$instructions = @'
ACTUALIZACION V570 - MODULOS NUEVOS SIN CACHE ANTERIOR

Este paquete usa nombres completamente nuevos para el archivo principal,
el panel administrativo y Usuarios y permisos. Ninguna copia anterior del
navegador puede sustituir estos archivos.

1. Deten el sitio y guarda una copia de la publicacion actual.
2. Extrae el ZIP sobre la carpeta donde instalaste V569 y confirma reemplazos.
3. No borres ni reemplaces web.config, App_Data, Data, uploads, logs o la base.
4. Inicia el sitio y abre la aplicacion. Se recargara una sola vez.
5. Confirma en /api/version:
   V570-MODULOS-NUEVOS-GRUPOS-Y-TICKETS-20261123
6. Abre Usuarios y permisos > Nuevo usuario. Debe mostrar arriba:
   Cuenta y perfil | Permisos | Grupos asignados.

Grupos asignados es opcional para usuarios nuevos y existentes. Se conservan
la correccion de la bandeja de Michael Miguel y todos los cambios de V569.

No contiene claves, web.config, App_Data, base de datos ni archivos cargados.
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw "Archivo protegido en base: $name" }
        if ($name -match '^(?:wwwroot/)?RegistroAgencias\.SqlServer\.V(?:536|554)(?:\.dll|\.exe|\.deps\.json|\.runtimeconfig\.json)$') { continue }
        if ($name -match '^(?:wwwroot/)?LEEME_ACTUALIZAR_V569\.txt$') { continue }

        if ($name -match '(?:^|/)index\.html$') {
            $content = Read-TextEntry $entry
            $content = Replace-Exactly $content $oldRelease $release 3 'La marca de lanzamiento del HTML'
            $content = Replace-Exactly $content "/assets/index-ORIGINAL-V558.js?v=$release" '/assets/index-V570.js' 1 'La entrada principal V570'
            Write-TextEntry $target $name $content
            continue
        }

        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }

        if ($name -match '(?:^|/)assets/index-ORIGINAL-V558\.js$') {
            $content = Read-TextEntry $entry
            $content = Replace-Exactly $content "assets/AdminPanel-CE7_n3j7.js?v=$oldRelease" 'assets/AdminPanel-V570.js' 1 'El panel V570'
            $content = Replace-Exactly $content "assets/UsersPermissionsWorkspace-bTT4Ph0R.js?v=$oldRelease" 'assets/UsersPermissionsWorkspace-V570.js' 1 'Usuarios y permisos V570'
            $newName = $name.Substring(0, $name.LastIndexOf('/') + 1) + 'index-V570.js'
            Write-TextEntry $target $newName $content
        }
        elseif ($name -match '(?:^|/)assets/AdminPanel-CE7_n3j7\.js$') {
            $content = Read-TextEntry $entry
            $content = Replace-Exactly $content "./UsersPermissionsWorkspace-bTT4Ph0R.js?v=$oldRelease" './UsersPermissionsWorkspace-V570.js' 1 'La importacion V570 de grupos'
            $newName = $name.Substring(0, $name.LastIndexOf('/') + 1) + 'AdminPanel-V570.js'
            Write-TextEntry $target $newName $content
        }
        elseif ($name -match '(?:^|/)assets/UsersPermissionsWorkspace-bTT4Ph0R\.js$') {
            $content = Read-TextEntry $entry
            if (!$content.Contains('["identity","permissions","groups"]')) { throw "El modulo fuente no contiene las tres pestanas: $name" }
            $newName = $name.Substring(0, $name.LastIndexOf('/') + 1) + 'UsersPermissionsWorkspace-V570.js'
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
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V570.txt') $instructions
    }
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    foreach ($prefix in @('wwwroot/','wwwroot/wwwroot/')) {
        foreach ($file in @('index.html','assets/index-V570.js','assets/AdminPanel-V570.js','assets/UsersPermissionsWorkspace-V570.js')) {
            $entry = $archive.GetEntry($prefix + $file); if (!$entry) { throw "Falta $prefix$file" }
        }
        $html = Read-TextEntry ($archive.GetEntry($prefix + 'index.html'))
        if (!$html.Contains('/assets/index-V570.js') -or !$html.Contains($release)) { throw "HTML V570 incorrecto en $prefix" }
        $main = Read-TextEntry ($archive.GetEntry($prefix + 'assets/index-V570.js'))
        if (!$main.Contains('assets/AdminPanel-V570.js') -or !$main.Contains('assets/UsersPermissionsWorkspace-V570.js')) { throw "Entrada V570 incorrecta en $prefix" }
        $panel = Read-TextEntry ($archive.GetEntry($prefix + 'assets/AdminPanel-V570.js'))
        if (!$panel.Contains('./UsersPermissionsWorkspace-V570.js')) { throw "Panel V570 incorrecto en $prefix" }
        $workspace = Read-TextEntry ($archive.GetEntry($prefix + 'assets/UsersPermissionsWorkspace-V570.js'))
        if (!$workspace.Contains('["identity","permissions","groups"]') -or !$workspace.Contains('puedes guardar el usuario sin asignarle ningún grupo')) { throw "Modulo de grupos V570 incorrecto en $prefix" }
    }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw 'El ZIP contiene configuracion o datos protegidos.' }
} finally { $archive.Dispose() }

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    PreservedBase = 'V569'
    UniqueFrontendModules = 3
} | ConvertTo-Json -Depth 3
