//! Async adapter for the protected Linux quarantine primitive.
use hugr_fabric::binding::quarantine_protected_linux;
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

pub struct BlobIdentity {
    root: String,
    component: String,
}
impl Task for BlobIdentity {
    type Output = String;
    type JsValue = String;
    fn compute(&mut self) -> napi::Result<String> {
        quarantine_protected_linux::blob::worktree_identity(&self.root, &self.component)
            .map_err(|e| napi::Error::from_reason(e.to_string()))
    }
    fn resolve(&mut self, _: Env, value: String) -> napi::Result<String> {
        Ok(value)
    }
}
#[napi]
pub fn protected_blob_identity(root: String, component: String) -> AsyncTask<BlobIdentity> {
    AsyncTask::new(BlobIdentity { root, component })
}

pub struct BlobPublish {
    root: String,
    component: String,
    identity: String,
    hash: String,
    data: Vec<u8>,
}
impl Task for BlobPublish {
    type Output = String;
    type JsValue = String;
    fn compute(&mut self) -> napi::Result<String> {
        use quarantine_protected_linux::blob::{self, Publication};
        blob::publish(&self.root, &self.component, &self.identity, &self.hash, &self.data)
            .map(|result| {
                match result {
                    Publication::Stored => "stored",
                    Publication::Existing => "existing",
                    Publication::Unknown => "unknown",
                }
                .to_owned()
            })
            .map_err(|e| napi::Error::from_reason(e.to_string()))
    }
    fn resolve(&mut self, _: Env, value: String) -> napi::Result<String> {
        Ok(value)
    }
}
#[napi]
pub fn protected_blob_publish(
    root: String,
    component: String,
    identity: String,
    hash: String,
    data: napi::bindgen_prelude::Buffer,
) -> AsyncTask<BlobPublish> {
    AsyncTask::new(BlobPublish {
        root,
        component,
        identity,
        hash,
        data: data.to_vec(),
    })
}

pub struct BlobRead {
    root: String,
    component: String,
    identity: String,
    hash: String,
    bytes: u32,
}
impl Task for BlobRead {
    type Output = Vec<u8>;
    type JsValue = napi::bindgen_prelude::Buffer;
    fn compute(&mut self) -> napi::Result<Vec<u8>> {
        quarantine_protected_linux::blob::read(
            &self.root,
            &self.component,
            &self.identity,
            &self.hash,
            self.bytes as usize,
        )
        .map_err(|e| napi::Error::from_reason(e.to_string()))
    }
    fn resolve(&mut self, _: Env, value: Vec<u8>) -> napi::Result<Self::JsValue> {
        Ok(value.into())
    }
}
#[napi]
pub fn protected_blob_read(
    root: String,
    component: String,
    identity: String,
    hash: String,
    bytes: u32,
) -> AsyncTask<BlobRead> {
    AsyncTask::new(BlobRead {
        root,
        component,
        identity,
        hash,
        bytes,
    })
}

pub struct BlobMove {
    root: String,
    component: String,
    expected: String,
    hash: String,
    identity: String,
    moved: bool,
    bytes: u32,
}
impl Task for BlobMove {
    type Output = Option<String>;
    type JsValue = Either<String, Null>;
    fn compute(&mut self) -> napi::Result<Self::Output> {
        quarantine_protected_linux::blob::move_inspect(
            &self.root,
            &self.component,
            &self.expected,
            &self.hash,
            self.moved,
        )
        .map_err(|e| napi::Error::from_reason(e.to_string()))
    }
    fn resolve(&mut self, _: Env, value: Self::Output) -> napi::Result<Self::JsValue> {
        Ok(match value {
            Some(value) => Either::A(value),
            None => Either::B(Null),
        })
    }
}
#[napi]
pub fn protected_blob_move_inspect(
    root: String,
    component: String,
    expected: String,
    hash: String,
    moved: bool,
) -> AsyncTask<BlobMove> {
    AsyncTask::new(BlobMove {
        root,
        component,
        expected,
        hash,
        moved,
        identity: String::new(),
        bytes: 0,
    })
}

pub struct BlobMoveRead(BlobMove);
impl Task for BlobMoveRead {
    type Output = Vec<u8>;
    type JsValue = napi::bindgen_prelude::Buffer;
    fn compute(&mut self) -> napi::Result<Self::Output> {
        let item = &self.0;
        quarantine_protected_linux::blob::move_read(
            &item.root,
            &item.component,
            &item.expected,
            &item.hash,
            item.bytes as usize,
        )
        .map_err(|e| napi::Error::from_reason(e.to_string()))
    }
    fn resolve(&mut self, _: Env, value: Self::Output) -> napi::Result<Self::JsValue> {
        Ok(value.into())
    }
}
#[napi]
pub fn protected_blob_move_read(
    root: String,
    component: String,
    expected: String,
    hash: String,
    bytes: u32,
) -> AsyncTask<BlobMoveRead> {
    AsyncTask::new(BlobMoveRead(BlobMove {
        root,
        component,
        expected,
        hash,
        bytes,
        moved: true,
        identity: String::new(),
    }))
}

pub struct BlobMoveRename(BlobMove);
impl Task for BlobMoveRename {
    type Output = String;
    type JsValue = String;
    fn compute(&mut self) -> napi::Result<String> {
        let item = &self.0;
        Ok(quarantine_protected_linux::blob::move_rename(
            &item.root,
            &item.component,
            &item.expected,
            &item.hash,
            &item.identity,
            item.moved,
        )
        .to_owned())
    }
    fn resolve(&mut self, _: Env, value: String) -> napi::Result<String> {
        Ok(value)
    }
}
#[napi]
pub fn protected_blob_move_rename(
    root: String,
    component: String,
    expected: String,
    hash: String,
    identity: String,
    restore: bool,
) -> AsyncTask<BlobMoveRename> {
    AsyncTask::new(BlobMoveRename(BlobMove {
        root,
        component,
        expected,
        hash,
        identity,
        moved: restore,
        bytes: 0,
    }))
}
