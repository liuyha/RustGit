# Dot-source this file when using the existing Rust GNU toolchain on D:.
# The changes only affect the current PowerShell process and its children.
$rustGitCargo = 'D:\Applications\Rust\cargo'
$rustGitRustup = 'D:\Applications\Rust\rustup'
$rustGitGcc = 'D:\Applications\WinLibs\mingw64\bin'
foreach ($file in @(
    "$rustGitCargo\bin\cargo.exe",
    "$rustGitCargo\bin\rustc.exe",
    "$rustGitRustup\toolchains\stable-x86_64-pc-windows-gnu\bin\rustc.exe",
    "$rustGitGcc\gcc.exe",
    "$rustGitGcc\windres.exe"
)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Missing local toolchain file $file. If Rust is already on PATH, skip this optional script."
    }
}
$env:CARGO_HOME = $rustGitCargo
$env:RUSTUP_HOME = $rustGitRustup
$env:Path = (@("$rustGitCargo\bin", $rustGitGcc) + ($env:Path -split ';') | Select-Object -Unique) -join ';'

