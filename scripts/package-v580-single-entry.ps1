$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$sourcePath=(Get-ChildItem "$root/outputs" -Filter 'V579*.zip'|Sort-Object LastWriteTime -Descending|Select-Object -First 1).FullName
$destination=Join-Path $root ('outputs/V580_DISENO_V575_GRUPOS_ENTRADA_UNICA_'+(Get-Date -Format yyyyMMddHHmmss)+'.zip')
$source=[IO.Compression.ZipFile]::OpenRead($sourcePath)
$target=[IO.Compression.ZipFile]::Open($destination,[IO.Compression.ZipArchiveMode]::Create)
try {
 foreach($entry in $source.Entries){
  if(!$entry.Name){continue}
  $name=$entry.FullName.Replace('V579-UNICO.js','V580-UNICO.js').Replace('LEEME_ACTUALIZAR_V579','LEEME_ACTUALIZAR_V580')
  $out=$target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
  if($name -match '\.(js|html|json|txt)$'){
   $reader=[IO.StreamReader]::new($entry.Open())
   try{$text=$reader.ReadToEnd()}finally{$reader.Dispose()}
   $text=$text.Replace('V579-DISENO-V575-GRUPOS-RUTA-COMPLETA-20261123','V580-DISENO-V575-GRUPOS-ENTRADA-UNICA-20261124').Replace('V579-UNICO.js','V580-UNICO.js').Replace('V579','V580')
   if($name -match '\.js$'){
    $text=[regex]::Replace($text,'(?<=from")\./index-(?:ORIGINAL-V558|V\d+(?:-[A-Z]+)?|[A-Za-z0-9_-]+)\.js(?:\?[^" ]*)?(?=")','./index-V580-UNICO.js?v=V580-DISENO-V575-GRUPOS-ENTRADA-UNICA-20261124')
   }
   $writer=[IO.StreamWriter]::new($out.Open(),[Text.UTF8Encoding]::new($false))
   try{$writer.Write($text)}finally{$writer.Dispose()}
  }else{
   $input=$entry.Open();$output=$out.Open()
   try{$input.CopyTo($output)}finally{$input.Dispose();$output.Dispose()}
  }
 }
}finally{$target.Dispose();$source.Dispose()}
$archive=[IO.Compression.ZipFile]::OpenRead($destination)
try{
 foreach($prefix in @('wwwroot/','wwwroot/wwwroot/')){
  $reader=[IO.StreamReader]::new($archive.GetEntry($prefix+'assets/UsersPermissionsWorkspace-V580-UNICO.js').Open())
  try{$text=$reader.ReadToEnd()}finally{$reader.Dispose()}
  if(!$text.Contains('from"./index-V580-UNICO.js?v=') -or !$text.Contains('["identity","permissions","groups"]')){throw 'Dependencia o pestanas incorrectas'}
 }
 foreach($entry in $archive.Entries|Where-Object {$_.FullName -match '\.js$'}){
  $reader=[IO.StreamReader]::new($entry.Open());try{$text=$reader.ReadToEnd()}finally{$reader.Dispose()}
  if($text -match 'from"\./index-(?!V580-UNICO\.js)[^"]+'){throw "Entrada antigua: $($entry.FullName)"}
 }
}finally{$archive.Dispose()}
Get-Item $destination|Select-Object FullName,Length
