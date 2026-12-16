$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$previousRelease = 'V629-ALERTAS-DE-TICKETS'
$release = 'V630-AVISOS-ADMIN-Y-SECCIONES'
$output = (Resolve-Path 'outputs').Path
$targets = @('V630_PASO_1_SUBIR_ARCHIVOS.zip','V630_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($target in $targets) {
    if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.partial")) { throw "Already exists: $target" }
}
$scratch = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('ticket-alerts-v630-' + [guid]::NewGuid().ToString('N')))
& node scripts/build-ticket-work-alerts.mjs $scratch.FullName $release
if ($LASTEXITCODE -ne 0) { throw 'Ticket alert build failed.' }
$feature = [IO.File]::ReadAllText((Join-Path $scratch.FullName 'TicketWorkAlerts-V630.js'))

function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive,[string]$path,[string]$value) {
    $entry = $archive.CreateEntry($path,[IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-References([string]$value) {
    $value.Replace('-V629.js','-V630.js').Replace($previousRelease,$release)
}
function New-Archive($sourceName,$targetPath,[scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$targetPath.partial",[IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V629_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source,$archive)
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.Name -notlike '*-V629.js') { continue }
        if ($entry.Name -eq 'TicketWorkAlerts-V629.js') {
            $content = $feature
        } else {
            $content = Read-Entry $entry
            if ($entry.Name -eq 'index-V599-UNICO-V629.js') {
                $content = ($content | & node scripts/patch-v630-mobile-sections.cjs) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$content) { throw "Could not update $($entry.FullName)" }
                $patched++
            }
            $content = Update-References $content
        }
        Write-Entry $archive (Update-References $entry.FullName) $content
    }
    if ($patched -ne 2) { throw "Expected both web roots, found $patched" }
}

New-Archive 'V629_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source,$archive)
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V630.js')) { throw "Unexpected index in $root" }
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('global-ticket-alerts-for-main-admin-and-mobile-sections-V630') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}

foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
