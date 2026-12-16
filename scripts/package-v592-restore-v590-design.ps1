param([string]$BackendPackage)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item -LiteralPath 'outputs/V590_FORMULARIOS_ADMINISTRATIVOS_DOBLE_RUTA_20261124183009202.zip'
$previous = 'V590-FORMULARIOS-ADMINISTRATIVOS-20261124'
$version = 'V599'
$release = "$version-SELLOS-Y-PERMISOS-FORMULARIOS-20261125"
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$destination = Join-Path (Resolve-Path 'outputs').Path "${version}_SELLOS_Y_PERMISOS_DOBLE_RUTA_$stamp.zip"
$partial = "$destination.partial"
$assemblies = @('RegistroAgencias.SqlServer.V536','RegistroAgencias.SqlServer.V554')
$publishRoots = @{}
foreach ($assembly in $(if (!$BackendPackage) { $assemblies })) {
    $publish = Join-Path ([IO.Path]::GetTempPath()) "registro-agencias-v592-$stamp-$assembly"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-restore --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly' | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Falló la publicación de $assembly" }
    $publishRoots[$assembly] = $publish
}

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
$verifiedBackend = if ($BackendPackage) { [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $BackendPackage).Path) }
$target = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
$renames = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
$patchedComposerCount = 0
$cacheModule = "request-board-cache-$version.js"
$benefitsModule = "labor-benefits-workflow-V587-V589-V590-$version.js"
$benefitsDir = Join-Path ([IO.Path]::GetTempPath()) "benefits-seals-$stamp"
& node scripts/build-benefits-seals.mjs $benefitsDir $version $release
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación de los sellos de cheques.' }
$cacheSource = (& node -p "require('typescript').transpileModule(require('fs').readFileSync('src/lib/request-board-cache.ts','utf8'),{compilerOptions:{target:9,module:99}}).outputText") -join "`n"
if ($LASTEXITCODE -ne 0 -or !$cacheSource.Contains('export function loadBoard')) { throw 'No se pudo preparar la caché de bandejas.' }
try {
    foreach ($entry in $source.Entries) {
        if ($entry.FullName -match '^wwwroot/(?:wwwroot/)?assets/[^/]+\.js$') {
            $renames[$entry.Name] = $entry.Name.Substring(0,$entry.Name.Length-3)+"-$version.js"
        }
    }
    $renames['index-V590-UNICO.js'] = "index-$version-UNICO.js"
    $pdfLibrary = $renames['index-Cn5qmVkF-V589-V590.js']
    if (!$pdfLibrary) { throw 'Falta el módulo pdf-lib de la publicación.' }
    $assetReference = [regex]'(?<![\w.-])[A-Za-z0-9._-]+\.js(?![\w.-])'
    foreach ($entry in $source.Entries) {
        if (!$entry.Name -or $entry.Name -match '^RegistroAgencias\.SqlServer\.V(?:536|554)\.') { continue }
        $name = $entry.FullName
        if ($renames.ContainsKey($entry.Name)) { $name = $name.Substring(0,$name.LastIndexOf('/')+1)+$renames[$entry.Name] }
        if ($name.EndsWith('/'+$benefitsModule)) { continue }
        if ($entry.Name -match '\.(?:html|js|json)$') {
            $original = Read-Text $entry
            $value = $original.Replace($previous,$release)
            $value = $assetReference.Replace($value,[Text.RegularExpressions.MatchEvaluator]{
                param($match)
                if ($renames.ContainsKey($match.Value)) { return $renames[$match.Value] }
                return $match.Value
            })
            if ($entry.Name -eq 'release-guard.js') {
                $value = @'
(function () {
  "use strict";
  var release = document.querySelector('meta[name="app-release"]').content;
  try {
    localStorage.setItem("real-agencias-active-release", release);
  } catch (error) {}
})();
'@
            }
            if ($entry.Name -like 'AdministrativeRequestComposer-*.js') {
                $before = 'w=s=>s.kind==="labor_benefits_request"?__checkDepartment==="Recursos Humanos":["blank_checks_delivery","signed_benefits_checks_delivery"].includes(s.kind)?g:!0'
                $after = 'w=s=>["Administrator","Administrative"].includes(o.role)||(s.kind==="labor_benefits_request"?__checkDepartment==="Recursos Humanos":["blank_checks_delivery","signed_benefits_checks_delivery"].includes(s.kind)?g:!0)'
                if (!$value.Contains($before)) { throw "No coincide el catálogo original: $($entry.FullName)" }
                $value = $value.Replace($before,$after)
                $patchedComposerCount++
            }
            if ($entry.Name -like 'WarehouseRequestComposer-*.js') {
                $before = 'ea(t.departments),De("")'
                $after = 'Array.isArray(t?.departments)?(ea(t.departments),De("")):De("No se pudo cargar el catálogo de fallas.")'
                if (!$value.Contains($before)) { throw "No coincide el formulario de Almacén: $($entry.FullName)" }
                $value = $value.Replace($before,$after)
            }
            if ($entry.Name -match '^warehouse(?:CustodySeal|AssignedSerial)Pdf-') {
                $pdfImport = [regex]('(import\{rgb as \w+\}from")\./index-RELEASE-UNICO\.js\?v=[^"]+(\")'.Replace('RELEASE',$version))
                if ($pdfImport.Matches($value).Count -ne 1) { throw "No coincide la importación de color PDF: $($entry.FullName)" }
                $value = $pdfImport.Replace($value, '${1}./'+$pdfLibrary+'${2}')
            }
            if ($entry.Name -like 'WarehousePdfRequests-*.js') {
                $before = '/api/institutional-documents?area=communications&channel=requirements&view='
                if ([regex]::Matches($value,[regex]::Escape($before)).Count -ne 2) { throw "No coinciden las rutas del listado de Almacén: $($entry.FullName)" }
                $value = $value.Replace($before,'/api/institutional-documents?area=communications&channel=requirements&warehouse=1&summary=1&view=')
                $state = '[u,b]=n.useState([]),[x,f]=n.useState(null),[h,E]=n.useState(!0)'
                if (!$value.Contains($state)) { throw 'No coincide el estado inicial de solicitudes de Almacén.' }
                $value = $value.Replace($state,'__boardUrl=__warehouseBoardUrl+(t||!d?"all":"mine")+(De(c)&&!(s.role==="Technology"&&s.supportTeam==="TECHNICAL_FAILURE"&&(s.email||"").split("@")[0].toLowerCase()==="rosmarlin.vittini")?"&department="+encodeURIComponent(De(c)):""),__warehouseRows=__boardSnapshot(s.id,__boardUrl),[u,b]=n.useState(()=>__warehouseRows?.filter(Ee)??[]),[x,f]=n.useState(null),[h,E]=n.useState(!__warehouseRows)')
                $reader = 'o=await A(r,{credentials:"same-origin",cache:"no-store"});if(!o.ok)throw new Error("No se pudieron cargar las solicitudes de equipo.");b((await o.json()).filter(Ee))'
                if (!$value.Contains($reader)) { throw 'No coincide la lectura de solicitudes de Almacén.' }
                $value = $value.Replace('R=n.useCallback(async()=>{E(!0);','R=n.useCallback(async(__reuse=false)=>{E(!__boardSnapshot(s.id,__boardUrl));').Replace($reader,'o=await __loadBoard(s.id,r,()=>__readBoard(r,A),__reuse);b(o.filter(Ee))').Replace('n.useEffect(()=>{R();const a=()=>void R()','n.useEffect(()=>{R(true);const a=()=>void R()')
                $value = 'import{boardSnapshot as __boardSnapshot,loadBoard as __loadBoard,readBoard as __readBoard,warehouseBoardUrl as __warehouseBoardUrl}from"./'+$cacheModule+'";'+$value
            }
            if ($entry.Name -like 'AdministrativeRequests-*.js') {
                $url = '/api/institutional-documents?area=communications&channel=all&view=all&administrative=1&summary=1'
                $filterStart = ').filter(N=>{var P;if(!__showChecks'
                $start = $value.IndexOf($filterStart)
                $end = $value.IndexOf('});ne.set(g,n)', $start)
                if ($start -lt 0 -or $end -lt 0 -or !$value.Contains('F=ne.get(g)')) { throw 'No coincide la bandeja administrativa.' }
                $filter = $value.Substring($start+9,$end-$start-9)+'}'
                $scopedFilter = $filter.Replace('da(N,p)','N.isOwner||N.isRecipient||__commonAdministrative(N)||da(N,p)')
                $value = $value.Replace('F=ne.get(g)','__scopeRows='+$scopedFilter+',F=ne.get(g)??__boardSnapshot(d.id,__administrativeBoardUrl)?.filter(__scopeRows)')
                $value = $value.Replace('async()=>{!ne.has(g)?ue(!0):me(!0);try{const n=(await j("'+$url+'")'+$filterStart.Substring(0,9)+$filter+')','async(__reuse=false)=>{!ne.has(g)&&!__boardSnapshot(d.id,__administrativeBoardUrl)?ue(!0):me(!0);try{const n=(await __loadBoard(d.id,__administrativeBoardUrl,()=>j(__administrativeBoardUrl),__reuse)).filter(__scopeRows)')
                if (!$value.Contains('__reuse=false')) { throw 'No coincide la lectura administrativa.' }
                $value = $value.Replace('t.useEffect(()=>{C();const a=()=>void C()','t.useEffect(()=>{C(true);const a=()=>void C()')
                $value = $value.Replace('canDeliver:row=>','canDeliver:row=>row.isRecipient===true&&')
                $value = 'import{boardSnapshot as __boardSnapshot,loadBoard as __loadBoard,administrativeBoardUrl as __administrativeBoardUrl}from"./'+$cacheModule+'";const __commonAdministrative=({administrativeRequest:r})=>!!r&&(["FLEET","MODEM"].includes(r.formType)||(!r.formType||r.formType==="GENERAL")&&["FLOTA","MODEM"].includes(r.assetType));'+$value
            }
            if ($entry.Name -eq 'index-V590-UNICO.js') {
                $effect = 'D.useEffect(()=>{if(!r||!O)return;'
                if (!$value.Contains($effect)) { throw 'No coincide el inicio de sesión del portal.' }
                $value = 'import{prepareRequestBoards as __prepareRequestBoards}from"./'+$cacheModule+'";'+$value.Replace($effect,'D.useEffect(()=>{__prepareRequestBoards(r,mt)},[r]);'+$effect)
            }
            if ($entry.Name -like 'InstitutionalDocumentDetail-*.js') {
                $before = 'a=await __regenerateBenefits(a,r,C,m);'
                if (!$value.Contains($before)) { throw "No coincide la generación de comprobantes: $name" }
                $value = $value.Replace($before,'const benefitsCopy=await __buildBenefitsSealedCopy(a,r,C,m);if(benefitsCopy)return benefitsCopy;a=await __regenerateBenefits(a,r,C,m);')
                $value = $value.Replace('regenerateLaborBenefitsPdf as __regenerateBenefits','buildBenefitsSealedCopy as __buildBenefitsSealedCopy,regenerateLaborBenefitsPdf as __regenerateBenefits')
            }
            if ($entry.Name -like 'administrative-form-data-*.js') {
                $signature = [regex]'const \w+=a\.registrationOnly\?\["Registrado por"\]:a\.signatureLabels[^;]+;\w+\("04 / IDENTIDAD Y FIRMAS"\).*?,12,\w+\+31\);'
                if ($signature.Matches($value).Count -ne 1) { throw "No coincide la sección de firmas del formulario: $name" }
                $value = $signature.Replace($value,[Text.RegularExpressions.MatchEvaluator]{param($match) 'if(!a.tables?.some(table=>table.startOnPageTwo)){'+$match.Value+'}'})
            }
            if ($value -cne $original -or $name -cne $entry.FullName) { Write-Text $target $name $value; continue }
        }
        $copy = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open(); $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }
    if ($patchedComposerCount -ne 6) { throw "Se esperaban 6 módulos de formulario y se actualizaron $patchedComposerCount." }
    foreach ($prefix in @('wwwroot/','wwwroot/wwwroot/')) { Write-Text $target ($prefix+'assets/'+$cacheModule) $cacheSource }
    foreach ($prefix in @('wwwroot/','wwwroot/wwwroot/')) {
        foreach ($asset in Get-ChildItem -LiteralPath $benefitsDir -File -Filter '*.js') {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target,$asset.FullName,($prefix+'assets/'+$asset.Name),[IO.Compression.CompressionLevel]::Optimal)
        }
    }
    foreach ($prefix in @('','wwwroot/')) {
        foreach ($assembly in $assemblies) {
            foreach ($extension in @('.dll','.exe','.deps.json','.runtimeconfig.json')) {
                $file = $assembly+$extension
                if ($verifiedBackend) {
                    $originalBackend = $verifiedBackend.GetEntry($prefix+$file)
                    if (!$originalBackend) { throw "Falta el backend verificado: $prefix$file" }
                    $copy = $target.CreateEntry($prefix+$file,[IO.Compression.CompressionLevel]::Optimal)
                    $input = $originalBackend.Open(); $output = $copy.Open()
                    try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
                } else {
                    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target,(Join-Path $publishRoots[$assembly] $file),($prefix+$file),[IO.Compression.CompressionLevel]::Optimal)
                }
            }
        }
        Write-Text $target ($prefix+"LEEME_ACTUALIZAR_$version.txt") @"
ACTUALIZACIÓN $version · CARGA DE FORMULARIOS · MONSTERASP

1. Detenga el sitio y guarde una copia de la publicación actual.
2. Extraiga este ZIP en la misma carpeta donde instaló la actualización anterior.
3. Confirme los reemplazos, inicie el sitio y recargue con Ctrl+F5.

Esta actualización restaura exactamente la interfaz y los estilos del paquete V590.
Almacén central y Formularios administrativos cargan listados filtrados desde SQL. El detalle conserva los datos completos.
El portal precarga ambas bandejas del administrador al iniciar sesión y reutiliza la última lista en memoria.
El administrador principal puede editar sus propias solicitudes a Almacén sin entrega ni artículos asignados.
Al guardar, se genera el PDF actualizado y la solicitud vuelve a pendiente de recibir.
Incluye la corrección de copias PDF selladas y los tres formularios de cheques.
La solicitud de prestaciones muestra el sello verde AUTORIZADO con QR en la primera página.
Caja confirma la recepción escaneando ese sello. Los sellos y firmas de custodia quedan en la primera página.
Los formularios privados se muestran al titular y al personal autorizado para tramitarlos. Flota y Módem son de consulta general en el módulo de documentos.

Incluye las dos rutas de Monster y ejecutables V536/V554. No contiene web.config,
appsettings, .env, Data, App_Data, uploads, logs ni bases de datos. No requiere SQL.

$release
"@
    }
} finally { $target.Dispose(); $source.Dispose(); if ($verifiedBackend) { $verifiedBackend.Dispose() } }
Move-Item -LiteralPath $partial -Destination $destination

$baseArchive = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$newArchive = [IO.Compression.ZipFile]::OpenRead($destination)
try {
    $baseCss = @($baseArchive.Entries | Where-Object {$_.Name -like '*.css'})
    foreach ($entry in $baseCss) {
        $candidate = $newArchive.GetEntry($entry.FullName)
        if (!$candidate -or $candidate.Length -ne $entry.Length) { throw "El diseño CSS cambió: $($entry.FullName)" }
        $left = $entry.Open(); $right = $candidate.Open()
        $leftHash = [Security.Cryptography.SHA256]::Create(); $rightHash = [Security.Cryptography.SHA256]::Create()
        try {
            $a = [BitConverter]::ToString($leftHash.ComputeHash($left)).Replace('-','')
            $b = [BitConverter]::ToString($rightHash.ComputeHash($right)).Replace('-','')
        } finally { $left.Dispose(); $right.Dispose(); $leftHash.Dispose(); $rightHash.Dispose() }
        if ($a -ne $b) { throw "El diseño CSS no coincide con V590: $($entry.FullName)" }
    }
    foreach ($entry in $newArchive.Entries) {
        if ($entry.Name -notlike '*.js' -and $entry.Name -notlike '*.css') { continue }
        $text = Read-Text $entry
        if ($text.Contains('ar-check-start') -or $text.Contains('Iniciar el flujo de cheques')) { throw "El rediseño V591 todavía aparece en $($entry.FullName)" }
    }
    foreach ($prefix in @('','wwwroot/')) {
        foreach ($required in @('RegistroAgencias.SqlServer.V536.dll','RegistroAgencias.SqlServer.V554.dll','wwwroot/index.html',"wwwroot/assets/index-$version-UNICO.js","LEEME_ACTUALIZAR_$version.txt")) {
            if (!$newArchive.GetEntry($prefix+$required)) { throw "Falta $prefix$required" }
        }
    }
    $entries = $newArchive.Entries.Count
} finally { $newArchive.Dispose(); $baseArchive.Dispose() }

$hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt","$hash  $([IO.Path]::GetFileName($destination))`r`n",[Text.UTF8Encoding]::new($false))
[pscustomobject]@{Zip=$destination;Bytes=(Get-Item $destination).Length;Entries=$entries;SHA256=$hash;Design='V590 verificado byte por byte en todos los CSS';Removed='V591 eliminado';Release=$release} | ConvertTo-Json -Depth 4
