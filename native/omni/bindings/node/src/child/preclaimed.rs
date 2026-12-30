//! Two-phase transfer of an atomically reserved binary pipe consumer to the JS wrapper.
//! An uncommitted reservation is not a public Child: failed construction rolls its tree back.

use super::*;
use napi::Status;

/// Starts the pipe child and reserves its output before the native readers can drain it.
#[napi]
pub fn spawn_with_output(
    env: Env,
    command: Js<'_, String>,
    args: Js<'_, Vec<Js<'_, String>>>,
    options: Option<Js<'_, Object<'_>>>,
    cancel: Option<&Cancel>,
) -> napi::Result<NativePreclaimed> {
    let (cmd, _) = convert::command(&env, command, args, options, cancel)?;
    let (child, output) = cmd.spawn_with_output().map_err(|e| error::fabric(&env, &e))?;
    let kid = Arc::new(Kid::Pipe(child));
    if let Some(owned) = error::owned(&env) {
        owned.add(&kid);
    }
    Ok(NativePreclaimed {
        rollback: Rollback(Some(kid)),
        output: Some(output),
        child_taken: false,
    })
}

/// Owns a tree until either a successful wrapper transfer or a confirmed stop.
struct Rollback(Option<Arc<Kid>>);

impl Drop for Rollback {
    fn drop(&mut self) {
        if let Some(kid) = self.0.take() {
            exec::spawn(async move {
                let _ = kid.stop(Some(Duration::ZERO)).await;
            });
        }
    }
}

fn unavailable() -> napi::Error {
    napi::Error::new(Status::InvalidArg, "preclaimed output transfer is unavailable")
}

/// Internal one-shot handoff. The JS wrapper either commits both handles or explicitly rolls back the tree.
#[napi]
pub struct NativePreclaimed {
    rollback: Rollback,
    output: Option<Output>,
    child_taken: bool,
}

#[napi]
impl NativePreclaimed {
    #[napi]
    pub fn take_child(&mut self) -> napi::Result<NativeChild> {
        if self.child_taken {
            return Err(unavailable());
        }
        let kid = Arc::clone(self.rollback.0.as_ref().ok_or_else(unavailable)?);
        self.child_taken = true;
        Ok(NativeChild { kid })
    }

    #[napi]
    pub fn take_output(&mut self) -> napi::Result<NativeStream> {
        let kid = Arc::clone(self.rollback.0.as_ref().ok_or_else(unavailable)?);
        let reader = self.output.take().map(Reader::Chunks).ok_or_else(unavailable)?;
        Ok(NativeStream {
            kid,
            reader: Arc::new(Mutex::new(Some(reader))),
            failed: Arc::new(Mutex::new(None)),
        })
    }

    /// Only the completed handoff disarms the rollback guard.
    #[napi]
    pub fn commit(&mut self) -> napi::Result<()> {
        if !self.child_taken || self.output.is_some() || self.rollback.0.take().is_none() {
            return Err(unavailable());
        }
        Ok(())
    }

    /// Stop the entire uncommitted tree before reporting the wrapper failure. If the async handoff itself
    /// fails, the rollback guard remains responsible for stopping it.
    #[napi]
    pub fn rollback<'env>(&mut self, env: &'env Env) -> napi::Result<Object<'env>> {
        let kid = self.rollback.0.take().ok_or_else(unavailable)?;
        self.output.take();
        let mut rollback = Rollback(Some(Arc::clone(&kid)));
        exec::promise(
            env,
            async move {
                let result = kid.stop(Some(Duration::ZERO)).await;
                if result.is_ok() {
                    rollback.0.take();
                }
                result
            },
            convert::exit,
        )
    }
}
