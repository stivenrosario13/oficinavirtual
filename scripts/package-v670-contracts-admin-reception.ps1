$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $OutputEncoding

$oldRelease = 'V668-GOOGLE-MAPS-SATELITAL'
$release = 'V670-CONSULTA-CONTRATOS-ADMIN-RECEPCION'
$output = (Resolve-Path 'outputs').Path
$roots = @('wwwroot/', 'wwwroot/wwwroot/')
$targets = @('V670_PASO_1_SUBIR_ARCHIVOS.zip', 'V670_PASO_2_ACTIVAR.zip') | ForEach-Object { Join-Path $output $_ }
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
function Update-References([string]$value) { $value.Replace('-V668.js', '-V670.js').Replace($oldRelease, $release) }
function New-Archive($sourceName, $target, [scriptblock]$write) {
    $source = [IO.Compression.ZipFile]::OpenRead((Join-Path $output $sourceName))
    try {
        $archive = [IO.Compression.ZipFile]::Open("$target.partial", [IO.Compression.ZipArchiveMode]::Create)
        try { & $write $source $archive } finally { $archive.Dispose() }
    } finally { $source.Dispose() }
}

New-Archive 'V668_PASO_1_SUBIR_ARCHIVOS.zip' $targets[0] {
    param($source, $archive)
    $main = 0
    $forms = 0
    foreach ($entry in $source.Entries) {
        if ($entry.FullName -notmatch '/assets/[^/]+-V668\.js$') { continue }
        $content = Read-Entry $entry
        if ($entry.Name -eq 'index-V599-UNICO-V668.js') {
            $before = 'canLookupContracts=canViewForms&&(J||ae||Pe)'
            $after = 'canLookupContracts=canViewForms&&(r.role==="Administrator"||["Administrative","Department"].includes(r.role)&&["diana.ventura","emely.figueroa"].includes(r.email.trim().toLowerCase().split(/[\\/]/).at(-1).split("@")[0]))'
            if (!$content.Contains($before)) { throw 'Missing the contract consultation gate.' }
            $content = $content.Replace($before, $after)
            $main++
        }
        if ($entry.Name -like 'AdministrativeRequests-*-V668.js') {
            $before = 'function Ta(props){return props.session.permissions.canViewDocuments===true?'
            $after = 'function Ta(props){return props.session.permissions.canViewDocuments===true&&(!props.ownerLookup||props.session.role==="Administrator"||["Administrative","Department"].includes(props.session.role)&&["diana.ventura","emely.figueroa"].includes(props.session.email.trim().toLowerCase().split(/[\\/]/).at(-1).split("@")[0]))?'
            if (!$content.Contains($before)) { throw 'Missing the contract component entry.' }
            $content = $content.Replace($before, $after)
            $forms++
        }
        Write-Entry $archive (Update-References $entry.FullName) (Update-References $content)
    }
    if ($main -ne $roots.Count -or $forms -ne 3 * $roots.Count) { throw 'Unexpected number of contract modules.' }
}

New-Archive 'V668_PASO_2_ACTIVAR.zip' $targets[1] {
    param($source, $archive)
    foreach ($root in $roots) {
        $index = Update-References (Read-Entry ($source.GetEntry($root+'index.html')))
        if (!$index.Contains('index-V599-UNICO-V670.js')) { throw "Unexpected index in $root" }
        Write-Entry $archive ($root+'index.html') $index
        $version = (Read-Entry ($source.GetEntry($root+'version-web.json'))) | ConvertFrom-Json
        $version.release = $release
        $version.builtAt = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-4)).ToString('yyyy-MM-ddTHH:mm:sszzz')
        $version.changes = @('consultation-admin-reception-v670') + @($version.changes)
        Write-Entry $archive ($root+'version-web.json') ($version | ConvertTo-Json -Depth 5)
    }
}
foreach ($target in $targets) {
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Output $target
}
