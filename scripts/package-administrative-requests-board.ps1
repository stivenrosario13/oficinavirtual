$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item -LiteralPath 'outputs/V587_FLUJO_CHEQUES_DOBLE_RUTA_20261124172700151.zip'
$oldRelease = 'V587-DISENO-ORIGINAL-FLUJO-CHEQUES-20261124'
$release = 'V588-FORMULARIOS-ADMINISTRATIVOS-20261124'
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$destination = Join-Path (Resolve-Path 'outputs').Path "V588_FORMULARIOS_ADMINISTRATIVOS_DOBLE_RUTA_$stamp.zip"
$build = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) "admin-forms-$stamp")
& node scripts/build-administrative-requests-board.mjs $build.FullName
if ($LASTEXITCODE -ne 0) { throw 'La bandeja no se pudo compilar.' }

function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive, $name, $value) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-Requests([string]$value) {
    $start = 'children:[e.jsxs("header",{className:"mc-page-heading"'
    $end = ',Me&&e.jsx(ha,{session:d'
    $first = $value.IndexOf($start)
    $last = $value.IndexOf($end)
    if ($first -lt 0 -or $last -le $first) { throw 'No se encontró la bandeja original.' }
    $board = @'
children:[he&&e.jsx("p",{className:"mw-error",role:"alert",children:he}),e.jsx(__RequestsBoard,{
items:S,loading:q,refreshing:$,showChecks:__showChecks,gasolineOnly:o,incidentOnly:c,department:k,
title:c?"Informes de incidentes":o?"Gasolina · gasto diario":p==="SUPERVISION"?"Contratos y renovaciones":"Formularios administrativos",
createLabel:c?"Nuevo informe":o?"Registrar gasolina":p==="SUPERVISION"?"Nueva solicitud de contrato":"Nueva solicitud",
onCreate:()=>{B(null);V(true)},onRefresh:C,onOpen:Be,onEdit:ze,
canEdit:row=>!!row.canEditAdministrativeForm&&Ye(we(row)),onArchive:u?Qe:void 0,busy:D,onDeliver:_e,
canDeliver:row=>!O(row)&&!__isBenefits(row)&&row.administrativeRequest?.formType!=="INCIDENT_REPORT"&&u&&(d.role==="Administrator"||d.role==="Administrative")&&row.status==="approved"&&!row.administrativeDelivery,
onPdf:be},g)
'@
    $value = $value.Substring(0,$first)+$board.TrimEnd()+$value.Substring($last)
    $detail = 'return z?e.jsx(He,{item:z,incidentOperatorAccess:R,onBack:()=>G(null),onChanged:Ge}):e.jsxs("section",{className:'
    $endOfRequests = '})]});}function Da('
    if (!$value.Contains($detail) -or !$value.Contains($endOfRequests)) { throw 'No se encontró el detalle del formulario.' }
    $value = $value.Replace($detail,'return e.jsxs(e.Fragment,{children:[z&&e.jsx(He,{item:z,incidentOperatorAccess:R,onBack:()=>G(null),onChanged:Ge}),e.jsxs("section",{hidden:!!z,className:')
    $value = $value.Replace($endOfRequests,'})]})]});}function Da(')
    'import {AdministrativeRequestsBoard as __RequestsBoard} from "./administrative-requests-board-V588.js";'+$value
}

$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$partial = "$destination.partial"
$target = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
try {
    $replacements = @{'V587-UNICO.js'='V588-UNICO.js'}
    foreach ($entry in $source.Entries) {
        if ($entry.Name -like 'AdministrativeRequests-*-V587.js') {
            $replacements[$entry.Name] = $entry.Name.Replace('-V587.js','-V588.js')
        }
    }
    if ($replacements.Count -lt 2) { throw 'No hay módulos de solicitudes para actualizar.' }
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        $name = $entry.FullName
        foreach ($file in $replacements.Keys) { $name = $name.Replace($file,$replacements[$file]) }
        if ($entry.Name -match '\.(?:html|js|json)$') {
            $original = Read-Entry $entry
            $value = $original.Replace($oldRelease,$release)
            if ($entry.Name -like 'AdministrativeRequests-*-V587.js') { $value = Update-Requests $value }
            foreach ($file in $replacements.Keys) { $value = $value.Replace($file,$replacements[$file]) }
            if ($entry.Name -eq 'index.html') { $value = $value.Replace('</head>','<link rel="stylesheet" href="/assets/administrative-requests-board-V588.css"></head>') }
            if ($value -cne $original -or $name -cne $entry.FullName) {
                Write-Entry $target $name $value
                continue
            }
        }
        $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open()
        $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }
    foreach ($prefix in @('wwwroot/','wwwroot/wwwroot/')) {
        $js = Join-Path $build.FullName 'administrative-requests-board-V588.js'
        $css = (Resolve-Path 'src/components/vite/administrativeRequestsBoard.css').Path
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target,$js,($prefix+'assets/administrative-requests-board-V588.js'))
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target,$css,($prefix+'assets/administrative-requests-board-V588.css'))
    }
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination
Get-Item -LiteralPath $destination
