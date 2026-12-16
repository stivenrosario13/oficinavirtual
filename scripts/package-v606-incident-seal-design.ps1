$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$base = Get-Item 'outputs/V605_DOBLE_AUTORIZACION_INCIDENTES_20261126174746295.zip'
$previous = 'V605-DOBLE-AUTORIZACION-INCIDENTES-20261126'
$release = 'V606-SELLOS-INSTITUCIONALES-INCIDENTES-20261126'
$destination = Join-Path $base.DirectoryName ('V606_SELLOS_INSTITUCIONALES_INCIDENTES_{0}.zip' -f (Get-Date -Format yyyyMMddHHmmssfff))
$compiled = (& node scripts/build-v606-seal-renderer.cjs) | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or !$compiled.renderer -or !$compiled.layout) { throw 'Could not compile institutional seal.' }
$render = 'xe=(()=>{const item=r,rgb=l,sealColor=W,pale=De,sealLabel=de,blue=z,navy=u,brand=b,bold=o,font=s,qr=M,fit=X,sealActor=ue,sealTime=ce,finalDecision=ae;return ' + $compiled.renderer + '})()'

function Read-Text($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Text($archive, $name, $value) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}

$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$target = [IO.Compression.ZipFile]::Open("$destination.partial", [IO.Compression.ZipArchiveMode]::Create)
try {
    $patched = 0
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        $name = $entry.FullName.Replace('-V605.js','-V606.js')
        if ($entry.Name -match '\.(js|html|json)$') {
            $value = (Read-Text $entry).Replace($previous,$release).Replace('-V605.js','-V606.js')
            if ($entry.Name -match '^InstitutionalDocumentDetail-.*\.js$') {
                $prefixEnd = $value.IndexOf('import{')
                if (!$value.StartsWith('function drawIncidentDecisionSeals(') -or $prefixEnd -lt 1) { throw "Unknown seal layout in $name" }
                $value = $compiled.layout + "`n" + $value.Substring($prefixEnd)
                $start = $value.IndexOf('xe=(i,g,p,j,O)=>{')
                $end = $value.IndexOf(';S&&xe(', $start)
                $hook = 'drawIncidentDecisionSeals(n,r.administrativeRequest.formData,i,{font:s,bold:o,brand:b,qr:M,rgb:l},r.status)'
                if ($start -lt 0 -or $end -le $start -or !$value.Contains($hook)) { throw "Unknown renderer in $name" }
                $value = ($value.Substring(0,$start) + $render + $value.Substring($end)).Replace($hook,'drawIncidentDecisionSeals(n,r.administrativeRequest.formData,i,l,r.status,xe)')
                $patched++
            }
            if ($entry.Name -eq 'version-web.json') {
                $value = $value.Replace('"changes": [','"changes": [' + "`n    `"incident-two-original-institutional-seals-v606`",")
            }
            Write-Text $target $name $value
            continue
        }
        $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open()
        $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }
    if ($patched -ne 4) { throw "Expected both receipt modules in both web roots. Patched: $patched" }
    Write-Text $target 'LEEME_ACTUALIZAR_V606.txt' 'Actualice sobre V605. Este paquete restaura el formato institucional de los dos sellos de incidentes. Conserva el servidor V605 y la configuracion existente de Monster ASP.'
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath "$destination.partial" -Destination $destination
$hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt","$hash  $([IO.Path]::GetFileName($destination))`r`n")
Write-Output $destination
