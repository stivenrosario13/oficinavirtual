param([switch]$ReplaceGenerated)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$release = 'V614-SELLOS-Y-RETIRO-QR-CHEQUES'
$oldRuntime = 'V611-MOVIL-NAVEGACION-INFERIOR'
$oldRelease = 'V613-TITULOS-CENTRADOS-MOVIL-Y-ESCRITORIO'
$output = (Resolve-Path 'outputs').Path
$destinations = @('V614_CHEQUES_PASO_1_SUBIR_ARCHIVOS.zip','V614_CHEQUES_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
foreach ($destination in $destinations) {
    if ((!$ReplaceGenerated -and (Test-Path -LiteralPath $destination)) -or (Test-Path -LiteralPath "$destination.partial")) { throw "Already exists: $destination" }
}

function Read-Entry($entry) {
    $reader=[IO.StreamReader]::new($entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Write-Entry($archive,[string]$path,[string]$value) {
    $entry=$archive.CreateEntry($path,[IO.Compression.CompressionLevel]::Optimal)
    $writer=[IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($value) } finally { $writer.Dispose() }
}
function Update-References([string]$value) { $value.Replace('-V611.js','-V614.js').Replace($oldRuntime,$release) }

$assets = [IO.Compression.ZipFile]::OpenRead((Resolve-Path 'outputs/V611_PASO_1_SUBIR_ARCHIVOS.zip').Path)
$activation = [IO.Compression.ZipFile]::OpenRead((Resolve-Path 'outputs/V613_PASO_2_ACTIVAR.zip').Path)
try {
    $target = [IO.Compression.ZipFile]::Open("$($destinations[0]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        $patched = 0
        $patchedBoards = 0
        foreach ($entry in $assets.Entries) {
            if ($entry.FullName -notmatch '^wwwroot/(?:wwwroot/)?assets/[^/]+-V611\.js$') { continue }
            $text = Read-Entry $entry
            if ($entry.Name -match '^labor-benefits-workflow-.+-V611\.js$') {
                $text = ($text | & node scripts/patch-v614-benefits-seals.cjs) -join "`n"
                if ($LASTEXITCODE -ne 0 -or !$text.Contains('drawBenefitsAuthorizationSeal')) { throw "Benefits patch failed: $($entry.FullName)" }
                $patched++
            }
            if ($entry.Name -match '^AdministrativeRequests-.+-V611\.js$' -and $text.Contains('incidentOperatorAccess:R,onBack:()=>G(null),onChanged:Ge')) {
                $callback = 'async function Ge(){await C(),z&&G(await j(`/api/institutional-documents/${z.id}`));}'
                if (!$text.Contains($callback) -or !$text.Contains('isLaborBenefits as __isBenefits')) { throw "Unexpected benefits detail callback: $($entry.FullName)" }
                $replacement = 'async function Ge(updated){if(z&&__isBenefits(z)){G(updated??await j(`/api/institutional-documents/${z.id}`));void C();return;}await C(),z&&G(await j(`/api/institutional-documents/${z.id}`));}'
                $text = $text.Replace($callback,$replacement)
                $patchedBoards++
            }
            Write-Entry $target ($entry.FullName.Replace('-V611.js','-V614.js')) (Update-References $text)
        }
        if ($patched -ne 2) { throw "Expected two benefits modules, found $patched" }
        if ($patchedBoards -ne 6) { throw "Expected six administrative boards, found $patchedBoards" }
    } finally { $target.Dispose() }

    $target = [IO.Compression.ZipFile]::Open("$($destinations[1]).partial",[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($root in @('wwwroot/','wwwroot/wwwroot/')) {
            $index = Read-Entry ($activation.GetEntry($root+'index.html'))
            if (!$index.Contains($oldRelease) -or !$index.Contains('index-V599-UNICO-V611.js')) { throw "Unexpected index in $root" }
            Write-Entry $target ($root+'index.html') (Update-References $index.Replace($oldRelease,$release))
            $version = Read-Entry ($activation.GetEntry($root+'version-web.json'))
            $version = $version.Replace($oldRelease,$release).Replace('"changes": [','"changes": ['+"`n    `"benefits-warehouse-style-qr-and-manual-custody-signatures-v614`",")
            Write-Entry $target ($root+'version-web.json') $version
        }
    } finally { $target.Dispose() }
} finally { $assets.Dispose(); $activation.Dispose() }

foreach ($destination in $destinations) {
    Move-Item -LiteralPath "$destination.partial" -Destination $destination -Force:$ReplaceGenerated
    Write-Output $destination
}
