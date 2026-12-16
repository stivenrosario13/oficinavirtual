$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$release = 'V629-ALERTAS-DE-TICKETS'
$output = (Resolve-Path 'outputs').Path
$destinations = @('V629_PASO_1_SUBIR_ARCHIVOS.zip','V629_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($destination in $destinations) {
    if ((Test-Path -LiteralPath $destination) -or (Test-Path -LiteralPath "$destination.partial")) { throw "Already exists: $destination" }
}
$scratch = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('ticket-alerts-v629-' + [guid]::NewGuid().ToString('N')))
& node scripts/build-ticket-work-alerts.mjs $scratch.FullName $release
if ($LASTEXITCODE -ne 0) { throw 'Ticket alert build failed.' }
$feature = [IO.File]::ReadAllText((Join-Path $scratch.FullName 'TicketWorkAlerts-V629.js'))
$facts = [IO.File]::ReadAllText((Join-Path $scratch.FullName 'SupportCaseFacts-V629.js'))
$style = [IO.File]::ReadAllText((Resolve-Path 'src/ticket-work-alerts.css').Path)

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
    $value.Replace('-V627.js','-V629.js').Replace('V627-FORMULARIOS-DATOS-PRIMERO',$release).Replace('V628-CONTACTO-TICKETS-INCIDENTES',$release)
}

$assets = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V627_PASO_1_SUBIR_ARCHIVOS.zip'))
$activation = [IO.Compression.ZipFile]::OpenRead((Join-Path $output 'V628_PASO_2_ACTIVAR.zip'))
try {
    $target = [IO.Compression.ZipFile]::Open("$($destinations[0]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        $patched = 0
        $ticketWorkspaces = 0
        foreach ($entry in $assets.Entries) {
            if ($entry.Name -notlike '*-V627.js') { continue }
            $source = Read-Entry $entry
            if ($source.Contains('workspace${Fl?" incident-report-workspace"')) {
                $source = ($source | & node scripts/patch-v629-ticket-work-alerts.cjs) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$source) { throw "Could not patch $($entry.FullName)" }
                $patched++
            }
            if ($entry.Name -like 'TicketCenter-*-V627.js') {
                $source = ($source | & node scripts/patch-v629-support-case-facts.cjs) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$source) { throw "Could not patch $($entry.FullName)" }
                $ticketWorkspaces++
            }
            Write-Entry $target (Update-References $entry.FullName) (Update-References $source)
        }
        if ($patched -ne 14) { throw "Expected 14 portal entries across both roots, found $patched" }
        if ($ticketWorkspaces -ne 2) { throw "Expected one ticket workspace per root, found $ticketWorkspaces" }
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
            Write-Entry $target ($root+'assets/TicketWorkAlerts-V629.js') $feature
            Write-Entry $target ($root+'assets/SupportCaseFacts-V629.js') $facts
            Write-Entry $target ($root+'assets/ticket-work-alerts-V629.css') $style
        }
    } finally { $target.Dispose() }

    $target = [IO.Compression.ZipFile]::Open("$($destinations[1]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
            $index = Update-References (Read-Entry ($activation.GetEntry($root+'index.html')))
            if (!$index.Contains('index-V599-UNICO-V629.js') -or !$index.Contains('portal-incident-ticket-layout-V628.css')) { throw "Unexpected index in $root" }
            $index = $index.Replace('</head>','<link rel="stylesheet" href="/assets/ticket-work-alerts-V629.css"></head>')
            Write-Entry $target ($root+'index.html') $index
            $version = (Read-Entry ($activation.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
            $version.release = $release
            $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
            $version.changes = @('scoped-ticket-work-alerts-with-voice-and-mute-V629','support-case-details-and-supervisor-ticket-title-V629') + @($version.changes)
            Write-Entry $target ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
        }
    } finally { $target.Dispose() }
} finally { $assets.Dispose(); $activation.Dispose() }

foreach ($destination in $destinations) {
    Move-Item -LiteralPath "$destination.partial" -Destination $destination
    Write-Output $destination
}
