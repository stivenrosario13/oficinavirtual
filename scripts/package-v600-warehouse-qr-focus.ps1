$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item -LiteralPath 'outputs/V599_SELLOS_Y_PERMISOS_DOBLE_RUTA_20261125161705934.zip'
$previous = 'V599-SELLOS-Y-PERMISOS-FORMULARIOS-20261125'
$version = 'V600'
$release = 'V600-CORRECCION-LECTOR-QR-ALMACEN-20261126'
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$destination = Join-Path (Resolve-Path 'outputs').Path "${version}_CORRECCION_LECTOR_QR_ALMACEN_DOBLE_RUTA_$stamp.zip"
$partial = "$destination.partial"

function Read-Text($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Text($archive,[string]$name,[string]$value) {
    $entry = $archive.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}

$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$target = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
$renames = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
$patched = 0
try {
    foreach ($entry in $source.Entries) {
        if ($entry.FullName -cmatch '^wwwroot/(?:wwwroot/)?assets/[^/]+\.js$') {
            $renames[$entry.Name] = $entry.Name.Substring(0,$entry.Name.Length-3)+"-$version.js"
        }
    }
    $assetReference = [regex]'(?<![\w.-])[A-Za-z0-9._-]+\.js(?![\w.-])'
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        $name = $entry.FullName
        if ($renames.ContainsKey($entry.Name)) {
            $name = $name.Substring(0,$name.LastIndexOf('/')+1)+$renames[$entry.Name]
        }
        if ($entry.Name -match '\.(?:html|js|json|txt)$') {
            $original = Read-Text $entry
            $value = $original.Replace($previous,$release)
            $value = $assetReference.Replace($value,[Text.RegularExpressions.MatchEvaluator]{
                param($match)
                if ($renames.ContainsKey($match.Value)) { return $renames[$match.Value] }
                return $match.Value
            })
            if ($entry.Name -eq 'version-web.json') {
                $value = $value.Replace('"changes": [','"changes": ['+"`r`n    `"warehouse-qr-first-focus-and-enter-to-receiver-v600-20261126`",")
            }
            if ($entry.Name -like 'WarehousePdfRequests-*.js') {
                $refBefore = 'E=n.useRef(null),w=n.useRef(!1)'
                $refAfter = 'E=n.useRef(null),R=n.useRef(null),w=n.useRef(!1)'
                $fieldsBefore = 'e.jsxs("label",{children:["Nombre de quien recibe",e.jsx("input",{autoFocus:!0,required:!0,minLength:3,maxLength:160,value:t,onChange:l=>u(l.target.value),onKeyDown:l=>{var v;l.key==="Enter"&&(l.preventDefault(),(v=E.current)==null||v.focus())},placeholder:"Persona que retira el equipo"})]}),e.jsxs("label",{children:["Escanear QR del formulario o del sello AUTORIZADO",e.jsx("input",{ref:E,required:!0,"data-warehouse-scanner":"true",autoComplete:"off",value:p,onFocus:l=>l.currentTarget.select(),onChange:l=>{d(l.target.value),h("")},placeholder:"Escanea el formulario de esta solicitud y confirma con Enter"})]}),e.jsx("p",{children:"Puedes escanear el QR principal del formulario o el QR del sello autorizado. El QR debe corresponder a esta tarjeta. Al confirmar, se registra el retiro y se actualiza el comprobante con los sellos de entregado y recibido."})'
                $fieldsAfter = 'e.jsxs("label",{children:["Escanear QR del formulario o del sello AUTORIZADO",e.jsx("input",{ref:E,autoFocus:!0,required:!0,"data-warehouse-scanner":"true",autoComplete:"off",maxLength:2048,value:p,onFocus:l=>l.currentTarget.select(),onChange:l=>{d(l.target.value),h("")},onKeyDown:l=>{var v;l.key==="Enter"&&l.currentTarget.value.trim()&&(l.preventDefault(),(v=R.current)==null||v.focus())},placeholder:"Escanea el formulario de esta solicitud y confirma con Enter"})]}),e.jsxs("label",{children:["Nombre de quien recibe",e.jsx("input",{ref:R,required:!0,minLength:3,maxLength:160,value:t,onChange:l=>u(l.target.value),onKeyDown:l=>{var v;l.key==="Enter"&&!p.trim()&&(l.preventDefault(),(v=E.current)==null||v.focus())},placeholder:"Persona que retira el equipo"})]}),e.jsx("p",{children:"Escanea primero el QR principal del formulario o el QR del sello autorizado. Al recibir Enter, el sistema pasará al nombre de quien recibe. El QR debe corresponder a esta tarjeta."})'
                if ([regex]::Matches($value,[regex]::Escape($refBefore)).Count -ne 1 -or [regex]::Matches($value,[regex]::Escape($fieldsBefore)).Count -ne 1) {
                    throw "No coincide el diálogo QR compilado: $($entry.FullName)"
                }
                $value = $value.Replace($refBefore,$refAfter).Replace($fieldsBefore,$fieldsAfter)
                $patched++
            }
            Write-Text $target $name $value
            continue
        }
        $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }
    if ($patched -ne 2) { throw "Se esperaban las dos rutas de Monster y se corrigieron $patched." }
    foreach ($prefix in @('','wwwroot/')) {
        Write-Text $target ($prefix+"LEEME_ACTUALIZAR_$version.txt") @"
ACTUALIZACIÓN $version · CORRECCIÓN DEL LECTOR QR DE ALMACÉN · MONSTER ASP

1. Detenga el sitio y guarde una copia de la publicación actual.
2. Extraiga este ZIP en la misma carpeta donde instaló la actualización V599.
3. Confirme todos los reemplazos, inicie el sitio y recargue con Ctrl+F5.

Corrección: Retiro de equipo por QR abre directamente el campo del lector.
Al escanear y recibir Enter, el foco pasa al nombre de quien recibe.
El retiro continúa exigiendo una solicitud autorizada, equipos asignados y el QR de la misma tarjeta.

Incluye las dos rutas de Monster ASP y conserva todo el contenido del paquete V599.
No contiene web.config, appsettings, .env, Data, App_Data, uploads, logs ni bases de datos.
No requiere cambios SQL.

$release
"@
    }
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    foreach ($prefix in @('wwwroot/','wwwroot/wwwroot/')) {
        $module = @($archive.Entries | Where-Object {$_.FullName -like ($prefix+'assets/WarehousePdfRequests-*-V600.js')})
        if ($module.Count -ne 1) { throw "Falta el módulo único de Almacén en $prefix" }
        $text = Read-Text $module[0]
        foreach ($expected in @('maxLength:2048','ref:R,required:!0','Escanea primero el QR','R.current')) {
            if (!$text.Contains($expected)) { throw "Falta la corrección $expected en $($module[0].FullName)" }
        }
        foreach ($required in @('index.html','version-web.json')) {
            if (!$archive.GetEntry($prefix+$required)) { throw "Falta $prefix$required" }
        }
    }
    foreach ($instruction in @("LEEME_ACTUALIZAR_$version.txt","wwwroot/LEEME_ACTUALIZAR_$version.txt")) {
        if (!$archive.GetEntry($instruction)) { throw "Falta $instruction" }
    }
    if ($archive.Entries | Where-Object {$_.FullName -match '(^|/)(\.env|appsettings|web\.config|App_Data|uploads|logs|Data)(/|$)'}) {
        throw 'El paquete contiene configuración o datos privados.'
    }
    $entries = $archive.Entries.Count
} finally { $archive.Dispose() }

$hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt","$hash  $([IO.Path]::GetFileName($destination))`r`n",[Text.UTF8Encoding]::new($false))
[pscustomobject]@{Zip=$destination;Bytes=(Get-Item $destination).Length;Entries=$entries;SHA256=$hash;Base=$base.Name;Release=$release} | ConvertTo-Json -Depth 3
