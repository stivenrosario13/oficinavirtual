$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = (Get-ChildItem (Join-Path $root 'outputs') -Filter 'V573_GRUPOS_TODOS_USUARIOS_COMPILACION_LIMPIA_*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (!$sourcePath) { throw 'No se encontro el paquete V573 base.' }
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$release = 'V574-GRUPOS-SOLO-PESTANA-SUPERIOR-20261123'
$destination = Join-Path $root "outputs/V574_GRUPOS_SOLO_PESTANA_SUPERIOR_DISENO_ORIGINAL_$stamp.zip"
$publishRoots = @{}

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_v574_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }
    $publishRoots[$assembly] = $publish
}

function Add-Directory($archive, [string]$directory, [string]$prefix) {
    $base = [IO.Path]::GetFullPath($directory).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    foreach ($file in Get-ChildItem -LiteralPath $directory -File -Recurse) {
        $relative = $file.FullName.Substring($base.Length).Replace([IO.Path]::DirectorySeparatorChar, '/')
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $prefix + $relative, [IO.Compression.CompressionLevel]::Optimal)
    }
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

$instructions = @'
ACTUALIZACION V574 - GRUPOS SOLO EN LA PESTANA SUPERIOR

Esta version conserva el diseno original del formulario.

- Se mantiene arriba: Cuenta y perfil | Permisos | Grupos asignados.
- Se elimina unicamente el bloque duplicado de grupos debajo de Restablecer perfil.
- Grupos asignados sigue disponible para todos los departamentos y perfiles.

Deten el sitio, guarda una copia y extrae el ZIP sobre la publicacion. No borres
ni reemplaces web.config, App_Data, Data, uploads, logs o la base de datos.
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw "Archivo protegido en base: $name" }
        if ($name -match '^wwwroot/' -or $name -match '^LEEME_ACTUALIZAR_V\d+\.txt$') { continue }
        if ($name -match '^RegistroAgencias\.SqlServer\.V(?:536|554)(?:\.dll|\.exe|\.deps\.json|\.runtimeconfig\.json)$') { continue }
        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }

    $webRoot = Join-Path $root 'api/wwwroot'
    Add-Directory $target $webRoot 'wwwroot/'
    Add-Directory $target $webRoot 'wwwroot/wwwroot/'
    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
            foreach ($extension in @('.dll', '.exe', '.deps.json', '.runtimeconfig.json')) {
                $file = Join-Path $publishRoots[$assembly] ($assembly + $extension)
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target, $file, $prefix + $assembly + $extension, [IO.Compression.CompressionLevel]::Optimal)
            }
        }
    }
    foreach ($prefix in @('', 'wwwroot/', 'wwwroot/wwwroot/')) { Write-TextEntry $target ($prefix + 'LEEME_ACTUALIZAR_V574.txt') $instructions }
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw 'El ZIP contiene configuracion o datos protegidos.' }
    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $html = Read-TextEntry ($archive.GetEntry($prefix + 'index.html'))
        if (!$html.Contains($release)) { throw "Version incorrecta en $prefix" }
        $workspaceEntry = $archive.Entries | Where-Object { $_.FullName -like ($prefix + 'assets/UsersPermissionsWorkspace-*.js') } | Select-Object -First 1
        if (!$workspaceEntry) { throw "Falta el modulo de usuarios en $prefix" }
        $workspace = Read-TextEntry $workspaceEntry
        if (!$workspace.Contains('["identity","permissions","groups"]')) { throw "Falta la pestana superior de grupos en $prefix" }
        if ($workspace.Contains('access-identity-groups') -or $workspace.Contains('Seleccionar grupos (')) { throw "El bloque inferior duplicado sigue presente en $prefix" }
    }
} finally { $archive.Dispose() }

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    Release = $release
    TopGroupTab = $true
    DuplicateBottomBlock = $false
} | ConvertTo-Json -Depth 3
