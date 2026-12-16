$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item -LiteralPath 'outputs/V599_SELLOS_Y_PERMISOS_DOBLE_RUTA_20261125161705934.zip'
$previous = 'V599-SELLOS-Y-PERMISOS-FORMULARIOS-20261125'
$version = 'V601'
$release = 'V601-PORTAL-Y-LECTOR-QR-ALMACEN-20261126'
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$destination = Join-Path (Resolve-Path 'outputs').Path "${version}_PORTAL_Y_LECTOR_QR_ALMACEN_DOBLE_RUTA_$stamp.zip"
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
$warehouseEntries = @($source.Entries | Where-Object {$_.FullName -cmatch '^wwwroot/(?:wwwroot/)?assets/WarehousePdfRequests-[^/]+\.js$'})
if ($warehouseEntries.Count -ne 2 -or $warehouseEntries[0].Name -ne $warehouseEntries[1].Name) { $source.Dispose(); throw 'No se encontraron las dos copias del módulo de Almacén.' }
$warehouseOld = $warehouseEntries[0].Name
$warehouseNew = $warehouseOld.Substring(0,$warehouseOld.Length-3)+"-$version.js"
$portalName = 'index-CGv45QiW-V589-V590-V599.js'
$target = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
$patched = 0
try {
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        $name = if ($entry.Name -eq $warehouseOld) {
            $entry.FullName.Substring(0,$entry.FullName.LastIndexOf('/')+1)+$warehouseNew
        } else { $entry.FullName }
        if ($entry.Name -match '\.(?:html|js|json|txt)$') {
            $value = (Read-Text $entry).Replace($previous,$release).Replace($warehouseOld,$warehouseNew)
            if ($entry.Name -eq 'version-web.json') {
                $value = $value.Replace('"changes": [','"changes": ['+"`r`n    `"warehouse-react-dom-portal-and-qr-first-focus-v601-20261126`",")
            }
            if ($entry.Name -eq $warehouseOld) {
                $badPortal = 'import{r as Te}from"./index-V599-UNICO.js?v='+$release+'";'
                $goodPortal = 'import{r as Te}from"./'+$portalName+'";'
                $refBefore = 'E=n.useRef(null),w=n.useRef(!1)'
                $refAfter = 'E=n.useRef(null),R=n.useRef(null),w=n.useRef(!1)'
                $fieldsBefore = 'e.jsxs("label",{children:["Nombre de quien recibe",e.jsx("input",{autoFocus:!0,required:!0,minLength:3,maxLength:160,value:t,onChange:l=>u(l.target.value),onKeyDown:l=>{var v;l.key==="Enter"&&(l.preventDefault(),(v=E.current)==null||v.focus())},placeholder:"Persona que retira el equipo"})]}),e.jsxs("label",{children:["Escanear QR del formulario o del sello AUTORIZADO",e.jsx("input",{ref:E,required:!0,"data-warehouse-scanner":"true",autoComplete:"off",value:p,onFocus:l=>l.currentTarget.select(),onChange:l=>{d(l.target.value),h("")},placeholder:"Escanea el formulario de esta solicitud y confirma con Enter"})]}),e.jsx("p",{children:"Puedes escanear el QR principal del formulario o el QR del sello autorizado. El QR debe corresponder a esta tarjeta. Al confirmar, se registra el retiro y se actualiza el comprobante con los sellos de entregado y recibido."})'
                $fieldsAfter = 'e.jsxs("label",{children:["Escanear QR del formulario o del sello AUTORIZADO",e.jsx("input",{ref:E,autoFocus:!0,required:!0,"data-warehouse-scanner":"true",autoComplete:"off",maxLength:2048,value:p,onFocus:l=>l.currentTarget.select(),onChange:l=>{d(l.target.value),h("")},onKeyDown:l=>{var v;l.key==="Enter"&&l.currentTarget.value.trim()&&(l.preventDefault(),(v=R.current)==null||v.focus())},placeholder:"Escanea el formulario de esta solicitud y confirma con Enter"})]}),e.jsxs("label",{children:["Nombre de quien recibe",e.jsx("input",{ref:R,required:!0,minLength:3,maxLength:160,value:t,onChange:l=>u(l.target.value),onKeyDown:l=>{var v;l.key==="Enter"&&!p.trim()&&(l.preventDefault(),(v=E.current)==null||v.focus())},placeholder:"Persona que retira el equipo"})]}),e.jsx("p",{children:"Escanea primero el QR principal del formulario o el QR del sello autorizado. Al recibir Enter, el sistema pasará al nombre de quien recibe. El QR debe corresponder a esta tarjeta."})'
                foreach ($required in @($badPortal,$refBefore,$fieldsBefore)) {
                    if ([regex]::Matches($value,[regex]::Escape($required)).Count -ne 1) { throw "No coincide la sección compilada en $($entry.FullName)" }
                }
                $value = $value.Replace($badPortal,$goodPortal).Replace($refBefore,$refAfter).Replace($fieldsBefore,$fieldsAfter)
                $patched++
            }
            Write-Text $target $name $value
            continue
        }
        $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }
    if ($patched -ne 2) { throw "Se esperaban dos módulos corregidos y se obtuvieron $patched." }
    foreach ($prefix in @('','wwwroot/')) {
        Write-Text $target ($prefix+"LEEME_ACTUALIZAR_$version.txt") @"
ACTUALIZACIÓN $version · PORTAL Y LECTOR QR DE ALMACÉN · MONSTER ASP

1. Detenga el sitio y guarde una copia de la publicación actual.
2. Extraiga este ZIP sobre la instalación actual. Puede reemplazar V600 directamente.
3. Confirme todos los reemplazos, inicie el sitio y recargue con Ctrl+F5.

Corrige el error “createPortal is not a function” al abrir Retiro de equipo por QR.
El diálogo abre directamente el campo QR y, al recibir Enter, pasa al nombre de quien recibe.

Incluye las dos rutas de Monster ASP y conserva todas las funciones de V599.
No contiene web.config, appsettings, .env, Data, App_Data, uploads, logs ni bases de datos.
No requiere cambios SQL.

$release
"@
    }
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination

$archive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $allNames = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($entry in $archive.Entries) { [void]$allNames.Add($entry.FullName) }
    foreach ($prefix in @('wwwroot/','wwwroot/wwwroot/')) {
        $module = $archive.GetEntry($prefix+'assets/'+$warehouseNew)
        $portal = $archive.GetEntry($prefix+'assets/'+$portalName)
        if (!$module -or !$portal) { throw "Falta el módulo o el adaptador react-dom en $prefix" }
        $text = Read-Text $module
        foreach ($expected in @(('from"./'+$portalName+'"'),'maxLength:2048','ref:R,required:!0','Escanea primero el QR','R.current')) {
            if (!$text.Contains($expected)) { throw "Falta $expected en $($module.FullName)" }
        }
        if ($text.Contains('import{r as Te}from"./index-V599-UNICO.js')) { throw 'createPortal continúa apuntando al módulo principal.' }
        $portalText = Read-Text $portal
        if (!$portalText.Contains('var a=r();export{a as r}')) { throw 'El adaptador react-dom no exporta el portal esperado.' }
        foreach ($required in @('index.html','version-web.json')) {
            if (!$archive.GetEntry($prefix+$required)) { throw "Falta $prefix$required" }
        }
    }
    foreach ($entry in $archive.Entries | Where-Object {$_.Name -like '*.js'}) {
        $text = Read-Text $entry
        foreach ($match in [regex]::Matches($text,'(?:from|import\()["'']\./(?<file>[^"'']+\.js)(?:\?[^"'']*)?["'']')) {
            $folder = $entry.FullName.Substring(0,$entry.FullName.LastIndexOf('/')+1)
            $dependency = $folder+$match.Groups['file'].Value
            if (!$allNames.Contains($dependency)) { throw "Referencia faltante: $($entry.FullName) -> $dependency" }
        }
    }
    if ($archive.Entries | Where-Object {$_.FullName -match '(^|/)(\.env|appsettings|web\.config|App_Data|uploads|logs|Data)(/|$)'}) { throw 'El paquete contiene configuración o datos privados.' }
    $entries = $archive.Entries.Count
} finally { $archive.Dispose() }

$hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt","$hash  $([IO.Path]::GetFileName($destination))`r`n",[Text.UTF8Encoding]::new($false))
[pscustomobject]@{Zip=$destination;Bytes=(Get-Item $destination).Length;Entries=$entries;SHA256=$hash;Base=$base.Name;Release=$release} | ConvertTo-Json -Depth 3
