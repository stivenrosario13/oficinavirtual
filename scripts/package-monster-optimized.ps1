param(
    [string]$ReferencePath = 'release-reference/v558',
    [string]$PackageVersion = 'V559',
    [string]$Release = 'V559-OPTIMIZACION-INTERFAZ-V558-20261121'
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
& node scripts/verify-stable-reference.mjs
if ($LASTEXITCODE -ne 0) { throw 'La interfaz estable no supera la verificación.' }
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$descriptorPrefix = $PackageVersion.ToLowerInvariant()
$stage = Join-Path $root "outputs/_stage_${descriptorPrefix}_optimized_$stamp"
$zip = Join-Path $root "outputs/${PackageVersion}_ACTUALIZACION_DISENO_V558_FORMULARIOS_INTACTOS_$stamp.zip"
New-Item -ItemType Directory -Path $stage | Out-Null

# Both executable names have been used by the existing Monster installations.
# Build each app host against its own assembly rather than renaming a DLL.
foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_${descriptorPrefix}_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Falló la publicación de $assembly" }
    foreach ($file in Get-ChildItem -LiteralPath $publish -Recurse -File) {
        $relative = $file.FullName.Substring($publish.Length + 1).Replace('\', '/')
        if ($relative -match '(^|/)(wwwroot|Data|App_Data|uploads|logs)/') { continue }
        if ($relative -notmatch '\.(dll|exe)$|\.(deps|runtimeconfig)\.json$') { continue }
        $target = Join-Path $stage $relative
        New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
        Copy-Item -LiteralPath $file.FullName -Destination $target
    }
}

$reference = Join-Path $root $ReferencePath
$manifest = Get-Content (Join-Path $reference 'manifest.json') -Raw | ConvertFrom-Json
Copy-Item -LiteralPath (Join-Path $reference 'wwwroot') -Destination $stage -Recurse
$instructions = @'
ACTUALIZACION V559 - BACKEND OPTIMIZADO, INTERFAZ ORIGINAL V558

1. Detener el sitio en Monster y guardar una copia de la publicacion actual.
2. Subir y extraer este ZIP en la misma carpeta donde extrajiste la actualizacion anterior, confirmando reemplazos.
   Debe reemplazar los ejecutables y DLL junto al web.config actual. No borrar carpetas del servidor.
3. Iniciar nuevamente el sitio y recargar el navegador con Ctrl+F5.
4. Abrir /api/version en la direccion del sitio. release debe indicar:
   V559-OPTIMIZACION-INTERFAZ-V558-20261121

La interfaz mantiene su identificador V558 porque sus 131 archivos son identicos a la version aprobada.
Incluye todos los formularios, incluidos los tres de prestaciones y cheques.
Mejoras: ruta SQL funcional recordada; consulta individual de usuarios al guardar;
inicializacion del catalogo una vez por arranque.

El paquete incluye las dos rutas habituales de publicacion de Monster y ejecutables
compatibles con los nombres V536 y V554. Conserva el web.config instalado.
No contiene web.config, appsettings, .env, Data, App_Data, uploads ni logs.
No requiere ejecutar SQL ni borrar datos o configuraciones existentes.
'@
$instructions = $instructions.Replace('V559-OPTIMIZACION-INTERFAZ-V558-20261121', $Release).Replace('V559', $PackageVersion)
if ($PackageVersion -eq 'V560') {
    $instructions = $instructions.Replace('La interfaz mantiene su identificador V558 porque sus 131 archivos son identicos a la version aprobada.', 'V560 conserva los 30 estilos de V558 y todos sus formularios. La tabla de prestaciones comienza en la pagina 2.')
    $instructions += "`r`nFLUJO: Recursos Humanos o Administracion solicita a Contabilidad; Contabilidad revisa y valida; Administracion prepara y entrega los cheques; Caja recibe y registra el pago con referencia. Se conserva el mismo expediente y su historial. No se cambian los otros formularios.`r`n"
}
[IO.File]::WriteAllText((Join-Path $stage "LEEME_ACTUALIZAR_$PackageVersion.txt"), $instructions, [Text.UTF8Encoding]::new($false))

$files = @(Get-ChildItem -LiteralPath $stage -Recurse -File)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::Open($zip, 'Create')
try {
    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($file in $files) {
            $name = $prefix + $file.FullName.Substring($stage.Length + 1).Replace('\', '/')
            if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') {
                throw "Archivo protegido: $name"
            }
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $name, 'Optimal')
        }
    }
} finally { $archive.Dispose() }

# Validate the actual ZIP, including every frontend byte in both publication paths.
$archive = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'Entradas duplicadas en el ZIP.' }
    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($entry in $manifest.files) {
            $name = $prefix + 'wwwroot/' + $entry.path
            $member = $archive.GetEntry($name)
            if (!$member) { throw "Falta $name" }
            $stream = $member.Open()
            $sha = [Security.Cryptography.SHA256]::Create()
            try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
            finally { $stream.Dispose(); $sha.Dispose() }
            if ($hash -ne $entry.sha256) { throw "La interfaz cambió: $name" }
        }
        foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
            foreach ($extension in @('.dll', '.exe', '.deps.json', '.runtimeconfig.json')) {
                if (!$archive.GetEntry($prefix + $assembly + $extension)) { throw "Falta el backend: $prefix$assembly$extension" }
            }
        }
    }
} finally { $archive.Dispose() }
$descriptor = Get-Content (Join-Path $reference 'qa.json') -Raw | ConvertFrom-Json
$descriptor.stage = $stage
$descriptor | ConvertTo-Json -Depth 30 | Set-Content (Join-Path $root "outputs/$descriptorPrefix-package-qa.json") -Encoding utf8
$result = [pscustomobject]@{
    Zip = $zip; Stage = $stage; Bytes = (Get-Item -LiteralPath $zip).Length
    Entries = $names.Count; SHA256 = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
    BackendRelease = $Release
    PreservedFrontendFiles = $manifest.files.Count; ApplicationNames = @('V536', 'V554')
}
$result | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $root "outputs/$descriptorPrefix-package-result.json") -Encoding utf8
$result | ConvertTo-Json -Depth 5
