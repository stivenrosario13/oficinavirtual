$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$previousRelease = 'V640-SELLOS-PRIMERA-HOJA'
$release = 'V641-RETIRO-CONTRATOS-AVISOS'
$output = (Resolve-Path 'outputs').Path
$targets = @('V641_PASO_1_SUBIR_ARCHIVOS.zip','V641_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($target in $targets) {
    if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.partial")) { throw "Already exists: $target" }
}
function Read-Entry($entry) {
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive,[string]$path,[string]$value) {
    $entry = $archive.CreateEntry($path,[IO.Compression.CompressionLevel]::Optimal)
    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-References([string]$value) { $value.Replace('-V640.js','-V641.js').Replace($previousRelease,$release) }
function New-Archive($sourceName,$targetPath,[scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$targetPath.partial",[IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V640_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source,$archive)
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.Name -notlike '*-V640.js') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -match '^(index-V599-UNICO|AdministrativeRequests|AdministrativePortal|administrative-requests-board)-') {
            $content = ($content | & node scripts/patch-v641-administrative-intake.cjs $entry.Name) -join [Environment]::NewLine
            if ($LASTEXITCODE -ne 0 -or !$content) { throw "Could not update $($entry.FullName)" }
            $patched++
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($patched -ne 16) { throw "Expected eight updated modules per web root, found $patched" }
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        Write-Entry $archive ($root+'assets/administrative-intake-v641.css') ([IO.File]::ReadAllText((Resolve-Path 'src/components/vite/administrativeIntake.css')))
    }
}
New-Archive 'V640_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source,$archive)
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V641.js')) { throw "Unexpected index in $root" }
        $index = $index.Replace('</head>','<link rel="stylesheet" href="/assets/administrative-intake-v641.css"></head>')
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('administrative-intake-V641') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
