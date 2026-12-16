//! Produce internal declarations in the Cargo build directory only.

use std::env;
use std::error::Error;
use std::path::PathBuf;
use std::process::Command;

fn main() -> Result<(), Box<dyn Error>> {
    println!("cargo:rerun-if-changed=catalog");
    let out = PathBuf::from(env::var("OUT_DIR")?).join("catalog");
    if out.exists() {
        std::fs::remove_dir_all(&out)?;
    }
    let status = Command::new("node")
        .args(["catalog/generate.mjs", "--write"])
        .arg(&out)
        .status()?;
    if !status.success() {
        return Err(format!("ABI catalog generation failed ({status})").into());
    }
    Ok(())
}
