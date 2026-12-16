//! The static consumer links the supplied archive without invoking an ABI generator.
use std::{env, error::Error, path::PathBuf};

fn main() -> Result<(), Box<dyn Error>> {
    println!("cargo:rerun-if-env-changed=HUGR_FABRIC_NATIVE_DIR");
    if env::var_os("CARGO_FEATURE_WORKSPACE").is_some() {
        return Ok(());
    }
    let directory = PathBuf::from(env::var("HUGR_FABRIC_NATIVE_DIR")?);
    if !directory.is_absolute() {
        return Err("HUGR_FABRIC_NATIVE_DIR must be absolute".into());
    }
    let library = if env::var("CARGO_CFG_TARGET_ENV")? == "msvc" {
        "fabric_runtime_abi.lib"
    } else {
        "libfabric_runtime_abi.a"
    };
    for name in [library, "catalog.rs", "constants.rs"] {
        let file = directory.join(name);
        if !file.is_file() {
            return Err(format!("Fabric component missing: {}", file.display()).into());
        }
        println!("cargo:rerun-if-changed={}", file.display());
    }
    println!("cargo:rustc-link-search=native={}", directory.display());
    println!("cargo:rustc-link-lib=static=fabric_runtime_abi");
    Ok(())
}
