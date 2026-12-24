# Package an existing release. This script writes only under src-tauri\target\release.
$ErrorActionPreference = 'Stop'
# Use .NET streams directly so the package also works in a Windows PowerShell
# host whose PSModulePath does not include the optional utility modules.
function Get-RustGitStreamDigest([System.IO.Stream] $DataStream) {
    $algorithm = [System.Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($algorithm.ComputeHash($DataStream)).Replace('-', '') }
    finally { $algorithm.Dispose() }
}
function Get-RustGitFileDigest([string] $FilePath) {
    $data = [IO.File]::OpenRead($FilePath)
    try { return Get-RustGitStreamDigest $data }
    finally { $data.Dispose() }
}

$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$folder = Get-Item -LiteralPath (Join-Path $root 'src-tauri\target\release')
if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Release folder is a link.' }
$binary = Get-Item -LiteralPath (Join-Path $folder.FullName 'rust-git-desktop.exe')
$loader = Get-Item -LiteralPath (Join-Path $folder.FullName 'WebView2Loader.dll')
if ($binary.VersionInfo.ProductName -ne 'RustGit' -or $binary.VersionInfo.ProductVersion -ne $version) {
    throw 'Build the matching RustGit release before packaging.'
}
$files = [ordered]@{'RustGit.exe' = $binary; 'WebView2Loader.dll' = $loader}
foreach ($file in $files.Values) {
    if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected component link.' }
    $bytes = [IO.File]::ReadAllBytes($file.FullName)
    $offset = [BitConverter]::ToInt32($bytes, 60)
    if ([BitConverter]::ToUInt32($bytes, $offset) -ne 0x4550 -or
        [BitConverter]::ToUInt16($bytes, $offset + 4) -ne 0x8664) {
        throw 'Expected a Windows x64 PE component.'
    }
    if ($file.Name -eq $binary.Name) {
        $text = [Text.Encoding]::ASCII.GetString($bytes)
        if ($text.Contains('RUSTGIT_TEST_HOME') -or $text.Contains('RUSTGIT_TEST_PORT') -or
            $text.Contains('--remote-debugging-address=127.0.0.1')) {
            throw 'Unexpected test feature in release.'
        }
    }
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$path = Join-Path $folder.FullName 'RustGit-windows-x64.zip'
$temporary = Join-Path $folder.FullName ('package-' + [guid]::NewGuid().ToString('N') + '.zip')
foreach ($target in @($path, ($path + '.sha256'))) {
    if (Test-Path -LiteralPath $target) {
        $existing = Get-Item -LiteralPath $target
        if ($existing.PSIsContainer -or ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Unsafe package target.'
        }
    }
}
$archive = [IO.Compression.ZipFile]::Open($temporary, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($name in $files.Keys) {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $files[$name].FullName, $name)
    }
} finally { $archive.Dispose() }
$archive = [IO.Compression.ZipFile]::OpenRead($temporary)
try {
    if ($archive.Entries.Count -ne $files.Count) { throw 'Unexpected package entries.' }
    foreach ($name in $files.Keys) {
        $stream = $archive.GetEntry($name).Open()
        try {
            $expected = Get-RustGitFileDigest $files[$name].FullName
            if ((Get-RustGitStreamDigest $stream) -ne $expected) {
                throw "Package checksum mismatch for $name"
            }
        } finally { $stream.Dispose() }
    }
} finally { $archive.Dispose() }
# On Windows a scanner may briefly hold the new archive without delete sharing.
# Preserve the prior package until an atomic replacement succeeds.
for ($attempt = 0; ; $attempt++) {
    try {
        if (Test-Path -LiteralPath $path) {
            [IO.File]::Replace($temporary, $path, [System.Management.Automation.Language.NullString]::Value)
        } else {
            [IO.File]::Move($temporary, $path)
        }
        break
    } catch [System.IO.IOException] {
        if ($attempt -ge 6 -or (($_.Exception.HResult -band 0xffff) -notin @(32, 33))) { throw }
        Start-Sleep -Milliseconds (120 * ($attempt + 1))
    }
}
$hash = Get-RustGitFileDigest $path
Set-Content -LiteralPath ($path + '.sha256') -Value ($hash + '  RustGit-windows-x64.zip') -Encoding Ascii
Write-Output "RustGit $version | $path"
Write-Output "SHA256 $hash"
