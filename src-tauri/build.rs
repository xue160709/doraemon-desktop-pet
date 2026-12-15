fn main() {
    println!("cargo:rerun-if-changed=native.h");
    match std::env::var("CARGO_CFG_TARGET_OS").unwrap().as_str() {
        "macos" => {
            println!("cargo:rerun-if-changed=macos.m");
            println!("cargo:rerun-if-changed=activity.m");
            let mut build = cc::Build::new();
            if std::env::var_os("CARGO_FEATURE_NATIVE_CHECK").is_some() {
                build.define("PET_NATIVE_CHECK", None);
            }
            build
                .file("macos.m")
                .file("activity.m")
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
            cc::Build::new().file("windows.c").compile("pet_native");
            for lib in ["advapi32", "shell32", "user32", "winmm", "comctl32"] {
                println!("cargo:rustc-link-lib={lib}");
            }
        }
        _ => (),
    }
    tauri_build::build()
}
