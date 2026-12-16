$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item -LiteralPath 'outputs/V586_DISENO_ORIGINAL_SPORT_DESPLEGADO_DOBLE_RUTA_20261124171240247.zip'
$oldRelease = 'V586-DISENO-ORIGINAL-SPORT-DESPLEGADO-20261124'
$release = 'V587-DISENO-ORIGINAL-FLUJO-CHEQUES-20261124'
$stamp = Get-Date -Format yyyyMMddHHmmssfff
$destination = Join-Path (Resolve-Path 'outputs').Path "V587_FLUJO_CHEQUES_DOBLE_RUTA_$stamp.zip"
$helper = (& node -p "const s=require('fs').readFileSync('src/lib/labor-benefits-workflow.ts','utf8');require('typescript').transpileModule(s.slice(s.indexOf('const benefitsDepartments:'),s.indexOf('export function isLaborBenefits')),{compilerOptions:{target:9,module:99}}).outputText") -join "`n"
if ($LASTEXITCODE -ne 0 -or !$helper.Contains('export function canSeeBenefitsInDepartment')) { throw 'Falta el control de departamento.' }

function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive, $name, $value) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Replace-Required([string]$value, [string]$before, [string]$after) {
    if (!$value.Contains($before)) { throw "No coincide el módulo de publicación: $before" }
    $value.Replace($before,$after)
}
function Update-Checks([string]$value, [string]$name) {
    if ($name -like 'AdministrativeRequests-*.js') {
        $value = Replace-Required $value 'c=A||R,W=' 'c=A||R,__showChecks=!o&&!c&&__canSeeChecks(d,v),W='
        $value = Replace-Required $value '.filter(N=>{var P;return c?' '.filter(N=>{var P;if(!__showChecks&&__isBenefits(N))return false;return c?'
        $value = Replace-Required $value '[g,c,u,p]);t.useEffect' '[g,c,u,p,__showChecks]);t.useEffect'
        $value = Replace-Required $value '...Object.entries(__benefitsNames).filter(([key])=>!["pending","correction_requested","cancelled"].includes(key))' '...(__showChecks?Object.entries(__benefitsNames).filter(([key])=>!["pending","cancelled"].includes(key)):[])'
        $value = Replace-Required $value '"Todas las solicitudes":Te[I]' '"Todas las solicitudes":(Te[I]||__benefitsNames[I])'
        return 'import {canSeeBenefitsInDepartment as __canSeeChecks} from "./check-departments-V587.js";'+$value
    }
    if ($name -like 'AdministrativeRequestComposer-*.js') {
        $value = Replace-Required $value 'g=o.role==="Administrative"||["Administración","ADMINISTRATIVE"].includes(p),C=o.role==="HumanResources"||["Recursos Humanos","HUMAN_RESOURCES"].includes(p),w=s=>s.kind==="labor_benefits_request"?g||C:' '__checkDepartment=__canSeeChecks(o,p)?__checkAccountDepartment(o):"",g=__checkDepartment==="Administración",w=s=>s.kind==="labor_benefits_request"?__checkDepartment==="Recursos Humanos":'
        $value = Replace-Required $value 'Recursos Humanos y Administración remiten a Contabilidad las prestaciones que deben pagarse mediante cheque.' 'Recursos Humanos solicita a Contabilidad la revisión de las prestaciones que deben pagarse mediante cheque.'
        return 'import {canSeeBenefitsInDepartment as __canSeeChecks,benefitsAccountDepartment as __checkAccountDepartment} from "./check-departments-V587.js";'+$value
    }
    if ($name -eq 'labor-benefits-workflow-V560.js') {
        $value = Replace-Required $value 'checks_ready:"Cheques listos para entrega",' 'checks_ready:"Cheques listos para entrega",checks_authorized:"Cheques autorizados para Caja",'
        $value = Replace-Required $value 'checks_ready:"LISTOS",' 'checks_ready:"LISTOS",checks_authorized:"CHEQUES AUTORIZADOS",'
        return Replace-Required $value '"checks_ready","cashier_received"' '"checks_ready","checks_authorized","cashier_received"'
    }
    if ($name -like 'administrative-form-data-*.js') {
        return $value.Replace('Recursos Humanos y Administración · Solicitud a Contabilidad','Solicitud a Contabilidad')
    }
    $value
}

$assemblies = @('RegistroAgencias.SqlServer.V536', 'RegistroAgencias.SqlServer.V554')
$publishRoots = @{}
foreach ($assembly in $assemblies) {
    $publish = Join-Path ([IO.Path]::GetTempPath()) "registro-agencias-$stamp-$assembly"
    & dotnet publish api/RegistroAgencias.Api.csproj -c Release --no-self-contained "-p:AssemblyName=$assembly" '-p:UseAppHost=true' -o $publish --verbosity quiet '-clp:ErrorsOnly' | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Fallo la publicación de $assembly" }
    $publishRoots[$assembly] = $publish
}
$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$partial = "$destination.partial"
$target = [IO.Compression.ZipFile]::Open($partial, [IO.Compression.ZipArchiveMode]::Create)
try {
    $replacements = @{'V586-UNICO.js'='V587-UNICO.js';'labor-benefits-workflow-V560.js'='labor-benefits-workflow-V587.js'}
    foreach ($entry in $source.Entries) {
        if (!$entry.Name -or $entry.Name -match '^RegistroAgencias\.SqlServer\.V(?:536|554)\.') { continue }
        if ($entry.Name -match '^AdministrativeRequests-|^AdministrativeRequestComposer-' -and $entry.Name.EndsWith('.js')) {
            $replacements[$entry.Name] = $entry.Name.Replace('.js','-V587.js')
        }
    }
    foreach ($entry in $source.Entries) {
        if (!$entry.Name -or $entry.Name -match '^RegistroAgencias\.SqlServer\.V(?:536|554)\.') { continue }
        $name = $entry.FullName
        foreach ($file in $replacements.Keys) { $name = $name.Replace($file,$replacements[$file]) }
        if ($entry.Name -match '\.(?:html|js|json)$') {
            $original = Read-Entry $entry
            $value = (Update-Checks $original $entry.Name).Replace($oldRelease,$release)
            foreach ($file in $replacements.Keys) { $value = $value.Replace($file,$replacements[$file]) }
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
    foreach ($prefix in @('wwwroot/','wwwroot/wwwroot/')) { Write-Entry $target ($prefix+'assets/check-departments-V587.js') $helper }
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
