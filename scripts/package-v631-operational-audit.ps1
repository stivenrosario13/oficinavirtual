$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$previousRelease = 'V630-AVISOS-ADMIN-Y-SECCIONES'
$release = 'V631-AUDITORIA-Y-TICKETS'
$output = (Resolve-Path 'outputs').Path
$targets = @('V631_PASO_1_SUBIR_ARCHIVOS.zip','V631_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($target in $targets) {
    if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.partial")) { throw "Already exists: $target" }
}
$scratch = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('audit-v631-' + [guid]::NewGuid().ToString('N')))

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
    $value.Replace('-V630.js','-V631.js').Replace($previousRelease,$release)
}
function New-Archive($sourceName,$targetPath,[scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$targetPath.partial",[IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V630_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source,$archive)
    $excel = @($source.Entries.Name | Where-Object { $_ -like 'exceljs.min-*-V630.js' } | Sort-Object -Unique)
    $pdf = @($source.Entries.Name | Where-Object { $_ -like 'jspdf.es.min-*-V630.js' } | Sort-Object -Unique)
    if ($excel.Count -ne 1 -or $pdf.Count -ne 1) { throw 'Unexpected report dependencies.' }
    & node scripts/build-v631-audit.mjs $scratch.FullName $release (Update-References $excel[0]) (Update-References $pdf[0])
    if ($LASTEXITCODE -ne 0) { throw 'Audit build failed.' }
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.Name -notlike '*-V630.js') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -match '^(TicketCenter|OperationsCenter)-') {
            $content = ($content | & node scripts/patch-v631-support-and-audit.cjs $entry.Name) -join "`n"
            if ($LASTEXITCODE -ne 0 -or !$content) { throw "Could not update $($entry.FullName)" }
            $patched++
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($patched -ne 4) { throw "Expected both updated modules in both roots, found $patched" }
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        foreach ($asset in (Get-ChildItem -LiteralPath $scratch.FullName -Filter '*.js')) {
            Write-Entry $archive ($root+'assets/'+$asset.Name) ([IO.File]::ReadAllText($asset.FullName))
        }
        Write-Entry $archive ($root+'assets/operational-access-reports-V631.css') ([IO.File]::ReadAllText((Resolve-Path 'src/operational-access-reports.css').Path))
    }
}

New-Archive 'V630_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source,$archive)
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V631.js')) { throw "Unexpected index in $root" }
        $index = $index.Replace('</head>','<link rel="stylesheet" href="/assets/operational-access-reports-V631.css"></head>')
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('full-ticket-navigation-supervisor-groups-and-operational-reports-V631') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}

foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
