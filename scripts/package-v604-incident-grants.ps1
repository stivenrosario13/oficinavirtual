param([switch]$TwoStage)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$base = Get-Item 'outputs/V603_RETIRO_QR_ALMACEN_DOBLE_RUTA_20261126165514703.zip'
$previous = 'V603-RETIRO-QR-Y-CACHE-ALMACEN-20261126'
$release = 'V604-PERMISOS-INFORMES-INCIDENTES-20261126'
$destination = Join-Path $base.DirectoryName ('V604_PERMISOS_INFORMES_INCIDENTES_{0}.zip' -f (Get-Date -Format yyyyMMddHHmmssfff))
$partial = "$destination.partial"
$before = '["yessicamercedes","yesicamercedes","luciannygonzalez","luciannygonzales"].includes(Gv(h))'
$after = $before + '||["eddi.bono@grupotejeda.local","joel.vizcaino@grupotejeda.local"].includes(o.trim().toLowerCase())'
$expectedPatches = 14
$assetFrom = '-V603.js'
$assetTo = '-V604.js'
$backendVersion = '604'
if ($TwoStage) {
    $base = Get-Item 'outputs/V604_PERMISOS_INFORMES_INCIDENTES_20261126173651011.zip'
    $previous = $release
    $release = 'V605-DOBLE-AUTORIZACION-INCIDENTES-20261126'
    $destination = Join-Path $base.DirectoryName ('V605_DOBLE_AUTORIZACION_INCIDENTES_{0}.zip' -f (Get-Date -Format yyyyMMddHHmmssfff))
    $partial = "$destination.partial"
    $expectedPatches = 4
    $assetFrom = '-V604.js'
    $assetTo = '-V605.js'
    $backendVersion = '605'
    $component = (& node -p "require('typescript').transpileModule(require('fs').readFileSync('src/components/vite/IncidentTicketDecisions.tsx','utf8'),{compilerOptions:{target:9,module:99,jsx:4}}).outputText") -join "`n"
    $component = [regex]::Replace($component, '(?m)^import [^\r\n]+\r?\n', '')
    $component = $component.Replace('export default function IncidentTicketDecisions(', 'function da(')
    $component = '{const {jsx:_jsx,jsxs:_jsxs}=e,{useState}=h,apiFetch=oe,CheckCircle2=Ie,XCircle=Te;' + "`n" + $component + "`n" + 'var __incidentDecisions=da;}'
    $seals = (& node -p "require('typescript').transpileModule(require('fs').readFileSync('src/components/vite/incidentDecisionSeals.ts','utf8'),{compilerOptions:{target:9,module:99}}).outputText") -join "`n"
    $seals = $seals.Replace('export function drawIncidentDecisionSeals(', 'function drawIncidentDecisionSeals(')
    if (!$component.Contains('function da(') -or !$seals.Contains('function drawIncidentDecisionSeals(')) { throw 'Invalid compiled incident modules.' }
}
$assemblies = @{}
foreach ($version in @('536', '554')) {
    foreach ($extension in @('.dll', '.exe', '.deps.json', '.runtimeconfig.json')) {
        $name = "RegistroAgencias.SqlServer.V$version$extension"
        $assemblies[$name] = (Resolve-Path "outputs/_publish_v${backendVersion}_v$version/$name").Path
    }
}

function Read-Text($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Write-Text($archive, [string]$name, [string]$value) {
    $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}

$source = [IO.Compression.ZipFile]::OpenRead($base.FullName)
$target = [IO.Compression.ZipFile]::Open($partial, [IO.Compression.ZipArchiveMode]::Create)
try {
    $patches = 0
    $serverFiles = 0
    foreach ($entry in $source.Entries) {
        if (!$entry.Name) { continue }
        if ($assemblies.ContainsKey($entry.Name)) {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($target, $assemblies[$entry.Name], $entry.FullName, [IO.Compression.CompressionLevel]::Optimal)
            $serverFiles++
            continue
        }
        $name = $entry.FullName.Replace($assetFrom, $assetTo)
        if ($entry.Name -match '\.(js|html|json)$') {
            $value = (Read-Text $entry).Replace($previous, $release).Replace($assetFrom, $assetTo)
            if ($TwoStage -and $entry.Name -match '^InstitutionalDocumentDetail-.*\.js$') {
                $start = $value.IndexOf('const ca=a=>new Intl.NumberFormat')
                $end = $value.IndexOf('const le=a=>a.trim().toLocaleLowerCase("es")', $start)
                if ($start -lt 0 -or $end -le $start -or !$value.Contains('e.jsx(da,')) { throw "Unknown decision module: $name" }
                $value = $value.Substring(0,$start) + $component + $value.Substring($end)
                $value = $value.Replace('e.jsx(da,','e.jsx(__incidentDecisions,')
                $hook = 'if(I){const i=qe(v,w.getPages().map(j=>j.getSize()));'
                $receive = 'fe=!__isBenefits(a)&&P&&!a.receivedUtc'
                if (!$value.Contains($hook) -or !$value.Contains($receive)) { throw "Missing incident PDF or receipt anchor: $name" }
                $value = $seals + "`n" + $value.Replace($hook, $hook + 'if(r.administrativeRequest?.formType==="INCIDENT_REPORT"&&drawIncidentDecisionSeals(n,r.administrativeRequest.formData,i,{font:s,bold:o,brand:b,qr:M,rgb:l},r.status))return await T();')
                $value = $value.Replace($receive,'fe=a.incidentDecisionStage!==2&&!__isBenefits(a)&&P&&!a.receivedUtc')
                $patches++
            } elseif (!$TwoStage -and $entry.Name.EndsWith('.js') -and $value.Contains($before)) {
                $value = $value.Replace($before, $after)
                $patches++
            }
            if ($entry.Name -eq 'version-web.json') {
                if ($TwoStage) {
                    $value = $value.Replace('V604-incident-grants', 'V605-incident-two-stage')
                    $value = $value.Replace('"changes": [', '"changes": [' + "`n    `"incident-two-stage-review-and-authorization-v605`",")
                } else {
                    $value = $value.Replace('"apiRelease": "backend-preservado"', '"apiRelease": "V604-incident-grants"')
                    $value = $value.Replace('"changes": [', '"changes": [' + "`n    `"incident-approval-eddi-and-joel-v604`",")
                }
            }
            Write-Text $target $name $value
            continue
        }
        $copy = $target.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
        $input = $entry.Open()
        $output = $copy.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
    }
    if ($patches -ne $expectedPatches -or $serverFiles -ne 16) { throw "Expected $expectedPatches browser modules and 16 server files. Found $patches and $serverFiles." }
    if ($TwoStage) {
        Write-Text $target 'LEEME_ACTUALIZAR_V605.txt' 'Actualice sobre V603 o V604 con el sitio detenido. Conserve web.config y la configuracion existente. Publique servidor y archivos web incluidos. Los informes pendientes requieren revision y autorizacion final. No requiere migracion SQL.'
    } else {
        Write-Text $target 'LEEME_ACTUALIZAR_V604.txt' 'Actualice sobre V603 con el sitio detenido. Conserve el web.config y la configuracion existente. Publique el servidor y los archivos web incluidos. Las cuentas institucionales de Eddi Bono y Joel Vizcaino reciben acceso a Informes de incidentes. No requiere migracion SQL.'
    }
} finally { $target.Dispose(); $source.Dispose() }

$archive = [IO.Compression.ZipFile]::OpenRead($partial)
try {
    $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($entry in $archive.Entries) { if (!$names.Add($entry.FullName)) { throw "Duplicate: $($entry.FullName)" } }
    foreach ($root in @('wwwroot/', 'wwwroot/wwwroot/')) {
        $mainName = 'index-V599-UNICO' + $assetTo
        $main = $archive.GetEntry($root + 'assets/' + $mainName)
        if (!$main -or !(Read-Text $main).Contains($after)) { throw "Missing incident operator grant in $root" }
        $html = Read-Text ($archive.GetEntry($root + 'index.html'))
        if (!$html.Contains($release) -or !$html.Contains($mainName)) { throw "Stale entry point in $root" }
    }
    foreach ($entry in $archive.Entries | Where-Object { $_.Name.EndsWith('.js') }) {
        $folder = $entry.FullName.Substring(0, $entry.FullName.LastIndexOf('/') + 1)
        foreach ($match in [regex]::Matches((Read-Text $entry), '(?:from|import\()["'']\./(?<file>[^"'']+\.js)(?:\?[^"'']*)?["'']')) {
            if (!$names.Contains($folder + $match.Groups['file'].Value)) { throw "Missing import in $($entry.FullName): $match" }
        }
    }
} finally { $archive.Dispose() }
Move-Item -LiteralPath $partial -Destination $destination
$hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$destination.sha256.txt", "$hash  $([IO.Path]::GetFileName($destination))`r`n")
Write-Output $destination
