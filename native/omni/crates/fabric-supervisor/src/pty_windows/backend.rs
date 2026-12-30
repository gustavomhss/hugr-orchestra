//! Side-by-side Microsoft ConPTY for test packages built with `vendor-conpty`.

use std::ffi::CStr;
use std::fs::{File, OpenOptions};
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::path::Path;
use std::ptr::null_mut;
use std::sync::OnceLock;

use windows_sys::Win32::Foundation::{FreeLibrary, HANDLE, HMODULE};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ,
};
use windows_sys::Win32::System::Console::{COORD, HPCON};
use windows_sys::Win32::System::LibraryLoader::{
    GetProcAddress, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
};
use windows_sys::core::HRESULT;

type Procedure = unsafe extern "system" fn() -> isize;
type Create = unsafe extern "system" fn(COORD, HANDLE, HANDLE, u32, *mut HPCON) -> HRESULT;
type Close = unsafe extern "system" fn(HPCON);

/// The resize export for a console made by this backend.
pub(super) type Resize = unsafe extern "system" fn(HPCON, COORD) -> HRESULT;

/// The exports from the loaded DLL. All three remain valid for the supervisor's lifetime.
pub(super) struct Api {
    /// Create a vendor pseudoconsole.
    pub(super) create: Create,
    /// Resize a vendor pseudoconsole.
    pub(super) resize: Resize,
    /// Close a vendor pseudoconsole.
    pub(super) close: Close,
    // Deny replacement or removal while the vendor DLL resolves and launches its adjacent console host.
    _dll_file: File,
    _console_host: File,
}

/// Resolve the backend once before allocating any per-console resources.
pub(super) fn load() -> io::Result<&'static Api> {
    static API: OnceLock<io::Result<Api>> = OnceLock::new();
    API.get_or_init(Api::load)
        .as_ref()
        .map_err(|e| io::Error::new(e.kind(), e.to_string()))
}

impl Api {
    fn load() -> io::Result<Self> {
        let executable = std::env::current_exe()?;
        if !executable.is_absolute() {
            return Err(io::Error::other(
                "cannot locate the supervisor's absolute executable path",
            ));
        }
        let dll_path = executable.with_file_name("conpty.dll");
        let host_path = executable.with_file_name("OpenConsole.exe");
        let console_host = open_sibling(&host_path)?;
        let dll_file = open_sibling(&dll_path)?;
        let module = Module::load(&dll_path)?;
        let create = module.export(c"ConptyCreatePseudoConsole")?;
        let resize = module.export(c"ConptyResizePseudoConsole")?;
        let close = module.export(c"ConptyClosePseudoConsole")?;
        // SAFETY: the three named exports have these exact WINAPI signatures in Microsoft's conpty.h.
        let (create, resize, close) = unsafe {
            (
                std::mem::transmute::<Procedure, Create>(create),
                std::mem::transmute::<Procedure, Resize>(resize),
                std::mem::transmute::<Procedure, Close>(close),
            )
        };
        // The exported functions can run on closer threads until process exit. Retain the loader reference.
        std::mem::forget(module);
        Ok(Self {
            create,
            resize,
            close,
            _dll_file: dll_file,
            _console_host: console_host,
        })
    }
}

fn open_sibling(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
        .map_err(|e| io::Error::new(e.kind(), format!("vendor ConPTY requires {}: {e}", path.display())))?;
    let metadata = file.metadata()?;
    if !metadata.is_file() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(io::Error::other(format!(
            "vendor ConPTY requires a regular file at {}",
            path.display()
        )));
    }
    Ok(file)
}

/// Owns the loader reference until all required exports have resolved.
struct Module(HMODULE);

impl Module {
    fn load(path: &Path) -> io::Result<Self> {
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        // SAFETY: this is an absolute path from current_exe, NUL-terminated and live throughout the call.
        let module = unsafe {
            LoadLibraryExW(
                wide.as_ptr(),
                null_mut(),
                LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
            )
        };
        if module.is_null() {
            let e = io::Error::last_os_error();
            return Err(io::Error::new(
                e.kind(),
                format!("could not load {}: {e}", path.display()),
            ));
        }
        Ok(Self(module))
    }

    fn export(&self, name: &CStr) -> io::Result<Procedure> {
        // SAFETY: self holds a loader reference and name is NUL-terminated.
        unsafe { GetProcAddress(self.0, name.as_ptr().cast()) }.ok_or_else(|| {
            let e = io::Error::last_os_error();
            io::Error::new(e.kind(), format!("conpty.dll lacks {}: {e}", name.to_string_lossy()))
        })
    }
}

impl Drop for Module {
    fn drop(&mut self) {
        // SAFETY: this is our loader reference, and no resolved function escaped the failed initialization.
        unsafe { FreeLibrary(self.0) };
    }
}
