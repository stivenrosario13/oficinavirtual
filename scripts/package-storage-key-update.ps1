param(
    [string]$OutputName = 'ACTUALIZAR_STORAGE_KEY_MONSTER_20261123.zip'
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$template = Join-Path $root 'outputs/_publish_v500_double_route_20261109172034/web.config'
$environmentFile = Join-Path $root '.env.local'
$destination = Join-Path $root "outputs/$OutputName"

if (!(Test-Path -LiteralPath $template)) {
    throw 'No se encontro la plantilla segura de web.config.'
}

$keyLine = Get-Content -LiteralPath $environmentFile |
    Where-Object { $_ -match '^STORAGE_KEY=' } |
    Select-Object -First 1
$key = if ($null -eq $keyLine) { '' } else { $keyLine.Substring('STORAGE_KEY='.Length).Trim() }
if ([string]::IsNullOrWhiteSpace($key)) {
    throw 'STORAGE_KEY esta vacio.'
}

$xml = [xml](Get-Content -Raw -LiteralPath $template)
$aspNetCore = $xml.configuration.location.'system.webServer'.aspNetCore
$aspNetCore.processPath = '.\RegistroAgencias.SqlServer.V554.exe'
$credential = $aspNetCore.environmentVariables.environmentVariable |
    Where-Object { $_.name -eq 'STORAGE_KEY' } |
    Select-Object -First 1
if ($null -eq $credential) {
    throw 'La plantilla no contiene STORAGE_KEY.'
}
$credential.value = $key
$enabled = $aspNetCore.environmentVariables.environmentVariable |
    Where-Object { $_.name -eq 'STORAGE_ENABLED' } |
    Select-Object -First 1
if ($null -ne $enabled) {
    $enabled.value = 'true'
}

$settings = [Xml.XmlWriterSettings]::new()
$settings.Encoding = [Text.UTF8Encoding]::new($false)
$settings.Indent = $true
$builder = [Text.StringBuilder]::new()
$writer = [Xml.XmlWriter]::Create($builder, $settings)
try {
    $xml.Save($writer)
} finally {
    $writer.Dispose()
}
$config = $builder.ToString()

$instructions = @'
ACTUALIZACION DE CREDENCIAL DE ALMACENAMIENTO - MONSTERASP

1. Este ZIP es confidencial: contiene la credencial privada del almacenamiento.
2. Deten el sitio en MonsterASP.
3. Haz una copia del web.config actual.
4. Extrae este ZIP EN LA MISMA CARPETA DONDE ESTA el web.config actual y confirma el reemplazo.
5. No lo extraigas dentro de la carpeta interna wwwroot que contiene index.html y assets.
6. Inicia o reinicia el sitio.
7. Comprueba que los PDF e imagenes carguen correctamente.

El paquete activa STORAGE_ENABLED y configura el ejecutable compatible V554.
Al iniciar, la aplicacion conserva una copia privada en App_Data/storage-credentials.json.
No incluye base de datos, interfaz, archivos subidos ni otros secretos.
'@

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
if (Test-Path -LiteralPath $destination) {
    Remove-Item -LiteralPath $destination -Force
}
$archive = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Create)
try {
    $entry = $archive.CreateEntry('web.config', [IO.Compression.CompressionLevel]::Optimal)
    $stream = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $stream.Write($config) } finally { $stream.Dispose() }

    $entry = $archive.CreateEntry('LEEME_ACTUALIZAR_STORAGE_KEY.txt', [IO.Compression.CompressionLevel]::Optimal)
    $stream = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $stream.Write($instructions) } finally { $stream.Dispose() }
} finally {
    $archive.Dispose()
}

[pscustomobject]@{
    Zip = $destination
    Bytes = (Get-Item -LiteralPath $destination).Length
    SHA256 = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
} | ConvertTo-Json -Compress
