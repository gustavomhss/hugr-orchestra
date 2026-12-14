//! Disposable CI diagnostic. No candidate or control uses this module.
use std::io::{Error, Result};
use std::os::windows::io::AsRawHandle;
use std::process::Child;
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::Threading::{
    GetCurrentProcessorNumber, GetCurrentProcess, GetCurrentThread, GetProcessAffinityMask,
    SetThreadAffinityMask,
};

#[repr(C)]
#[derive(Default)]
struct PerformanceData {
    size: u16,
    version: u8,
    counters: u8,
    switches: u32,
    reasons: u64,
    cycles: u64,
    retries: u32,
    reserved: u32,
    hardware: [[u64; 2]; 16],
}

#[link(name="kernel32")]
unsafe extern "system" {
    fn EnableThreadProfiling(thread: HANDLE, flags: u32, hardware: u64, out: *mut HANDLE) -> u32;
    fn DisableThreadProfiling(profile: HANDLE) -> u32;
    fn ReadThreadProfilingData(profile: HANDLE, flags: u32, out: *mut PerformanceData) -> u32;
}

fn check(status: u32) -> Result<()> {
    if status == 0 { Ok(()) } else { Err(Error::from_raw_os_error(status as i32)) }
}

/// Require all four CPUs in the process and system mask. No process mask changes.
pub fn verify(child: Option<&Child>) -> Result<()> {
    let mut process = 0;
    let mut system = 0;
    // SAFETY: borrowed child or pseudo-handle is valid throughout the synchronous query.
    let ok = unsafe {
        let h = match child { Some(c) => c.as_raw_handle(), None => GetCurrentProcess() };
        GetProcessAffinityMask(h, &mut process, &mut system)
    };
    if ok == 0 { return Err(Error::last_os_error()); }
    if (process,system) != (15,15) { return Err(Error::other("expected all four CPUs")); }
    Ok(())
}

/// Only the thread driving block_on is profiled. The raw handle is neither Send nor Sync.
pub struct Profile(HANDLE, usize);

impl Profile {
    /// Zero keeps normal scheduling. Otherwise only the launcher is pinned.
    pub fn begin(mask: usize) -> Result<Self> {
        verify(None)?;
        let mut h = std::ptr::null_mut();
        // SAFETY: current thread and a valid slot for the returned profile handle.
        check(unsafe { EnableThreadProfiling(GetCurrentThread(), 1, 0, &mut h) })?;
        let mut profile = Self(h, 0);
        if mask != 0 {
            // SAFETY: selected CPU belongs to this process, only this thread is affected.
            profile.1 = unsafe { SetThreadAffinityMask(GetCurrentThread(), mask) };
            if profile.1 == 0 { return Err(Error::last_os_error()); }
            if profile.1 != 15 { return Err(Error::other("unexpected original affinity")); }
        }
        Ok(profile)
    }

    /// Snapshot CPU index, switch count, cycles and bitmap since the last read.
    pub fn read(&self) -> Result<[u64;4]> {
        let mut data = PerformanceData {
            size: size_of::<PerformanceData>() as u16, version: 1, ..Default::default()
        };
        // SAFETY: valid thread-local profile and aligned buffer matching WinNT PERFORMANCE_DATA.
        check(unsafe { ReadThreadProfilingData(self.0, 1, &mut data) })?;
        // SAFETY: no arguments, snapshots only this CPU.
        let cpu = unsafe { GetCurrentProcessorNumber() };
        Ok([cpu.into(), data.switches.into(), data.cycles, data.reasons])
    }
}

impl Drop for Profile {
    fn drop(&mut self) {
        // SAFETY: the guard stays on the original thread and owns a single active profile.
        unsafe {
            if self.1 != 0 { SetThreadAffinityMask(GetCurrentThread(), self.1); }
            DisableThreadProfiling(self.0);
        }
    }
}

/// Raw ETW clock of the local VM, sampled outside the elapsed interval.
pub fn clock() -> i64 {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn QueryPerformanceCounter(value: *mut i64) -> i32;
    }
    let mut value = 0;
    // SAFETY: writable counter on Windows x64, checked for monotonicity by the receiver.
    unsafe { QueryPerformanceCounter(&mut value); }
    value
}

/// Native ID of the calling thread for correlation with its switch events.
pub fn launcher() -> u32 {
    // SAFETY: no arguments or owned handles.
    unsafe { windows_sys::Win32::System::Threading::GetCurrentThreadId() }
}
