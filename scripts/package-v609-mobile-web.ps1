param([switch]$Grouped,[switch]$BottomOnly)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = 'outputs/V607_RESTAURAR_ASIGNACION_ALMACEN_20261127160055449.zip'
if ($BottomOnly) { $Grouped = $true }
$version = if ($BottomOnly) { 'V611' } elseif ($Grouped) { 'V610' } else { 'V609' }
$release = if ($BottomOnly) { 'V611-MOVIL-NAVEGACION-INFERIOR' } elseif ($Grouped) { 'V610-MOVIL-MARCA-Y-CONFIGURACION' } else { 'V609-USABILIDAD-MOVIL' }
$assetSuffix = "-$version.js"
$previous = 'V607-RESTAURAR-ASIGNACION-ALMACEN'
$styles = [IO.File]::ReadAllText((Resolve-Path 'src/portal-mobile-usability.css').Path)
if ($BottomOnly) { $styles += "`n" + [IO.File]::ReadAllText((Resolve-Path 'src/portal-mobile-bottom-navigation.css').Path) }
$asset = "assets/portal-mobile-usability-$version.css"
$staging = Join-Path ([IO.Path]::GetTempPath()) ('monster-mobile-'+[guid]::NewGuid().ToString('N')+'.zip')
$destination = "outputs/${version}_MOVIL_INCREMENTAL_$((Get-Date).ToString('yyyyMMddHHmmssfff')).zip"

function Write-Text($archive,$name,$value) {
    $entry = $archive.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Read-Text($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}

$source = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $base).Path)
$target = [IO.Compression.ZipFile]::Open($staging,[IO.Compression.ZipArchiveMode]::Create)
try {
    $html = 0
    $markers = 0
    $entries = 0
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        $name = $entry.FullName
        if ($name -match '^wwwroot/(?:wwwroot/)?index\.html$') {
            $original = '<meta name="app-release" content="'+$previous+'"'
            $value = Read-Text $entry
            if (!$value.Contains($original) -or !$value.Contains('</head>')) { throw "Unexpected entry point in $name" }
            $value = $value.Replace($original,('<meta name="app-release" content="'+$release+'"'))
            if ($Grouped) { $value = $value.Replace('-V607.js',$assetSuffix).Replace($previous,$release) }
            $value = $value.Replace('</head>',('<link rel="stylesheet" href="/'+$asset+'">'+"`n</head>"))
            Write-Text $target $name $value
            $html++
        } elseif ($name -match '^wwwroot/(?:wwwroot/)?version-web\.json$') {
            $value = Read-Text $entry
            if (($value | ConvertFrom-Json).release -ne $previous) { throw "Unexpected previous version in $name" }
            $value = $value.Replace($previous,$release)
            $value = $value.Replace('"changes": [','"changes": ['+"`n    `"mobile-navigation-and-operational-controls-$version`",")
            Write-Text $target $name $value
            $markers++
        } elseif ($Grouped -and $name -match '^wwwroot/(?:wwwroot/)?assets/[^/]+-V607\.js$') {
            $value = (Read-Text $entry).Replace('-V607.js',$assetSuffix).Replace($previous,$release)
            if ($entry.Name -eq 'index-V599-UNICO-V607.js') {
                $OutputEncoding = [Text.UTF8Encoding]::new($false)
                [Console]::OutputEncoding = $OutputEncoding
                $patchArgs = @('scripts/patch-v610-mobile-entry.cjs')
                if ($BottomOnly) { $patchArgs += '--bottom-only' }
                $value = ($value | & node @patchArgs) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$value.Contains('mobile-settings-links')) { throw "Entry point patch failed: $name" }
                $entries++
            }
            Write-Text $target ($name.Replace('-V607.js',$assetSuffix)) $value
        } else {
            $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
            $input = $entry.Open()
            $output = $copy.Open()
            try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
        }
    }
    if ($html -ne 2 -or $markers -ne 2 -or ($Grouped -and $entries -ne 2)) { throw 'Both web roots must be updated.' }
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        Write-Text $target ($root+$asset) $styles
    }
} finally { $target.Dispose(); $source.Dispose() }

try {
    & (Join-Path $PSScriptRoot 'package-monster-live-delta.ps1') -BaseZip $base -NextZip $staging -OutputZip $destination
} finally {
    Remove-Item -LiteralPath $staging
}
