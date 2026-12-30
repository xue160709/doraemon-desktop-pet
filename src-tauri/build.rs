fn main() {
    println!("cargo:rerun-if-changed=native.h");
    println!("cargo:rerun-if-changed=music_meter.h");
    match std::env::var("CARGO_CFG_TARGET_OS").unwrap().as_str() {
        "macos" => {
            println!("cargo:rerun-if-changed=macos.m");
            println!("cargo:rerun-if-changed=hand.m");
            println!("cargo:rerun-if-changed=arrow_registry.h");
            println!("cargo:rerun-if-changed=hand_state.h");
            println!("cargo:rerun-if-changed=hand_tools.h");
            println!("cargo:rerun-if-changed=hand_context.h");
            println!("cargo:rerun-if-changed=activity.m");
            println!("cargo:rerun-if-changed=music.m");
            let mut build = cc::Build::new();
            if std::env::var_os("CARGO_FEATURE_NATIVE_CHECK").is_some() {
                build.define("PET_NATIVE_CHECK", None);
            }
            build
                .file("macos.m")
                .file("hand.m")
                .file("activity.m")
                .file("music.m")
                .flag("-fobjc-arc")
                .flag("-mmacosx-version-min=13.0")
                .compile("pet_native");
            for lib in [
                "AppKit",
                "IOKit",
                "ServiceManagement",
                "CoreGraphics",
                "ApplicationServices",
                "CoreAudio",
            ] {
                println!("cargo:rustc-link-lib=framework={lib}");
            }
        }
        "windows" => {
            println!("cargo:rerun-if-changed=windows.c");
            println!("cargo:rerun-if-changed=windows_hand.c");
            println!("cargo:rerun-if-changed=music_windows.c");
            cc::Build::new()
                .file("windows.c")
                .file("windows_hand.c")
                .file("music_windows.c")
                .compile("pet_native");
            for lib in [
                "advapi32", "shell32", "user32", "gdi32", "winmm", "comctl32", "mmdevapi", "ole32",
                "uuid",
            ] {
                println!("cargo:rustc-link-lib={lib}");
            }
        }
        _ => (),
    }
    tauri_build::build()
}
