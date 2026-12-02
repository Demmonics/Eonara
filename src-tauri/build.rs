fn main() {
    // Emit build provenance without copying account data or a source tree into the release.
    // Resolve the worktree-specific Git paths so a ref change refreshes these fields.
    for item in [
        "HEAD",
        "index",
        "refs/heads/rebrand/eonara",
        "refs/heads/main",
    ] {
        if let Ok(output) = std::process::Command::new("git")
            .args(["rev-parse", "--git-path", item])
            .output()
        {
            if output.status.success() {
                println!(
                    "cargo:rerun-if-changed={}",
                    String::from_utf8_lossy(&output.stdout).trim()
                );
            }
        }
    }
    // Follow the actual integration branch too. HEAD is usually a symbolic ref,
    // so its file does not change when a new commit advances that branch.
    if let Ok(output) = std::process::Command::new("git")
        .args(["symbolic-ref", "-q", "HEAD"])
        .output()
    {
        if output.status.success() {
            let reference = String::from_utf8_lossy(&output.stdout);
            if let Ok(path) = std::process::Command::new("git")
                .args(["rev-parse", "--git-path", reference.trim()])
                .output()
            {
                if path.status.success() {
                    println!(
                        "cargo:rerun-if-changed={}",
                        String::from_utf8_lossy(&path.stdout).trim()
                    );
                }
            }
        }
    }
    for (name, args) in [
        ("EONARA_SOURCE_COMMIT", vec!["rev-parse", "HEAD"]),
        (
            "EONARA_SOURCE_DIRTY",
            vec!["status", "--porcelain", "--untracked-files=no"],
        ),
    ] {
        let value = std::process::Command::new("git")
            .args(args)
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string());
        let value = if name.ends_with("_DIRTY") {
            value.map(|s| {
                if s.is_empty() {
                    "false".into()
                } else {
                    "true".into()
                }
            })
        } else {
            value
        };
        println!(
            "cargo:rustc-env={name}={}",
            value.unwrap_or_else(|| "unknown".into())
        );
    }
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "media_snapshot",
            "media_artwork",
            "media_select",
            "media_refresh",
            "overlay_show",
            "overlay_hide",
            "overlay_click_through",
            "overlay_configure",
            "overlay_state",
            "get_settings",
            "save_settings",
            "native_diagnostics",
            "native_window_visible",
            "main_fullscreen",
            "get_caption_status",
            "set_live_captions_enabled",
        ]),
    ))
    .expect("could not generate Tauri application metadata");
}
