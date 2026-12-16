$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$previousRelease = 'V637-TALLER-ENVIO-DIRECTO'
$release = 'V638-PERFILES-ADMINISTRATIVOS-QR'
$output = (Resolve-Path 'outputs').Path
$targets = @('V638_PASO_1_SUBIR_ARCHIVOS.zip','V638_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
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
function Update-References([string]$value) { $value.Replace('-V637.js','-V638.js').Replace($previousRelease,$release) }
function New-Archive($sourceName,$targetPath,[scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$targetPath.partial",[IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V637_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source,$archive)
    $patched = 0
    foreach ($entry in $source.Entries) {
        if ($entry.Name -notlike '*-V637.js') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -match '^(index-V599-UNICO|AdministrativeRequests|AdministrativeRequestComposer|check-departments|labor-benefits-workflow|InstitutionalDocumentDetail)-') {
            $content = ($content | & node scripts/patch-v638-administrative-profiles.cjs $entry.Name) -join [Environment]::NewLine
            if ($LASTEXITCODE -ne 0 -or !$content) { throw "Could not update $($entry.FullName)" }
            $patched++
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($patched -ne 22) { throw "Expected eleven updated modules per web root, found $patched" }
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        Write-Entry $archive ($root+'assets/administrative-form-alerts-v638.css') ([IO.File]::ReadAllText((Resolve-Path 'src/components/vite/administrativeFormAlerts.css')))
    }
}
New-Archive 'V637_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source,$archive)
    foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V638.js')) { throw "Unexpected index in $root" }
        $index = $index.Replace('</head>','<link rel="stylesheet" href="/assets/administrative-form-alerts-v638.css"></head>')
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('administrative-profile-permissions-alerts-qr-V638') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
