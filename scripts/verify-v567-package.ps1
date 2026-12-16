param(
    [string]$Package = 'outputs/V567_GRUPOS_PARA_TODOS_PEDIDOS_ALMACEN_SIN_CAMBIAR_DISENO_20261123170702.zip'
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$base = Join-Path $root 'outputs/V566_PDF_SQL_SIN_CAMBIAR_DISENO_V561_20261123154040.zip'
$candidate = Join-Path $root $Package
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-EntryHash($entry) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = $entry.Open()
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
    finally { $stream.Dispose(); $sha.Dispose() }
}

$oldArchive = [IO.Compression.ZipFile]::OpenRead($base)
$newArchive = [IO.Compression.ZipFile]::OpenRead($candidate)
try {
    $old = @{}; foreach ($entry in $oldArchive.Entries) { $old[$entry.FullName] = Get-EntryHash $entry }
    $current = @{}; foreach ($entry in $newArchive.Entries) { $current[$entry.FullName] = Get-EntryHash $entry }
    $changed = @($current.Keys | Where-Object { $old.ContainsKey($_) -and $old[$_] -ne $current[$_] } | Sort-Object)
    $added = @($current.Keys | Where-Object { !$old.ContainsKey($_) } | Sort-Object)
    $removed = @($old.Keys | Where-Object { !$current.ContainsKey($_) } | Sort-Object)
    $unexpected = @($changed | Where-Object {
        $_ -notmatch '(^|/)assets/AdminPanel-CE7_n3j7\.js$' -and
        $_ -notmatch '^(?:wwwroot/)?RegistroAgencias\.SqlServer\.V(?:536|554)(?:\.dll|\.exe|\.deps\.json|\.runtimeconfig\.json)$'
    })
    if ($unexpected.Count) { throw "Cambios inesperados: $($unexpected -join ', ')" }
    if ($added.Count -ne 2 -or $removed.Count -ne 2) { throw 'Las instrucciones no se reemplazaron de forma exacta.' }

    $entry = $newArchive.GetEntry('wwwroot/assets/AdminPanel-CE7_n3j7.js')
    $temporary = Join-Path ([IO.Path]::GetTempPath()) ('v567-admin-' + [guid]::NewGuid().ToString('N') + '.mjs')
    $reader = [IO.StreamReader]::new($entry.Open())
    try { [IO.File]::WriteAllText($temporary, $reader.ReadToEnd(), [Text.UTF8Encoding]::new($false)) }
    finally { $reader.Dispose() }
    try {
        & node --check $temporary
        if ($LASTEXITCODE -ne 0) { throw 'El modulo administrativo no supera la validacion de sintaxis.' }
    } finally {
        Remove-Item -LiteralPath $temporary -Force
    }

    [pscustomobject]@{
        Changed = $changed
        Added = $added
        Removed = $removed
        Unchanged = $current.Count - $changed.Count - $added.Count
        SHA256 = (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash
    } | ConvertTo-Json -Depth 5
} finally {
    $oldArchive.Dispose()
    $newArchive.Dispose()
}
