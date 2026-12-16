param([string]$PublishDir = 'outputs/_publish_v608_metrics')

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$assembly = 'RegistroAgencias.SqlServer.V608'
$files = foreach ($extension in @('.exe', '.dll', '.deps.json', '.runtimeconfig.json')) {
    Get-Item -LiteralPath (Join-Path $PublishDir ($assembly+$extension))
}
$destination = Join-Path (Resolve-Path 'outputs').Path ('V608_INCREMENTAL_METRICAS_SOPORTE_{0}.zip' -f (Get-Date -Format yyyyMMddHHmmssfff))
$partial = "$destination.partial"
$archive = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in $files) {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,('SUBIR_JUNTO_A_WEB_CONFIG/'+$file.Name),[IO.Compression.CompressionLevel]::Optimal)
    }
    $readme = $archive.CreateEntry('LEEME_ACTIVAR.txt')
    $writer = [IO.StreamWriter]::new($readme.Open(),[Text.UTF8Encoding]::new($false))
    try {
        $writer.Write(@'
V608 - CORRECCION DE METRICAS DE SOPORTE

1. Con el sitio iniciado, suba los cuatro archivos de SUBIR_JUNTO_A_WEB_CONFIG
   al directorio donde se encuentra el web.config activo. Suba los archivos,
   no la carpeta. Los nombres V608 son nuevos.
2. Guarde una copia local del web.config actual. Edite solo el nombre del
   programa que carga la aplicacion en el elemento aspNetCore:
   - Si processPath apunta al EXE actual: use .\RegistroAgencias.SqlServer.V608.exe
   - Si processPath es dotnet: conserve processPath y apunte arguments a
     .\RegistroAgencias.SqlServer.V608.dll, conservando otros argumentos.
   Conserve el resto de la configuracion y guarde web.config al final.
   IIS puede recargar la aplicacion automaticamente. No hace falta pulsar Detener.
3. Confirme /api/health y revise que /api/version indique
   RegistroAgencias.SqlServer.V608 en el campo assembly. Con una sesion de
   Soporte, abra el panel y verifique que carguen sus contadores.

Reversion: vuelva a apuntar al programa anterior en web.config. Conserve los
archivos anteriores hasta comprobar el cambio.

Incluye solo archivos nuevos del servidor. Los archivos web V607 y el esquema
de la base de datos se conservan.
'@)
    } finally { $writer.Dispose() }
} finally { $archive.Dispose() }

$check = [IO.Compression.ZipFile]::OpenRead($partial)
try {
    if ($check.Entries.Count -ne 5) { throw 'Unexpected number of ZIP entries.' }
    foreach ($file in $files) {
        $entry = $check.GetEntry('SUBIR_JUNTO_A_WEB_CONFIG/'+$file.Name)
        $stream = $entry.Open()
        try {
            if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
                throw "Invalid file: $($file.Name)"
            }
        } finally { $stream.Dispose() }
    }
} finally { $check.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination
Write-Output $destination
