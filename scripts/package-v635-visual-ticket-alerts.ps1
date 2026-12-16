$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$previousRelease = 'V634-AUDITORIA-GENERAL'
$release = 'V635-AVISOS-SOLO-TEXTO'
$output = (Resolve-Path 'outputs').Path
$targets = @('V635_PASO_1_SUBIR_ARCHIVOS.zip','V635_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($target in $targets) {
    if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.partial")) { throw "Already exists: $target" }
}
$scratch = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('alerts-v635-' + [guid]::NewGuid().ToString('N')))
& node scripts/build-ticket-work-alerts.mjs $scratch.FullName $release
if ($LASTEXITCODE -ne 0) { throw 'Ticket alert build failed.' }
$feature = [IO.File]::ReadAllText((Join-Path $scratch.FullName 'TicketWorkAlerts-V635.js'))
if ($feature -match 'speechSynthesis|Silenciar voz|Activar voz') { throw 'Unexpected speech controls in the ticket alert.' }

function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive,[string]$path,[string]$value) {
    $entry = $archive.CreateEntry($path,[IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-References([string]$value) { $value.Replace('-V634.js','-V635.js').Replace($previousRelease,$release) }
function New-Archive($sourceName,$targetPath,[scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$targetPath.partial",[IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V634_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source,$archive)
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.Name -notlike '*-V634.js') { continue }
        if ($entry.Name -eq 'TicketWorkAlerts-V634.js') {
            $content = $feature
            $patched++
        } else {
            $content = Update-References (Read-Entry $entry)
        }
        Write-Entry $archive (Update-References $entry.FullName) $content
    }
    if ($patched -ne 2) { throw "Expected one alert per web root, found $patched" }
}
New-Archive 'V634_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source,$archive)
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V635.js')) { throw "Unexpected index in $root" }
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('visual-ticket-alerts-without-speech-V635') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
