$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourcePath = (Get-ChildItem (Join-Path $root 'outputs') -Filter 'V572_GRUPOS_TODOS_PERFILES_RUTA_LIMPIA_*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (!$sourcePath) { throw 'No se encontro el paquete V572 base.' }

$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$release = 'V573-GRUPOS-TODOS-USUARIOS-CACHE-LIMPIA-20261123'
$destination = Join-Path $root "outputs/V573_GRUPOS_TODOS_USUARIOS_COMPILACION_LIMPIA_$stamp.zip"
$publishRoots = @{}

& npm run build
if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion limpia del frontend.' }

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_v573_${assembly}_$stamp"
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

function Add-Directory($archive, [string]$directory, [string]$prefix) {
    $base = [IO.Path]::GetFullPath($directory).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    foreach ($file in Get-ChildItem -LiteralPath $directory -File -Recurse) {
        $relative = $file.FullName.Substring($base.Length).Replace([IO.Path]::DirectorySeparatorChar, '/')
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $prefix + $relative, [IO.Compression.CompressionLevel]::Optimal)
    }
}

$instructions = @'
ACTUALIZACION V573 - GRUPOS PARA TODOS LOS USUARIOS

Esta entrega es una compilacion limpia. No reutiliza la entrada V483/V561 que
Chrome mantenia abierta y contiene nombres nuevos para todos los modulos.

1. Deten el sitio y guarda una copia de la publicacion actual.
2. Extrae este ZIP sobre la publicacion y confirma todos los reemplazos.
3. No borres ni reemplaces web.config, App_Data, Data, uploads, logs o la base.
4. Inicia el sitio y abre https://realagencias.runasp.net/?_release=V573.
5. Confirma en /api/version la version:
   V573-GRUPOS-TODOS-USUARIOS-CACHE-LIMPIA-20261123
6. En Usuarios y permisos > Nuevo usuario deben verse siempre:
   Cuenta y perfil | Permisos | Grupos asignados.

La asignacion de grupos es opcional, funciona con todos los departamentos y
todos los perfiles, y se conserva al cambiar el perfil antes de guardar.
'@

$source = [IO.Compression.ZipFile]::OpenRead($sourcePath)
$target = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $source.Entries) {
        $name = $entry.FullName
        if ([string]::IsNullOrEmpty($entry.Name)) { continue }
        if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw "Archivo protegido en base: $name" }
        if ($name -match '^wwwroot/') { continue }
        if ($name -match '^LEEME_ACTUALIZAR_V\d+\.txt$') { continue }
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

    Write-TextEntry $target 'LEEME_ACTUALIZAR_V573.txt' $instructions
    Write-TextEntry $target 'wwwroot/LEEME_ACTUALIZAR_V573.txt' $instructions
    Write-TextEntry $target 'wwwroot/wwwroot/LEEME_ACTUALIZAR_V573.txt' $instructions
} finally {
    $target.Dispose()
    $source.Dispose()
}

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'El ZIP contiene entradas duplicadas.' }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') { throw 'El ZIP contiene configuracion o datos protegidos.' }

    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $htmlEntry = $archive.GetEntry($prefix + 'index.html')
        $guardEntry = $archive.GetEntry($prefix + 'release-guard.js')
        $versionEntry = $archive.GetEntry($prefix + 'version-web.json')
        if (!$htmlEntry -or !$guardEntry -or !$versionEntry) { throw "Faltan archivos de version en $prefix" }

        $html = Read-TextEntry $htmlEntry
        $guard = Read-TextEntry $guardEntry
        $version = Read-TextEntry $versionEntry
        if (!$html.Contains($release) -or !$guard.Contains($release) -or !$version.Contains($release)) { throw "La version V573 no esta sincronizada en $prefix" }

        $workspaceEntry = $archive.Entries | Where-Object { $_.FullName -like ($prefix + 'assets/UsersPermissionsWorkspace-*.js') } | Select-Object -First 1
        if (!$workspaceEntry) { throw "Falta el modulo de usuarios en $prefix" }
        $workspace = Read-TextEntry $workspaceEntry
        if (!$workspace.Contains('["identity","permissions","groups"]')) { throw "Falta la pestana Grupos asignados en $prefix" }
        if (!$workspace.Contains('Disponible para todos los departamentos y todos los perfiles')) { throw "Falta la asignacion universal de grupos en $prefix" }
    }
} finally {
    $archive.Dispose()
}

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    Release = $release
    CleanFrontendBuild = $true
    UniversalGroupsVerified = $true
} | ConvertTo-Json -Depth 3
