//! Async adapter for the protected Linux quarantine primitive.
use hugr_omni::binding::quarantine_protected_linux;
use napi::bindgen_prelude::{AsyncTask, Either, Null};
use napi::{Env, Task};
use napi_derive::napi;

pub struct Available {
    root: String,
}
impl Task for Available {
    type Output = bool;
    type JsValue = bool;
    fn compute(&mut self) -> napi::Result<bool> {
        Ok(quarantine_protected_linux::available(&self.root).unwrap_or(false))
    }
    fn resolve(&mut self, _: Env, value: bool) -> napi::Result<bool> {
        Ok(value)
    }
}
#[napi]
pub fn quarantine_protected_available(root: String) -> AsyncTask<Available> {
    AsyncTask::new(Available { root })
}

pub struct Inspect {
    root: String,
    path: String,
}
impl Task for Inspect {
    type Output = Option<String>;
    type JsValue = Either<String, Null>;
    fn compute(&mut self) -> napi::Result<Option<String>> {
        quarantine_protected_linux::inspect(&self.root, &self.path).map_err(|e| napi::Error::from_reason(e.to_string()))
    }
    fn resolve(&mut self, _: Env, value: Option<String>) -> napi::Result<Either<String, Null>> {
        Ok(match value {
            Some(value) => Either::A(value),
            None => Either::B(Null),
        })
    }
}
#[napi]
pub fn quarantine_protected_inspect(root: String, path: String) -> AsyncTask<Inspect> {
    AsyncTask::new(Inspect { root, path })
}

pub struct Occupied {
    root: String,
    path: String,
}
impl Task for Occupied {
    type Output = bool;
    type JsValue = bool;
    fn compute(&mut self) -> napi::Result<bool> {
        quarantine_protected_linux::occupied(&self.root, &self.path)
            .map_err(|e| napi::Error::from_reason(e.to_string()))
    }
    fn resolve(&mut self, _: Env, value: bool) -> napi::Result<bool> {
        Ok(value)
    }
}
#[napi]
pub fn quarantine_protected_occupied(root: String, path: String) -> AsyncTask<Occupied> {
    AsyncTask::new(Occupied { root, path })
}

pub struct Rename {
    root: String,
    source: String,
    destination: String,
    expected: String,
    restore: bool,
}
impl Task for Rename {
    type Output = String;
    type JsValue = String;
    fn compute(&mut self) -> napi::Result<String> {
        Ok(if self.restore {
            quarantine_protected_linux::restore(&self.root, &self.source, &self.destination, &self.expected)
        } else {
            quarantine_protected_linux::rename(&self.root, &self.source, &self.destination, &self.expected)
        }
        .to_owned())
    }
    fn resolve(&mut self, _: Env, value: String) -> napi::Result<String> {
        Ok(value)
    }
}
#[napi]
pub fn quarantine_protected_rename(
    root: String,
    source: String,
    destination: String,
    expected: String,
) -> AsyncTask<Rename> {
    AsyncTask::new(Rename {
        root,
        source,
        destination,
        expected,
        restore: false,
    })
}

#[napi]
pub fn quarantine_protected_restore(
    root: String,
    quarantine: String,
    original: String,
    expected: String,
) -> AsyncTask<Rename> {
    AsyncTask::new(Rename {
        root,
        source: quarantine,
        destination: original,
        expected,
        restore: true,
    })
}

#[napi(object)]
pub struct ProtectedBatchItem {
    pub path: String,
    pub identity: String,
}

pub struct DisposeBatch {
    root: String,
    items: Vec<ProtectedBatchItem>,
}
impl Task for DisposeBatch {
    type Output = String;
    type JsValue = String;
    fn compute(&mut self) -> napi::Result<String> {
        let items: Vec<_> = self
            .items
            .iter()
            .map(|item| (item.path.as_str(), item.identity.as_str()))
            .collect();
        Ok(quarantine_protected_linux::dispose_protected_batch(&self.root, &items).to_owned())
    }
    fn resolve(&mut self, _: Env, value: String) -> napi::Result<String> {
        Ok(value)
    }
}

#[napi]
pub fn quarantine_protected_dispose_batch(root: String, items: Vec<ProtectedBatchItem>) -> AsyncTask<DisposeBatch> {
    AsyncTask::new(DisposeBatch { root, items })
}
