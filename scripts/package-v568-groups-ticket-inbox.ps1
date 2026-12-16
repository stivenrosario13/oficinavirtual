$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = Join-Path $root 'outputs/V567_GRUPOS_PARA_TODOS_PEDIDOS_ALMACEN_SIN_CAMBIAR_DISENO_20261123170851.zip'
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$destination = Join-Path $root "outputs/V568_GRUPOS_OPCIONALES_Y_BANDEJA_TICKETS_SIN_CAMBIAR_DISENO_$stamp.zip"
$publishRoots = @{}

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_v568_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }
    $publishRoots[$assembly] = $publish
}

function Write-TextEntry($archive, [string]$name, [string]$content) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($content) } finally { $writer.Dispose() }
}

function Patched-UsersWorkspace([string]$content) {
    $replacements = [ordered]@{
        'groups:t==="SUPERVISOR"?a.groups:[]' = 'groups:a.groups'
        '["identity","permissions",...n.role==="GROUP_ADMIN"?["groups"]:[]]' = '["identity","permissions","groups"]'
        's.role==="GROUP_ADMIN"&&e.jsxs("small",{className:"access-group-count"' = '!!s.groups.length&&e.jsxs("small",{className:"access-group-count"'
        'e.jsxs("p",{children:[n.groups.length," grupos asignados"]})' = 'e.jsxs("p",{children:[n.groups.length," grupos asignados · Opcional: puedes guardar el usuario sin asignarle ningún grupo."]})'
    }
    $patchNumber = 0
    foreach ($pair in $replacements.GetEnumerator()) {
        $patchNumber++
        $count = ([regex]::Matches($content, [regex]::Escape($pair.Key))).Count
        if ($count -ne 1) { throw "El parche de Usuarios y permisos $patchNumber esperaba una coincidencia y aparecieron $count." }
        $content = $content.Replace($pair.Key, $pair.Value)
    }
    return $content
}

$instructions = @'
ACTUALIZACION V568 - GRUPOS OPCIONALES Y BANDEJA DE TICKETS

1. Deten el sitio y guarda una copia de la publicacion actual.
2. Extrae este ZIP sobre la carpeta donde instalaste V567 y confirma los reemplazos.
3. No borres carpetas ni modifiques web.config, App_Data, Data, uploads, logs o la base de datos.
4. Inicia el sitio y confirma en /api/version:
   V568-GRUPOS-OPCIONALES-Y-BANDEJA-TICKETS-20261123
5. En Usuarios y permisos abre una cuenta nueva o existente. Arriba debe aparecer
   la pestana Grupos asignados junto a Cuenta y perfil y Permisos.
6. La asignacion es opcional: se puede guardar con cero grupos.
7. Michael Miguel debe cerrar sesion y volver a entrar. Sus tickets asignados
   mediante ID, correo, usuario corto o nombre historico apareceran en su bandeja.

Conserva los cambios de V567: cualquier usuario con grupos limita a esas agencias
sus solicitudes a Almacen; una cuenta sin grupos conserva el alcance anterior.

No requiere ejecutar SQL manual. No contiene claves, web.config, App_Data,
base de datos, archivos cargados ni otros datos privados.
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') {
            throw "El paquete base contiene un archivo protegido: $name"
        }
        if ($name -match '^(?:wwwroot/)?RegistroAgencias\.SqlServer\.V(?:536|554)(?:\.dll|\.exe|\.deps\.json|\.runtimeconfig\.json)$') { continue }
        if ($name -match '^(?:wwwroot/)?LEEME_ACTUALIZAR_V567\.txt$') { continue }
        if ($name -match '(?:^|/)assets/UsersPermissionsWorkspace-bTT4Ph0R\.js$') {
            $reader = [IO.StreamReader]::new($entry.Open())
            try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
            Write-TextEntry $target $name (Patched-UsersWorkspace $content)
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
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V568.txt') $instructions
    }
} finally {
    $target.Dispose()
    $source.Dispose()
}

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
            foreach ($extension in @('.dll', '.exe', '.deps.json', '.runtimeconfig.json')) {
                if (!$archive.GetEntry($prefix + $assembly + $extension)) { throw "Falta $prefix$assembly$extension" }
            }
        }
    }
    $workspaceEntries = @($archive.Entries | Where-Object { $_.FullName -match '(?:^|/)assets/UsersPermissionsWorkspace-bTT4Ph0R\.js$' })
    if ($workspaceEntries.Count -ne 2) { throw 'No se encontraron las dos rutas del modulo Usuarios y permisos.' }
    foreach ($entry in $workspaceEntries) {
        $reader = [IO.StreamReader]::new($entry.Open())
        try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if (!$content.Contains('["identity","permissions","groups"]') -or
            !$content.Contains('groups:a.groups') -or
            !$content.Contains('puedes guardar el usuario sin asignarle ningún grupo') -or
            $content.Contains('n.role==="GROUP_ADMIN"?["groups"]:[]')) {
            throw "El modulo no contiene la asignacion opcional esperada: $($entry.FullName)"
        }
    }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') {
        throw 'El ZIP contiene configuracion o datos protegidos.'
    }
} finally {
    $archive.Dispose()
}

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    PreservedBase = 'V567'
    ChangedFrontendFiles = 1
    ChangedBackendFiles = 8
} | ConvertTo-Json -Depth 3
