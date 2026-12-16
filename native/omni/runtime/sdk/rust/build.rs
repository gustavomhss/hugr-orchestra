//! The producer stages the native component. Consumers never invoke the generator.
use std::{env, error::Error, fs, path::PathBuf};

fn main() -> Result<(), Box<dyn Error>> {
    println!("cargo:rustc-check-cfg=cfg(feature, values(\"workspace\"))");
    let native = PathBuf::from(env::var("CARGO_MANIFEST_DIR")?).join("native");
    let packaged = native.is_dir();
    if !packaged && env::var_os("CARGO_FEATURE_WORKSPACE").is_some() {
        return Ok(());
    }
    let (directory, kind, library) = if packaged {
        let target = env::var("TARGET")?;
        if fs::read_to_string(native.join("target.txt"))? != target {
            return Err(format!("Fabric native component does not match {target}").into());
        }
        let (kind, library, supervisor) = match env::var("CARGO_CFG_TARGET_OS")?.as_str() {
            "linux" if env::var("CARGO_CFG_TARGET_ENV")? == "musl" => {
                ("static", "libfabric_runtime_abi.a", "hugr-fabric-supervisor")
            }
            "linux" => ("dylib", "libfabric_runtime_abi.so", "hugr-fabric-supervisor"),
            "macos" => ("dylib", "libfabric_runtime_abi.dylib", "hugr-fabric-supervisor"),
            "windows" => ("dylib", "fabric_runtime_abi.lib", "hugr-fabric-supervisor.exe"),
            _ => return Err("Unsupported Fabric target".into()),
        };
        let out = PathBuf::from(env::var("OUT_DIR")?);
        let output = out.join(supervisor);
        fs::copy(native.join(supervisor), &output)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&output, fs::Permissions::from_mode(0o700))?;
        }
        // Only conventional <profile>/build/<package>/out belongs to a
        // known Cargo profile. For custom layouts use normal Core resolution.
        let profile = out
            .ancestors()
            .nth(2)
            .filter(|p| p.file_name().is_some_and(|name| name == "build"))
            .and_then(|p| p.parent())
            .and_then(|p| p.canonicalize().ok())
            .unwrap_or_default();
        println!("cargo:rerun-if-changed=native");
        println!("cargo:rustc-env=FABRIC_BUILD_PROFILE={}", profile.display());
        println!("cargo:rustc-env=FABRIC_PACKAGE_SUPERVISOR={}", output.display());
        (native, kind, library)
    } else {
        // Internal static archive qualification from the workspace.
        println!("cargo:rerun-if-env-changed=HUGR_FABRIC_NATIVE_DIR");
        let directory = PathBuf::from(env::var("HUGR_FABRIC_NATIVE_DIR")?);
        let library = if env::var("CARGO_CFG_TARGET_ENV")? == "msvc" {
            "fabric_runtime_abi.lib"
        } else {
            "libfabric_runtime_abi.a"
        };
        println!("cargo:rustc-env=FABRIC_PACKAGE_SUPERVISOR=");
        println!("cargo:rustc-env=FABRIC_BUILD_PROFILE=");
        (directory, "static", library)
    };
    if !directory.is_absolute() {
        return Err("Fabric native directory must be absolute".into());
    }
    for name in [library, "catalog.rs", "constants.rs"] {
        let file = directory.join(name);
        if !file.is_file() {
            return Err(format!("Fabric component missing: {}", file.display()).into());
        }
        println!("cargo:rerun-if-changed={}", file.display());
    }
    println!("cargo:rustc-env=HUGR_FABRIC_NATIVE_DIR={}", directory.display());
    println!("cargo:rustc-link-search=native={}", directory.display());
    println!("cargo:rustc-link-lib={kind}=fabric_runtime_abi");
    Ok(())
}
