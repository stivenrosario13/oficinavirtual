$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item -LiteralPath 'outputs/V589_FORMULARIOS_ADMINISTRATIVOS_DOBLE_RUTA_20261124181540106.zip'
$previous = 'V589-FORMULARIOS-ADMINISTRATIVOS-20261124'
$release = 'V590-FORMULARIOS-ADMINISTRATIVOS-20261124'
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$archiveName = "V590_FORMULARIOS_ADMINISTRATIVOS_DOBLE_RUTA_$stamp.zip"
$destination = Join-Path (Resolve-Path 'outputs').Path $archiveName
$partial = "$destination.partial"
$helper = (& node -p "const s=require('fs').readFileSync('src/lib/labor-benefits-workflow.ts','utf8');require('typescript').transpileModule(s.slice(s.indexOf('const benefitsDepartments:'),s.indexOf('export function isLaborBenefits')),{compilerOptions:{target:9,module:99}}).outputText") -join "`n"
if ($LASTEXITCODE -ne 0 -or !$helper.Contains("session.role === 'Administrator'")) { throw 'Falta el acceso del administrador a cheques.' }
$assemblies = @('RegistroAgencias.SqlServer.V536','RegistroAgencias.SqlServer.V554')
$publishRoots = @{}
foreach ($assembly in $assemblies) {
    $publish = Join-Path ([IO.Path]::GetTempPath()) "registro-agencias-$stamp-$assembly"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly' | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Falló la publicación de $assembly" }
    $publishRoots[$assembly] = $publish
}
function Update-Requests([string]$content) {
    $before = 'return e.jsxs(e.Fragment,{children:[z&&e.jsx(He,{item:z,incidentOperatorAccess:R,onBack:()=>G(null),onChanged:Ge}),e.jsxs("section",{hidden:!!z,className:'
    $children = '"aria-busy":q||$,children:[he&&'
    $embedded = @'
"aria-busy":q||$,children:[z&&e.jsxs("div",{className:"ar-detail-host",role:"region","aria-label":"Expediente del formulario",ref:__focusAdministrativeDetail,tabIndex:-1,children:[
e.jsxs("p",{className:"ar-breadcrumb",children:[c?"Informes de incidentes":"Formularios administrativos"," ",e.jsx("span",{"aria-hidden":true,children:"/"})," Expediente"]}),
e.jsx(He,{item:z,incidentOperatorAccess:R,onBack:()=>G(null),onChanged:Ge})
]}),e.jsxs("div",{className:"ar-board-view",hidden:!!z,children:[he&&
'@
    if (!$content.Contains($before) -or !$content.Contains($children)) { throw 'No se encontró el detalle de Formularios.' }
    'const __focusAdministrativeDetail=element=>element?.focus();'+$content.Replace($before,'return e.jsxs("section",{className:').Replace($children,$embedded.TrimEnd())
}
$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$target = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
$renames = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
try {
    foreach ($entry in $source.Entries) {
        if ($entry.FullName -cmatch '^wwwroot/(?:wwwroot/)?assets/[^/]+\.js$') {
            $renames[$entry.Name] = $entry.Name.Substring(0,$entry.Name.Length-3)+'-V590.js'
        }
    }
    $renames['index-V589-UNICO.js'] = 'index-V590-UNICO.js'
    $renames['administrative-requests-board-V588.css'] = 'administrative-requests-board-V590.css'
    $matcher = [regex]'(?<![\w.-])(?<file>[A-Za-z0-9._-]+\.(?:js|css))(?:\?v=[A-Za-z0-9_-]+)?(?![\w.-])'
    foreach ($entry in $source.Entries) {
        if (!$entry.Name -or $entry.Name -match '^RegistroAgencias\.SqlServer\.V(?:536|554)\.') { continue }
        $name = $entry.FullName
        if ($renames.ContainsKey($entry.Name)) { $name = $name.Substring(0,$name.LastIndexOf('/')+1)+$renames[$entry.Name] }
        $outputEntry = $target.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open()
        $output = $outputEntry.Open()
        try {
            if ($entry.Name -eq 'administrative-requests-board-V588.css') {
                $bytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath 'src/components/vite/administrativeRequestsBoard.css').Path)
                $output.Write($bytes,0,$bytes.Length)
            } elseif ($entry.Name -cmatch '\.(js|html|json)$') {
                $reader = [IO.StreamReader]::new($input,[Text.Encoding]::UTF8,$true,4096,$true)
                try { $content = $reader.ReadToEnd().Replace($previous,$release) } finally { $reader.Dispose() }
                if ($entry.Name -like 'AdministrativeRequests-*-V588-V589.js') { $content = Update-Requests $content }
                if ($entry.Name -eq 'check-departments-V587-V589.js') { $content = $helper }
                $content = $matcher.Replace($content,[Text.RegularExpressions.MatchEvaluator]{
                    param($match)
                    $file = $match.Groups['file'].Value
                    if (!$renames.ContainsKey($file)) { return $match.Value }
                    $versioned = $renames[$file]
                    if ($versioned -eq 'index-V590-UNICO.js') { return $versioned+"?v=$release" }
                    return $versioned
                })
                $bytes = [Text.UTF8Encoding]::new($false).GetBytes($content)
                $output.Write($bytes,0,$bytes.Length)
            } else { $input.CopyTo($output) }
        } finally { $output.Dispose(); $input.Dispose() }
    }
    foreach ($prefix in @('','wwwroot/')) {
        foreach ($assembly in $assemblies) {
            foreach ($extension in @('.dll','.exe','.deps.json','.runtimeconfig.json')) {
                $file = $assembly+$extension
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target,(Join-Path $publishRoots[$assembly] $file),($prefix+$file),[IO.Compression.CompressionLevel]::Optimal)
            }
        }
    }
} finally { $target.Dispose(); $source.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination
Get-Item -LiteralPath $destination
