$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-ChildItem outputs -File -Filter 'V601_PORTAL_Y_LECTOR_QR_ALMACEN_DOBLE_RUTA_*.zip' | Where-Object { Test-Path ($_.FullName+'.sha256.txt') } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$base) { throw 'Falta el paquete V601 verificado.' }
$previous = 'V601-PORTAL-Y-LECTOR-QR-ALMACEN-20261126'
$version = 'V602'
$release = 'V602-PRECARGA-FORMULARIOS-Y-RETIRO-QR-ALMACEN-20261126'
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$destination = Join-Path (Resolve-Path 'outputs').Path "${version}_PRECARGA_FORMULARIOS_Y_RETIRO_QR_DOBLE_RUTA_$stamp.zip"
$partial = "$destination.partial"

function Read-Text($entry) { $reader=[IO.StreamReader]::new($entry.Open()); try{$reader.ReadToEnd()}finally{$reader.Dispose()} }
function Write-Text($archive,[string]$name,[string]$value) { $entry=$archive.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal);$writer=[IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false));try{$writer.Write($value)}finally{$writer.Dispose()} }

$cacheSource = (& node -p "require('typescript').transpileModule(require('fs').readFileSync('src/lib/request-board-cache.ts','utf8'),{compilerOptions:{target:9,module:99}}).outputText") -join "`n"
if ($LASTEXITCODE -ne 0 -or !$cacheSource.Contains("session.role === 'Warehouse'") -or !$cacheSource.Contains("session.supportTeam === 'WAREHOUSE'") -or !$cacheSource.Contains('freshForMs = 60_000')) { throw 'No se pudo compilar la precarga de Almacén.' }

$source=[IO.Compression.ZipFile]::OpenRead($base.FullName)
$warehouseEntries=@($source.Entries|Where-Object {$_.FullName -cmatch '^wwwroot/(?:wwwroot/)?assets/WarehousePdfRequests-[^/]+\.js$'})
$cacheEntries=@($source.Entries|Where-Object {$_.FullName -cmatch '^wwwroot/(?:wwwroot/)?assets/request-board-cache-[^/]+\.js$'})
if($warehouseEntries.Count-ne2-or$cacheEntries.Count-ne2){$source.Dispose();throw 'Faltan módulos duplicados de las dos rutas.'}
$warehouseOld=$warehouseEntries[0].Name;$warehouseNew=$warehouseOld.Substring(0,$warehouseOld.Length-3)+"-$version.js"
$cacheOld=$cacheEntries[0].Name;$cacheNew="request-board-cache-$version.js"
$target=[IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
$patchedWarehouse=0;$patchedCache=0
try{
 foreach($entry in $source.Entries){
  if(!$entry.Name){continue}
  $name=$entry.FullName
  if($entry.Name-eq$warehouseOld){$name=$name.Substring(0,$name.LastIndexOf('/')+1)+$warehouseNew}
  if($entry.Name-eq$cacheOld){$name=$name.Substring(0,$name.LastIndexOf('/')+1)+$cacheNew}
  if($entry.Name-match '\.(?:html|js|json|txt)$'){
   $value=(Read-Text $entry).Replace($previous,$release).Replace($warehouseOld,$warehouseNew).Replace($cacheOld,$cacheNew)
   if($entry.Name-eq'version-web.json'){$value=$value.Replace('"changes": [','"changes": ['+"`r`n    `"warehouse-users-preload-all-forms-shared-cache-v602-20261126`",")}
   if($entry.Name-eq$cacheOld){$value=$cacheSource;$patchedCache++}
   if($entry.Name-eq$warehouseOld){
    $before='+(De(c)&&!(s.role==="Technology"&&s.supportTeam==="TECHNICAL_FAILURE"&&(s.email||"").split("@")[0].toLowerCase()==="rosmarlin.vittini")?"&department="+encodeURIComponent(De(c)):"")'
    $after='+(!t&&De(c)&&!(s.role==="Technology"&&s.supportTeam==="TECHNICAL_FAILURE"&&(s.email||"").split("@")[0].toLowerCase()==="rosmarlin.vittini")?"&department="+encodeURIComponent(De(c)):"")'
    if([regex]::Matches($value,[regex]::Escape($before)).Count-ne1){throw "No coincide el filtro remoto de $($entry.FullName)"}
    $value=$value.Replace($before,$after);$patchedWarehouse++
   }
   Write-Text $target $name $value;continue
  }
  $copy=$target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal);$input=$entry.Open();$output=$copy.Open();try{$input.CopyTo($output)}finally{$output.Dispose();$input.Dispose()}
 }
 if($patchedWarehouse-ne2-or$patchedCache-ne2){throw "Parche incompleto: warehouse=$patchedWarehouse cache=$patchedCache"}
 foreach($prefix in @('','wwwroot/')){Write-Text $target ($prefix+"LEEME_ACTUALIZAR_$version.txt") @"
ACTUALIZACIÓN $version · PRECARGA DE FORMULARIOS Y RETIRO QR · MONSTER ASP

1. Detenga el sitio y guarde una copia de la publicación actual.
2. Extraiga este ZIP sobre V601 (o sobre V600) y confirme todos los reemplazos.
3. Inicie el sitio y recargue con Ctrl+F5.

Al iniciar sesión, todos los usuarios de Almacén precargan la bandeja completa de formularios.
Las carpetas de Tecnología, Servicios Generales y demás áreas reutilizan esa lista en memoria.
Diorly Abreu, Ana Rodríguez y los demás usuarios de Almacén comparten el mismo flujo de retiro QR.
Conserva la corrección react-dom/createPortal y el enfoque QR → nombre del receptor de V601.

Incluye las dos rutas de Monster ASP. No contiene configuración privada, archivos de datos ni bases de datos.
No requiere cambios SQL.

$release
"@}
}finally{$target.Dispose();$source.Dispose()}
Move-Item -LiteralPath $partial -Destination $destination

$archive=[IO.Compression.ZipFile]::OpenRead($destination)
try{
 $names=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal);foreach($entry in $archive.Entries){[void]$names.Add($entry.FullName)}
 foreach($prefix in @('wwwroot/','wwwroot/wwwroot/')){
  $warehouse=$archive.GetEntry($prefix+'assets/'+$warehouseNew);$cache=$archive.GetEntry($prefix+'assets/'+$cacheNew)
  if(!$warehouse-or!$cache){throw "Falta un módulo en $prefix"}
  $warehouseText=Read-Text $warehouse;$cacheText=Read-Text $cache
  foreach($expected in @('import{r as Te}from"./index-CGv45QiW-V589-V590-V599.js"','maxLength:2048','+(!t&&De(c)')){if(!$warehouseText.Contains($expected)){throw "Falta $expected en Almacén"}}
  foreach($expected in @("session.role === 'Warehouse'","session.supportTeam === 'WAREHOUSE'",'freshForMs = 60_000',"warehouseBoardUrl + 'all'")){if(!$cacheText.Contains($expected)){throw "Falta $expected en caché"}}
 }
 foreach($entry in $archive.Entries|Where-Object {$_.Name-like'*.js'}){$text=Read-Text $entry;foreach($match in [regex]::Matches($text,'(?:from|import\()["'']\./(?<file>[^"'']+\.js)(?:\?[^"'']*)?["'']')){$folder=$entry.FullName.Substring(0,$entry.FullName.LastIndexOf('/')+1);$dependency=$folder+$match.Groups['file'].Value;if(!$names.Contains($dependency)){throw "Referencia faltante: $($entry.FullName) -> $dependency"}}}
 if($archive.Entries|Where-Object {$_.FullName-match'(^|/)(\.env|appsettings|web\.config|App_Data|uploads|logs|Data)(/|$)'}){throw 'El paquete contiene datos privados.'}
 $entries=$archive.Entries.Count
}finally{$archive.Dispose()}
$hash=(Get-FileHash $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt","$hash  $([IO.Path]::GetFileName($destination))`r`n",[Text.UTF8Encoding]::new($false))
[pscustomobject]@{Zip=$destination;Bytes=(Get-Item $destination).Length;Entries=$entries;SHA256=$hash;Base=$base.Name;Release=$release}|ConvertTo-Json -Depth 3
