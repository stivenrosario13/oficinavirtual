param(
    [string]$PackageVersion = 'V566',
    [string]$Release = 'V566-RECARGA-VISOR-PDF-DISENO-V561-20261123',
    [bool]$IncludeFrontend = $true,
    [string]$ApprovedFrontendZip = 'outputs/V561_ACTUALIZACION_COLOR_PRESTACIONES_SOBRE_V560_20261121144233.zip'
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $root
Add-Type -AssemblyName System.IO.Compression.FileSystem

$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$stage = Join-Path $root "outputs/_stage_storage_fallback_$stamp"
$zip = Join-Path $root "outputs/${PackageVersion}_PDF_SQL_SIN_CAMBIAR_DISENO_V561_$stamp.zip"
New-Item -ItemType Directory -Path $stage -Force | Out-Null

foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
    $publish = Join-Path $root "outputs/_publish_storage_${assembly}_$stamp"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly'
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }

    foreach ($file in Get-ChildItem -LiteralPath $publish -Recurse -File) {
        $relative = $file.FullName.Substring($publish.Length + 1).Replace('\', '/')
        if ($relative -match '(^|/)(wwwroot|Data|App_Data|uploads|logs)/') { continue }
        if ($relative -notmatch '\.(dll|exe)$|\.(deps|runtimeconfig)\.json$') { continue }
        $target = Join-Path $stage $relative
        New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
        Copy-Item -LiteralPath $file.FullName -Destination $target -Force
    }
}

if ($IncludeFrontend) {
    $approvedZipPath = Join-Path $root $ApprovedFrontendZip
    $approvedArchive = [IO.Compression.ZipFile]::OpenRead($approvedZipPath)
    try {
        foreach ($entry in $approvedArchive.Entries) {
            if (!$entry.FullName.StartsWith('wwwroot/', [StringComparison]::Ordinal) -or
                $entry.FullName.StartsWith('wwwroot/wwwroot/', [StringComparison]::Ordinal) -or
                [string]::IsNullOrEmpty($entry.Name)) { continue }
            $target = Join-Path $stage $entry.FullName
            New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
            $input = $entry.Open()
            $output = [IO.File]::Open($target, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
            try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
        }
    } finally {
        $approvedArchive.Dispose()
    }

    # Patch only the document viewer logic. Every approved V561 stylesheet and
    # visual asset remains byte-for-byte identical.
    $frontendRoot = Join-Path $stage 'wwwroot'
    $assetsRoot = Join-Path $frontendRoot 'assets'
    $oldToken = 'V561-COLOR-PRESTACIONES-V560-20261121'
    $newToken = $Release
    $oldDetailName = 'InstitutionalDocumentDetail-CJ2_ocuw.js'
    $newDetailName = 'InstitutionalDocumentDetail-V566.js'
    $detailPath = Join-Path $assetsRoot $oldDetailName
    $detail = [IO.File]::ReadAllText($detailPath)
    $helper = @'
import{a as __buildWarehouseRequestPdf}from"./warehouseRequestPdf-BZxRTl2W.js?v=V561-COLOR-PRESTACIONES-V560-20261121";
async function __rebuildWarehousePdf(a){const r=a.warehouseRequest;if(!r)throw new Error("La solicitud no contiene datos suficientes para reconstruir el PDF.");const l=r.weekendLoan,n=`${l?`PRÉSTAMO DE FIN DE SEMANA: ${l.from} a ${l.to}. Devolver sobrantes: ${l.returnBy}. `:""}${a.description||""}`.trim();return new Uint8Array(await __buildWarehouseRequestPdf({number:r.number,department:a.department,agency:{codigo:r.agencyCode,terminal:r.agencyName,grupo:r.agencyGroup},installer:r.installerName,priority:r.priority,notes:n,lines:r.lines.map(e=>({kind:e.kind,name:e.name,quantity:e.quantity,serial:e.serial||"",note:e.note||""})),createdBy:a.ownerDisplayName||a.ownerUserName,createdByLogin:a.ownerLogin||a.ownerUserName,createdAt:new Date(a.createdUtc),origin:window.location.origin}))}
'@
    $oldEffect = 'h.useEffect(()=>{let x=!1,i="";return T(""),oe(a.fileUrl,{credentials:"same-origin",cache:"no-store"}).then(async g=>{if(!g.ok)throw new Error("No se pudo cargar el documento.");const p=new Uint8Array(await g.arrayBuffer());x||(w(p),a.contentType==="application/pdf"&&I(j=>j??p),a.contentType.startsWith("image/")&&(i=URL.createObjectURL(new Blob([p],{type:a.contentType})),B(i)));}).catch(g=>{x||T(g.message);}),()=>{x=!0,i&&URL.revokeObjectURL(i);};},[a.id,a.fileUrl,a.contentType,a.warehouseRevision,a.administrativeRevision])'
    $newEffect = 'h.useEffect(()=>{let x=!1,i="";return T(""),(async()=>{try{let p;if(a.filePreviewAvailable===!1&&a.warehouseRequest&&a.contentType==="application/pdf")p=await __rebuildWarehousePdf(a);else{const g=await oe(a.fileUrl,{credentials:"same-origin",cache:"no-store"});if(g.ok)p=new Uint8Array(await g.arrayBuffer());else if(a.warehouseRequest&&a.contentType==="application/pdf")p=await __rebuildWarehousePdf(a);else throw new Error("No se pudo cargar el documento.")}x||(w(p),a.contentType==="application/pdf"&&I(j=>j??p),a.contentType.startsWith("image/")&&(i=URL.createObjectURL(new Blob([p],{type:a.contentType})),B(i)))}catch(g){x||T(g.message)}})(),()=>{x=!0,i&&URL.revokeObjectURL(i)}},[a.id,a.fileUrl,a.contentType,a.warehouseRevision,a.administrativeRevision,a.filePreviewAvailable])'
    if (!$detail.Contains($oldEffect)) { throw 'No se encontro el bloque aprobado del visor V561.' }
    $detail = $helper + $detail.Replace($oldEffect, $newEffect)
    [IO.File]::WriteAllText((Join-Path $assetsRoot $newDetailName), $detail, [Text.UTF8Encoding]::new($false))

    $mainPath = Join-Path $assetsRoot 'index-ORIGINAL-V558.js'
    $main = [IO.File]::ReadAllText($mainPath)
    $oldDetailReference = "$oldDetailName`?v=$oldToken"
    if (!$main.Contains($oldDetailReference)) { throw 'No se encontro la referencia del visor V561.' }
    $main = $main.Replace($oldDetailReference, "$newDetailName`?v=$newToken")
    [IO.File]::WriteAllText($mainPath, $main, [Text.UTF8Encoding]::new($false))

    $indexPath = Join-Path $frontendRoot 'index.html'
    $index = [IO.File]::ReadAllText($indexPath)
    $index = $index.Replace("index-ORIGINAL-V558.js?v=$oldToken", "index-ORIGINAL-V558.js?v=$newToken")
    $index = $index.Replace("release-guard.js?v=$oldToken", "release-guard.js?v=$newToken")
    $index = $index.Replace("<meta name=`"app-release`" content=`"$oldToken`" />", "<meta name=`"app-release`" content=`"$newToken`" />")
    [IO.File]::WriteAllText($indexPath, $index, [Text.UTF8Encoding]::new($false))
}

$instructions = @'
ACTUALIZACION __VERSION__ - SOLICITUDES SQL DISPONIBLES SIN LA API DE ARCHIVOS

1. Detener el sitio en Monster y guardar una copia de la publicacion actual.
2. Extraer este ZIP en la carpeta de la publicacion y confirmar los reemplazos.
3. No borrar carpetas ni modificar web.config, App_Data, Data, uploads o la base de datos.
4. Iniciar el sitio y abrir /api/version. release debe indicar:
   __RELEASE__

Mientras la API de archivos este sin servicio o rechace su credencial, las imagenes y
los PDF nuevos se conservan completos en SQL. La cola comprueba periodicamente la API.
Cuando la credencial vuelva a funcionar, transfiere automaticamente los archivos,
verifica la descarga y solo entonces libera el contenido original de SQL.

IMPORTANTE: la credencial actual fue rechazada por la API con invalid_api_key.
Solicite una credencial valida al proveedor, actualicela en App_Data/storage-credentials.json
y reinicie el sitio. No es necesario ejecutar scripts SQL.

Este paquete conserva la interfaz V561: no recompila ni reemplaza su diseño.
Incluye los ejecutables V536 y V554 en las dos rutas habituales de Monster.
No contiene web.config, appsettings, .env, Data, App_Data, uploads ni logs.

Ademas, las listas y detalles de solicitudes se leen desde SQL sin descargar primero
firmas o imagenes historicas. Si la API esta caida, el expediente se muestra y solamente
el adjunto remoto afectado queda temporalmente sin vista previa.

Los formularios de Almacen cuyo PDF exista solamente en la API se reconstruyen desde
sus datos SQL cuando el proveedor no esta disponible. La vista previa, descarga,
impresion y aplicacion de sellos continuan funcionando sin generar solicitudes 503.

Todos los CSS, colores, estructura y recursos visuales proceden directamente del ZIP
V561 aprobado. Solo se modifica la logica JavaScript del visor documental.
'@
$instructions = $instructions.Replace('__VERSION__', $PackageVersion).Replace('__RELEASE__', $Release)
[IO.File]::WriteAllText((Join-Path $stage "LEEME_ACTUALIZAR_$PackageVersion.txt"), $instructions, [Text.UTF8Encoding]::new($false))

$archive = [IO.Compression.ZipFile]::Open($zip, 'Create')
try {
    $files = @(Get-ChildItem -LiteralPath $stage -Recurse -File)
    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($file in $files) {
            $name = $prefix + $file.FullName.Substring($stage.Length + 1).Replace('\', '/')
            if ($name -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') {
                throw "Archivo protegido: $name"
            }
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $name, 'Optimal')
        }
    }
} finally {
    $archive.Dispose()
}

$archive = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    $names = @($archive.Entries.FullName)
    if (($names | Select-Object -Unique).Count -ne $names.Count) { throw 'Entradas duplicadas en el ZIP.' }
    foreach ($prefix in @('', 'wwwroot/')) {
        foreach ($assembly in @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')) {
            foreach ($extension in @('.dll', '.exe', '.deps.json', '.runtimeconfig.json')) {
                if (!$archive.GetEntry($prefix + $assembly + $extension)) {
                    throw "Falta el backend: $prefix$assembly$extension"
                }
            }
        }
    }
    if ($names -match '(^|/)(web\.config|appsettings[^/]*|\.env[^/]*|app_offline\.htm)$|(^|/)(Data|App_Data|uploads|logs)/') {
        throw 'El ZIP contiene archivos protegidos.'
    }
    if ($IncludeFrontend -and !$archive.GetEntry('wwwroot/index.html')) {
        throw 'Falta la interfaz compilada.'
    }
} finally {
    $archive.Dispose()
}

[pscustomobject]@{
    Zip = $zip
    Bytes = (Get-Item -LiteralPath $zip).Length
    Entries = $names.Count
    SHA256 = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
} | ConvertTo-Json -Depth 3
