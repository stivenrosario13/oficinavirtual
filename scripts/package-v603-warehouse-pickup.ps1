$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item 'outputs/V602_PRECARGA_FORMULARIOS_Y_RETIRO_QR_DOBLE_RUTA_20261126152150764.zip'
$previous = 'V602-PRECARGA-FORMULARIOS-Y-RETIRO-QR-ALMACEN-20261126'
$release = 'V603-RETIRO-QR-Y-CACHE-ALMACEN-20261126'
$destination = Join-Path $base.DirectoryName ("V603_RETIRO_QR_ALMACEN_DOBLE_RUTA_{0}.zip" -f (Get-Date -Format yyyyMMddHHmmssfff))
$partial = "$destination.partial"

function Read-Text($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Write-Text($archive, [string]$name, [string]$value) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}

function Replace-Once([string]$value, [string]$before, [string]$after) {
    if ([regex]::Matches($value, [regex]::Escape($before)).Count -ne 1) {
        throw "Expected one occurrence: $before"
    }
    return $value.Replace($before, $after)
}

$component = (& node -p "require('typescript').transpileModule(require('fs').readFileSync('src/components/vite/WarehouseRequestPickupButton.tsx','utf8'),{compilerOptions:{target:9,module:99,jsx:4}}).outputText") -join "`n"
if ($LASTEXITCODE -ne 0 -or !$component.Contains('element.showModal()')) { throw 'Pickup component did not compile.' }
$component = [regex]::Replace($component, '(?m)^import [^\r\n]+\r?\n', '')
$aliases = 'const fetch=A,{useEffect,useRef,useState}=n,ScanBarcode=ue,X=pe,{jsx:_jsx,jsxs:_jsxs,Fragment:_Fragment}=e;'
$component = Replace-Once $component 'export default function WarehouseRequestPickupButton({ item, onCompleted }) {' ("function Ue({ item, onCompleted }) {`n    " + $aliases)
$styles = Get-Content -LiteralPath 'src/components/vite/warehouseFulfillment.css' | Where-Object { $_.StartsWith('.warehouse-pickup-native') }
if (@($styles).Count -ne 2) { throw 'Native pickup styles missing.' }

$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$target = [IO.Compression.ZipFile]::Open($partial, [IO.Compression.ZipArchiveMode]::Create)
try {
    $names = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
    foreach ($entry in $source.Entries) {
        if ($entry.FullName -cmatch '^wwwroot/(?:wwwroot/)?assets/[^/]+\.(js|css)$') {
            $extension = [IO.Path]::GetExtension($entry.Name)
            $names[$entry.Name] = [IO.Path]::GetFileNameWithoutExtension($entry.Name) + '-V603' + $extension
        }
    }
    $pattern = [regex]::new((($names.Keys | ForEach-Object { [regex]::Escape($_) }) -join '|'))
    $replaceName = [Text.RegularExpressions.MatchEvaluator]{ param($match) $names[$match.Value] }
    $components = 0
    $styled = 0
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        $name = $pattern.Replace($entry.FullName, $replaceName)
        if ($entry.Name -match '\.(html|js|css|json)$') {
            $value = (Read-Text $entry).Replace($previous, $release)
            if ($entry.Name -cmatch '^WarehousePdfRequests-.+\.js$') {
                $value = Replace-Once $value 'import{r as Te}from"./index-CGv45QiW-V589-V590-V599.js";' ''
                $start = $value.IndexOf('function Ue(')
                $end = $value.IndexOf('function Fe(', $start)
                if ($start -lt 0 -or $end -le $start) { throw 'Pickup component boundary missing.' }
                $value = $value.Substring(0,$start) + $component + "`n" + $value.Substring($end)
                $value = Replace-Once $value 'jsx(Ue,{item:a,onCompleted:async Q=>{await R(),f(Q)}})' 'jsx(Ue,{item:a,onCompleted:async Q=>{f(Q)}})'
                $components++
            }
            if ($entry.Name -eq 'InstitutionalDocumentDetail-BIWk7sKO.css') {
                $value += "`n" + ($styles -join "`n")
                $styled++
            }
            if ($entry.Name -eq 'version-web.json') {
                $value = $value.Replace('"changes": [', '"changes": [' + "`n    `"warehouse-native-pickup-and-fresh-immutable-asset-names-v603`",")
            }
            Write-Text $target $name ($pattern.Replace($value, $replaceName))
        } else {
            $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
            $input = $entry.Open()
            $output = $copy.Open()
            try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
        }
    }
    if ($components -ne 2 -or $styled -ne 2) { throw 'Both web roots must contain the update.' }
    Write-Text $target 'LEEME_ACTUALIZAR_V603.txt' "Extraiga sobre la publicacion V602 conservando la configuracion del sitio. Incluye las dos rutas wwwroot. Release: $release"
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination
$hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt", "$hash  $([IO.Path]::GetFileName($destination))`r`n")
Write-Output $destination
