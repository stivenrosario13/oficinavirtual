$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V665-ATLAS-SATELITAL'
$release = 'V667-INICIO-MOVIL-ATLAS'
$output = (Resolve-Path 'outputs').Path
$roots = @('wwwroot/', 'wwwroot/wwwroot/')
$targets = @('V667_PASO_1_SUBIR_ARCHIVOS.zip', 'V667_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($target in $targets) {
    if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.partial")) { throw "Already exists: $target" }
}
function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive, [string]$path, [string]$value) {
    $entry = $archive.CreateEntry($path, [IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-References([string]$value) { $value.Replace('-V665.js', '-V667.js').Replace($oldRelease, $release) }
function New-Archive($sourceName, $target, [scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$target.partial", [IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V665_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source, $archive)
    $patched = 0
    $homeCount = 0
    foreach ($entry in $source.Entries) {
        if ($entry.FullName -notmatch '/assets/[^/]+-V665\.js$') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -like 'AdminPanel-*-V665.js') {
            $content = ($content | & node scripts/patch-v664-evidence-atlas.cjs) -join [Environment]::NewLine
            if (!$content -or $LASTEXITCODE -ne 0) { throw "Could not update $($entry.FullName)" }
            $patched++
        }
        if ($entry.Name -eq 'index-V599-UNICO-V665.js') {
            $content = ($content | & node scripts/patch-v663-home.cjs --mobile-permissions) -join [Environment]::NewLine
            if (!$content -or $LASTEXITCODE -ne 0) { throw 'Could not update Inicio.' }
            $homeCount++
        }
        if ($entry.Name -like 'AdministrativeRequests-*-V665.js') {
            $before = '__scopeRows=N=>{var P;if(!__showChecks&&isCheckForm(N))return false;'
            if (!$content.Contains($before)) { throw "Missing administrative scope in $($entry.FullName)." }
            $content = $content.Replace($before, '__scopeRows=N=>{var P;if(d.role==="GroupAdministrator"&&N.isOwner!==true)return false;if(!__showChecks&&isCheckForm(N))return false;')
            $content = $content.Replace('F=ne.get(g)??__boardSnapshot(d.id,__administrativeBoardUrl)?.filter(__scopeRows)', 'F=(ne.get(g)??__boardSnapshot(d.id,__administrativeBoardUrl))?.filter(__scopeRows)')
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($homeCount -ne $roots.Count) { throw "Unexpected Inicio module count: $homeCount" }
    if ($patched -ne (5 * $roots.Count)) { throw "Expected five updated web modules per web root, found $patched" }
    foreach ($root in $roots) {
        Write-Entry $archive ($root+'assets/evidence-atlas-v667.css') ([IO.File]::ReadAllText((Resolve-Path 'src/components/vite/evidenceAtlasMap.css')))
        Write-Entry $archive ($root+'assets/portal-home-v667.css') ([IO.File]::ReadAllText((Resolve-Path 'src/components/vite/portalHomeDashboard.css')))
    }
}

New-Archive 'V665_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source, $archive)
    foreach ($root in $roots) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V667.js')) { throw "Unexpected index in $root" }
        $index=$index.Replace('/assets/evidence-atlas-v665.css','/assets/evidence-atlas-v667.css').Replace('/assets/portal-home-v663.css','/assets/portal-home-v667.css')
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('mobile-home-role-visibility-expanded-atlas-v667') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
