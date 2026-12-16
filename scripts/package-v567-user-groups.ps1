$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = Join-Path $root 'outputs/V566_PDF_SQL_SIN_CAMBIAR_DISENO_V561_20261123154040.zip'
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$destination = Join-Path $root "outputs/V567_GRUPOS_PARA_TODOS_PEDIDOS_ALMACEN_SIN_CAMBIAR_DISENO_$stamp.zip"
$publishRoots = @{}

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_v567_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }
    $publishRoots[$assembly] = $publish
}

function Write-TextEntry($archive, [string]$name, [string]$content) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($content) } finally { $writer.Dispose() }
}

function Patched-AdminPanel([string]$content) {
    $replacements = [ordered]@{
        'groups:a==="SUPERVISOR"?A.groups:[]' = 'groups:A.groups'
        'supportTeam:s.supportTeam,groups:[],permissions:s.permissions' = 'supportTeam:s.supportTeam,groups:A.groups,permissions:s.permissions'
        'groups:s==="SUPERVISOR"?h.groups:[]' = 'groups:h.groups'
        'A.role==="GROUP_ADMIN"&&e.jsxs("section",{className:"new-user-groups"' = 'e.jsxs("section",{className:"new-user-groups"'
    }
    $patchNumber = 0
    foreach ($pair in $replacements.GetEnumerator()) {
        $patchNumber++
        $count = ([regex]::Matches($content, [regex]::Escape($pair.Key))).Count
        if ($count -ne 1) { throw "El parche visual $patchNumber esperaba una coincidencia y aparecieron $count." }
        $content = $content.Replace($pair.Key, $pair.Value)
    }
    $conditional = 'a.role==="GROUP_ADMIN"?'
    $elseMarker = ':e.jsxs("div",{className:"user-group-scope-note"'
    $nextMarker = ',e.jsxs("small",{children:[a.groups.length'
    $otherwise = $content.IndexOf($elseMarker)
    $start = if ($otherwise -ge 0) { $content.LastIndexOf($conditional, $otherwise, [StringComparison]::Ordinal) } else { -1 }
    $next = if ($otherwise -ge 0) { $content.IndexOf($nextMarker, $otherwise) } else { -1 }
    if ($start -lt 0 -or $otherwise -lt 0 -or $next -lt 0) { throw 'No se encontro el selector de grupos del usuario existente.' }
    $checklist = $content.Substring($start + $conditional.Length, $otherwise - $start - $conditional.Length)
    $content = $content.Substring(0, $start) + $checklist + $content.Substring($next)
    return $content
}

$instructions = @'
ACTUALIZACION V567 - GRUPOS PARA CUALQUIER USUARIO EN PEDIDOS A ALMACEN

1. Deten el sitio y guarda una copia de la publicacion actual.
2. Extrae este ZIP en la misma carpeta donde instalaste V566 y confirma los reemplazos.
3. No borres carpetas ni modifiques web.config, App_Data, Data, uploads, logs o la base de datos.
4. Inicia el sitio y confirma en /api/version:
   V567-GRUPOS-USUARIOS-SOLICITUDES-ALMACEN-20261123
5. En Usuarios y permisos abre cualquier cuenta, entra a Grupos que puede ver,
   selecciona sus grupos y pulsa Guardar cambios.
6. El usuario debe cerrar sesion y volver a entrar.

Si la cuenta tiene grupos, los pedidos a Almacen muestran solamente las agencias
de esos grupos y el servidor rechaza cualquier agencia fuera de su alcance.
Si no tiene grupos, conserva el comportamiento anterior.

No requiere SQL. Conserva la interfaz y todos los archivos de V566 salvo el modulo
AdminPanel necesario para habilitar el selector. No contiene claves, web.config,
App_Data, base de datos, archivos cargados ni otros datos privados.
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
        if ($name -match '^(?:wwwroot/)?LEEME_ACTUALIZAR_V566\.txt$') { continue }
        if ($name -match '(?:^|/)assets/AdminPanel-CE7_n3j7\.js$') {
            $reader = [IO.StreamReader]::new($entry.Open())
            try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
            Write-TextEntry $target $name (Patched-AdminPanel $content)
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
        Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V567.txt') $instructions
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
    $adminEntries = @($archive.Entries | Where-Object { $_.FullName -match '(?:^|/)assets/AdminPanel-CE7_n3j7\.js$' })
    if ($adminEntries.Count -ne 2) { throw 'No se encontraron las dos rutas del panel administrativo.' }
    foreach ($entry in $adminEntries) {
        $reader = [IO.StreamReader]::new($entry.Open())
        try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if ($content.Contains('La selección manual de grupos está reservada para los supervisores.') -or
            !$content.Contains('className:"new-user-groups"') -or
            !$content.Contains('groups:A.groups') -or !$content.Contains('groups:h.groups')) {
            throw "El panel no contiene el alcance general esperado: $($entry.FullName)"
        }
    }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') {
        throw 'El ZIP contiene configuración o datos protegidos.'
    }
} finally {
    $archive.Dispose()
}

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    PreservedBase = 'V566'
    ChangedFrontendFiles = 1
    ChangedBackendFiles = 8
} | ConvertTo-Json -Depth 3
