//! Borrow the producer's typed result strictly inside this owned receipt.
use crate::{
    driver::Receipt,
    output::{Error, INVALID},
    raw as c,
};
use std::ptr;

impl Receipt {
    pub(crate) fn view(&self, kind: u32) -> Result<c::ResultView, Error> {
        let result = self.item.result;
        if result == 0 {
            return Err(if self.item.code == 0 {
                INVALID
            } else {
                Error::Operation {
                    code: self.item.code,
                    message: "No diagnostic supplied.".into(),
                    partial: None,
                }
            });
        }
        let read = self.api.result_view.ok_or(INVALID)?;
        let mut view = c::ResultView {
            struct_size: size_of::<c::ResultView>() as u32,
            kind: 0,
            resource_kind: 0,
            value: ptr::null(),
            error: ptr::null(),
        };
        // SAFETY: this completed result is owned until drop and the destination is writable.
        let status = unsafe { read(result, &mut view) };
        if status != c::STATUS_OK {
            return Err(Error::Status(status));
        }
        if view.struct_size < size_of::<c::ResultView>() as u32 || view.kind != self.item.kind {
            return Err(INVALID);
        }
        if view.kind != kind || view.kind == c::KIND_NONE {
            self.check(view)?;
            return Err(INVALID);
        }
        Ok(view)
    }

    pub(crate) fn check(&self, view: c::ResultView) -> Result<(), Error> {
        if !view.error.is_null() {
            let error = self.read(view.error)?;
            if error.code == 0 || error.code != self.item.code {
                return Err(INVALID);
            }
            return Err(Error::Operation {
                code: error.code,
                message: self.text(error.message)?,
                partial: None,
            });
        }
        if self.item.code != c::ERROR_OK {
            return Err(INVALID);
        }
        Ok(())
    }

    pub(crate) fn checked(&self, kind: u32) -> Result<c::ResultView, Error> {
        let view = self.view(kind)?;
        self.check(view)?;
        Ok(view)
    }

    pub(crate) fn claim(&self, kind: u32) -> Result<u64, Error> {
        let claim = self.api.result_claim.ok_or(INVALID)?;
        let mut out = 0;
        // SAFETY: a live result supports at most one transfer to this writable output.
        let status = unsafe { claim(self.item.result, kind, &mut out) };
        if status != c::STATUS_OK {
            return Err(Error::Status(status));
        }
        if out == 0 {
            return Err(INVALID);
        }
        Ok(out)
    }

    pub(crate) fn read<T: Copy>(&self, p: *const T) -> Result<T, Error> {
        if p.is_null() || !p.is_aligned() || !p.cast::<u32>().is_aligned() {
            return Err(INVALID);
        }
        // SAFETY: only called for an extensible record after checking the enclosing tag.
        let size = unsafe { p.cast::<u32>().read() };
        if size < size_of::<T>() as u32 {
            return Err(INVALID);
        }
        self.fixed(p)
    }

    pub(crate) fn fixed<T: Copy>(&self, p: *const T) -> Result<T, Error> {
        if p.is_null() || !p.is_aligned() {
            return Err(INVALID);
        }
        // SAFETY: fixed records are borrowed from the checked result until its release.
        Ok(unsafe { p.read() })
    }

    pub(crate) fn slice<T>(&self, p: *const T, len: usize) -> Result<&[T], Error> {
        if len == 0 {
            return Ok(&[]);
        }
        let size = len.checked_mul(size_of::<T>()).ok_or(INVALID)?;
        if p.is_null() || !p.is_aligned() || size > isize::MAX as usize || p.addr().checked_add(size).is_none() {
            return Err(INVALID);
        }
        // SAFETY: this typed array is owned by the producer and bounded by the receipt lifetime.
        Ok(unsafe { std::slice::from_raw_parts(p, len) })
    }

    pub(crate) fn copy(&self, b: c::Bytes) -> Result<Vec<u8>, Error> {
        Ok(self.slice(b.data, b.len)?.to_vec())
    }
    pub(crate) fn text(&self, b: c::Bytes) -> Result<String, Error> {
        String::from_utf8(self.copy(b)?).map_err(|_| INVALID)
    }
    pub(crate) fn optional_text(&self, p: *const c::Bytes) -> Result<Option<String>, Error> {
        (!p.is_null()).then(|| self.text(self.fixed(p)?)).transpose()
    }
}
