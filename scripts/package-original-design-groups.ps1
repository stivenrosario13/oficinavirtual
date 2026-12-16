$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item -LiteralPath 'outputs/V580_DISENO_V575_GRUPOS_ENTRADA_UNICA_20261124160852.zip'
$oldRelease = 'V580-DISENO-V575-GRUPOS-ENTRADA-UNICA-20261124'
$release = 'V586-DISENO-ORIGINAL-SPORT-DESPLEGADO-20261124'
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$destination = Join-Path (Resolve-Path 'outputs').Path "V586_DISENO_ORIGINAL_SPORT_DESPLEGADO_DOBLE_RUTA_$stamp.zip"
$helper = (& node -p "require('typescript').transpileModule(require('fs').readFileSync('src/lib/user-group-catalog.ts','utf8'),{compilerOptions:{target:9,module:99}}).outputText") -join "`n"
if ($LASTEXITCODE -ne 0 -or !$helper.Contains('export async function loadUserGroupCatalog')) { throw 'No se pudo compilar el catalogo.' }
$picker = (& node -p "require('typescript').transpileModule(require('fs').readFileSync('src/components/vite/UserAgencyAssignmentPicker.tsx','utf8'),{compilerOptions:{target:9,module:99,jsx:2,jsxFactory:'c.createElement',jsxFragmentFactory:'c.Fragment'}}).outputText") -join "`n"
if ($LASTEXITCODE -ne 0 -or !$picker.Contains('c.createElement')) { throw 'No se pudo compilar el selector de agencias.' }
$picker = $picker.Replace("import { useEffect, useState } from 'react';",'').Replace('export function UserAgencyAssignmentPicker', 'function UserAgencyAssignmentPicker').Replace('export function UserSportGroupPicker', 'function UserSportGroupPicker')
$picker = "const {useEffect,useState}=c;`n" + $picker
$assemblies = @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')
$publishRoots = @{}
foreach ($assembly in $assemblies) {
    $publish = Join-Path ([IO.Path]::GetTempPath()) "registro-agencias-$stamp-$assembly"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly' | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicacion de $assembly" }
    $publishRoots[$assembly] = $publish
}

function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive, $name, $value) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-Workspace([string]$value) {
    $oldLoad = 'const pe=async()=>{h(!0),R("");try{const[s,i,l]=await Promise.all([P("/api/admin/users"),P("/api/admin/groups-catalog"),P("/api/admin/access-profiles")]);u(s.users),o(i.groups),se(l.profiles)}catch(s){R(s.message)}finally{h(!1)}};'
    $newLoad = @'
const [groupStatus,setGroupStatus]=c.useState("loading");
const loadGroups=async()=>{
  setGroupStatus("loading");
  try {
    o(await loadUserGroupCatalog(P));
    setGroupStatus("ready");
  } catch {
    setGroupStatus("error");
  }
};
const pe=async()=>{
  h(true);
  R("");
  const [directory]=await Promise.allSettled([
    P("/api/admin/users").then(data=>u(data.users)),
    P("/api/admin/access-profiles").then(data=>se(data.profiles)),
    loadGroups()
  ]);
  if(directory.status==="rejected") R(directory.reason.message);
  h(false);
};
'@
    $list = 'm.filter(s=>j(s).includes(j(oe))).map'
    $status = @'
groupStatus==="loading"&&e.jsx("p",{role:"status",children:"Cargando grupos…"}),
groupStatus==="error"&&e.jsxs("div",{className:"access-error",role:"alert",children:["No se pudo cargar la lista de grupos. ",e.jsx("button",{type:"button",onClick:loadGroups,children:"Reintentar"})]}),
groupStatus==="ready"&&!m.length&&e.jsx("p",{children:"No hay grupos disponibles."}),
e.jsx(UserSportGroupPicker,{selected:n.sportAgencyIds??[],request:P,onChange:sportAgencyIds=>A({...n,sportAgencyIds})}),
'@
    $tabs = '["identity","permissions","groups"]'
    $groupLabel = ':`Grupos asignados (${n.groups.length})`'
    $endOfGroupPanel = '})})]},s))]})]}),e.jsxs("footer"'
    $agencyPanel = '})})]},s))]}),V==="agencies"&&e.jsx(UserAgencyAssignmentPicker,{selected:n.agencyIds??[],request:P,onChange:agencyIds=>A({...n,agencyIds})},n.id)]}),e.jsxs("footer"'
    foreach ($marker in @($oldLoad,$list,$tabs,$groupLabel,$endOfGroupPanel)) {
        if (!$value.Contains($marker)) { throw "El modulo base de usuarios no coincide: $marker" }
    }
    $value = $value.Replace($oldLoad,$newLoad).Replace($list,$status+$list)
    $value = $value.Replace($tabs,'["identity","permissions","groups","agencies"]')
    $value = $value.Replace($groupLabel,':s==="groups"?`Grupos asignados (${n.groups.length+Number(!!n.sportAgencyIds?.length)})`:`Agencias individuales (${n.agencyIds?.length??0})`')
    $value = $value.Replace($endOfGroupPanel,$agencyPanel)
    'import {loadUserGroupCatalog} from "./user-group-catalog-V586.js";' + "`n" + $value + "`n" + $picker
}

$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$partial = $destination+'.partial'
$target = [IO.Compression.ZipFile]::Open($partial, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($prefix in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $assets = @('index','AdminPanel','UsersPermissionsWorkspace')
        foreach ($entry in $source.Entries) {
            if (!$entry.Name -or !$entry.FullName.StartsWith($prefix)) { continue }
            $relative = $entry.FullName.Substring($prefix.Length)
            if ($relative.StartsWith('wwwroot/') -or $relative -match '^LEEME_') { continue }
            $name = $entry.FullName.Replace('V580-UNICO.js','V586-UNICO.js')
            if ($relative -match '\.(?:html|js|json)$') {
                $value = (Read-Entry $entry).Replace($oldRelease,$release)
                foreach ($asset in $assets) { $value = $value.Replace("$asset-V580-UNICO.js","$asset-V586-UNICO.js") }
                if ($relative -eq 'assets/UsersPermissionsWorkspace-V580-UNICO.js') { $value = Update-Workspace $value }
                if ($value -cne (Read-Entry $entry) -or $name -cne $entry.FullName) {
                    Write-Entry $target $name $value
                    continue
                }
            }
            $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
            $input = $entry.Open()
            $output = $copy.Open()
            try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
        }
        Write-Entry $target ($prefix+'assets/user-group-catalog-V586.js') $helper
    }
    foreach ($prefix in @('','wwwroot/')) {
        foreach ($assembly in $assemblies) {
            foreach ($suffix in @('.dll','.exe','.deps.json','.runtimeconfig.json')) {
                $file = $assembly+$suffix
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target,(Join-Path $publishRoots[$assembly] $file),($prefix+$file),[IO.Compression.CompressionLevel]::Optimal)
            }
        }
    }
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination
Get-Item -LiteralPath $destination
