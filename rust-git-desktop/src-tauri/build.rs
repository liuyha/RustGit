fn main() {
    tauri_build::build();

    // Recent MinGW drivers append a second manifest to every executable.
    // Keep Tauri's Common Controls v6 manifest. Override just the driver's
    // endfile rule for this package, never the installed GCC configuration.
    if std::env::var("TARGET").is_ok_and(|t| t.ends_with("windows-gnu")) {
        let linker = std::env::var_os("RUSTC_LINKER").unwrap_or_else(|| "gcc".into());
        let Ok(output) = std::process::Command::new(linker)
            .arg("-dumpspecs")
            .output()
        else {
            return;
        };
        let specs = String::from_utf8_lossy(&output.stdout);
        let Some(rule) = specs.lines().skip_while(|line| *line != "*endfile:").nth(1) else {
            return;
        };
        let default_manifest = "%:if-exists(default-manifest.o%s)";
        if rule.contains(default_manifest) {
            let path =
                std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("tauri.specs");
            std::fs::write(
                &path,
                format!("*endfile:\n{}\n\n", rule.replace(default_manifest, "")),
            )
            .unwrap();
            println!("cargo:rustc-link-arg=-specs={}", path.display());
        }
    }
}
