//! Internal C ABI implementation. The complete v1 provider must pass CAP1 before publication.

mod access;
mod child;
pub use access::Host;
mod entries;
mod input;
mod intent;
mod pipeline;
mod queue;
mod reply;
mod requests;
mod services;
mod sessions;
mod state;
mod terminal;
mod tree;

use std::sync::LazyLock;

/// Generated wire declarations for development and consumer conformance.
#[doc(hidden)]
pub mod raw {
    include!(concat!(env!("OUT_DIR"), "/catalog/catalog.rs"));
    include!(concat!(env!("OUT_DIR"), "/catalog/constants.rs"));
}

type Call<T> = Result<T, raw::Status>;

fn guard(f: impl FnOnce() -> Call<()>) -> raw::Status {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)) {
        Ok(Ok(())) => raw::STATUS_OK,
        Ok(Err(status)) => status,
        Err(_) => raw::STATUS_BRIDGE_FAILURE,
    }
}

/// Internal qualification only. No consumer may treat this as a negotiated table.
#[doc(hidden)]
pub fn review_table() -> &'static raw::ApiV1 {
    static TABLE: LazyLock<raw::ApiV1> = LazyLock::new(entries::table);
    &TABLE
}

/// Resolve the versioned Fabric API. Never advertise a partial provider.
///
/// # Safety
/// The descriptor must be writable and have its leading size initialized.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn hugr_fabric_get_api_v1(major: u32, info: *mut raw::ApiInfoV1) -> u32 {
    guard(|| {
        input::region(info.cast::<u32>(), 1)?;
        let size = size_of::<raw::ApiInfoV1>() as u32;
        // SAFETY: the caller provides the first field even on version mismatch.
        if unsafe { info.cast::<u32>().read() } != size {
            return Err(raw::STATUS_INVALID_ARGUMENT);
        }
        input::region(info, 1)?;
        let table = review_table();
        // The trusted in-process host supports only a subset of managed
        // policies. A structurally full table is insufficient for CAP1.
        let available = major == 1 && table.complete() && managed_policies_supported();
        let mut descriptor = raw::ApiInfoV1 {
            struct_size: size,
            abi_major: 1,
            abi_minor: 0,
            table_size: 0,
            capabilities: 0,
            table: std::ptr::null(),
        };
        if available {
            descriptor.table_size = size_of::<raw::ApiV1>() as u32;
            descriptor.table = std::ptr::from_ref(table).cast();
        }
        // SAFETY: full fixed size checked and writable storage supplied by caller.
        unsafe {
            info.write(descriptor);
        }
        if available {
            Ok(())
        } else {
            Err(raw::STATUS_INCOMPATIBLE_ABI)
        }
    })
}

fn managed_policies_supported() -> bool {
    false
}
