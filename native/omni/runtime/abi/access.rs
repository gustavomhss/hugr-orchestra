//! Trusted host injection for an existing origin. Paths and names cannot mint authority.
use crate::{
    Call,
    entries::{initialize, start},
    guard,
    input::{Inputs, region},
    queue, raw as c,
    reply::Reply,
};
use fabric_runtime::owner::Managed;
use hugr_fabric::CancellationToken;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

mod pairing;
pub(crate) use pairing::{Pending, approve, confirm, grant, revoke, wait};

/// An embedded origin provisioned by an authorized host after it verifies the participant.
/// Keep one instance per owner. None of these trusted methods are exported as C symbols.
#[derive(Clone)]
pub struct Host {
    pub(crate) independent: bool,
    pub(crate) managed: Arc<Managed>,
    pub(crate) state: Arc<Mutex<Participants>>,
}

#[derive(Default)]
pub(crate) struct Participants {
    pub(crate) terminals: HashMap<String, crate::terminal::Device>,
    pub(crate) endpoints: HashMap<u64, std::sync::Weak<Link>>,
    pub(crate) grants: HashMap<String, Grant>,
    windows: HashMap<String, std::sync::Weak<Pending>>,
}

#[derive(Clone)]
pub(crate) struct Grant {
    pub(crate) subject: Subject,
    pub(crate) actions: u32,
    pub(crate) participant: String,
    pub(crate) id: String,
}

#[derive(Clone, PartialEq, Eq)]
pub(crate) enum Subject {
    Origin,
    Target(String),
    Execution(String, String),
    Session(String),
    Mission(String),
    Request(String),
    Service(String, String, Option<u64>),
    Terminal(String, String, String),
}

#[derive(Clone)]
pub(crate) struct Binding {
    host: Host,
    actor: String,
    window: Option<String>,
    administrator: bool,
    closed: CancellationToken,
}

pub(crate) struct Link {
    pub(crate) endpoint: u64,
    pub(crate) host: Host,
    pub(crate) actor: String,
    pub(crate) context: u64,
    pub(crate) closed: CancellationToken,
    administrator: bool,
    query: bool,
}

impl Host {
    /// The caller remains responsible for proving installation and destination continuity.
    pub fn new(managed: Arc<Managed>) -> Self {
        Self {
            independent: false,
            managed,
            state: Arc::default(),
        }
    }

    /// A persistent host that retains this owner independently of SDK clients.
    /// The host is responsible for its lifetime and for continuity after reconnects.
    pub fn independent(managed: Arc<Managed>) -> Self {
        Self {
            independent: true,
            ..Self::new(managed)
        }
    }

    /// Attach an authenticated participant to one live C context. The administrator
    /// controls this origin. Other participants require explicit, target-bound grants.
    pub fn authorize(&self, context: u64, actor: String, administrator: bool) -> Result<(), u32> {
        self.install(context, actor, administrator, None)
    }

    /// Open a mutually authenticated, host-verified pairing window. The opaque
    /// verifier must come from the trusted transport, never from a client assertion.
    pub fn verified_window(&self, context: u64, actor: String, verification: String) -> Result<(), u32> {
        if verification.is_empty() {
            return Err(c::STATUS_INVALID_ARGUMENT);
        }
        self.install(context, actor, false, Some(verification))
    }

    fn install(&self, context: u64, actor: String, administrator: bool, window: Option<String>) -> Call<()> {
        if actor.is_empty() || actor.contains('\0') {
            return Err(c::STATUS_INVALID_ARGUMENT);
        }
        let closed = queue::shutdown(context)?;
        queue::install(
            context,
            Binding {
                host: self.clone(),
                actor,
                window,
                administrator,
                closed,
            },
        )
    }
}

impl Link {
    pub(crate) fn actions(&self, state: &Participants, subject: &Subject) -> u32 {
        if self.closed.is_cancelled() {
            return 0;
        }
        let mask = if self.query {
            c::ACTION_READ_STATE | c::ACTION_READ_OUTPUT | c::ACTION_READ_HISTORY
        } else {
            (c::ACTION_CHANGE_MISSION << 1) - 1
        };
        if self.administrator {
            return mask;
        }
        state
            .grants
            .values()
            .filter(|g| g.subject == *subject && g.participant == self.actor)
            .fold(0, |a, g| a | g.actions)
            & mask
    }
    pub(crate) fn permits(&self, subject: &Subject, actions: u32) -> bool {
        self.host
            .state
            .lock()
            .is_ok_and(|state| self.actions(&state, subject) & actions == actions)
    }

    fn manager(&self) -> bool {
        self.administrator && !self.query && !self.closed.is_cancelled()
    }

    pub(crate) fn origin(&self) -> &str {
        self.host.managed.origin()
    }
    pub(crate) fn target(&self) -> String {
        format!("{}.local", self.origin())
    }
}

impl Drop for Link {
    fn drop(&mut self) {
        self.closed.cancel();
    }
}

#[derive(Clone)]
pub(crate) enum Resource {
    Connection(Arc<Link>),
    Pending(Arc<Pending>),
    Cursor(Arc<crate::child::Cursor>),
}

impl Resource {
    pub(crate) fn disconnect(&self) {
        match self {
            Self::Connection(link) => link.closed.cancel(),
            Self::Pending(link) => link.close(),
            Self::Cursor(cursor) => cursor.closed.cancel(),
        }
    }
}

pub(crate) fn connection(context: u64, id: u64) -> Call<Arc<Link>> {
    match queue::resource(id)? {
        Resource::Connection(link) if link.context == context && !link.closed.is_cancelled() => Ok(link),
        Resource::Connection(_) => Err(c::STATUS_INVALID_REFERENCE),
        _ => Err(c::STATUS_WRONG_TYPE),
    }
}

pub(crate) fn denied() -> Reply {
    Reply::failure(c::ERROR_ACCESS_DENIED, "Access to this target was not granted.".into())
}

pub(crate) unsafe extern "C" fn claim(result: u64, kind: u32, out: *mut u64) -> u32 {
    guard(|| {
        region(out, 1)?;
        // SAFETY: result_claim has a single writable output, cleared on refusal.
        unsafe {
            out.write(0);
        }
        let resource = queue::claim(result, kind)?;
        // SAFETY: this call owns the dedicated output until return.
        unsafe {
            out.write(resource);
        }
        Ok(())
    })
}

pub(crate) unsafe extern "C" fn connect(
    context: u64,
    tag: u64,
    options: *const c::ConnectOptions,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        // SAFETY: the caller lends ConnectOptions and nested fields until return.
        let inputs = unsafe { Inputs::new() };
        let options = inputs.prefix(options)?;
        let origin = inputs.text(options.origin_id)?;
        let query = match options.purpose {
            c::PURPOSE_QUERY => true,
            c::PURPOSE_WORK => false,
            _ => return Err(c::STATUS_INVALID_ARGUMENT),
        };
        let mode = if options.binding.is_null() {
            c::BINDING_HOST_CONTEXT
        } else {
            let spec = inputs.prefix(options.binding)?;
            if !spec.binding_ref.is_null() {
                return Err(c::STATUS_INVALID_ARGUMENT);
            }
            spec.kind
        };
        let binding = queue::binding(context)?;
        let endpoint = queue::fresh()?;
        start(context, tag, op, |_| async move {
            let Some(binding) = binding else {
                return Reply::failure(
                    c::ERROR_BINDING_REQUIRED,
                    "An authenticated host context is required.".into(),
                );
            };
            if binding.closed.is_cancelled() || binding.host.managed.origin() != origin {
                return denied();
            }
            let link = Arc::new(Link {
                endpoint,
                context,
                host: binding.host,
                actor: binding.actor,
                administrator: binding.administrator,
                query,
                closed: binding.closed.child_token(),
            });
            match (mode, binding.window) {
                (c::BINDING_HOST_CONTEXT, None) => {
                    if let Ok(mut state) = link.host.state.lock() {
                        crate::terminal::register(&mut state, &link);
                    }
                    Reply::connection(link)
                }
                (c::BINDING_HUMAN_WINDOW, Some(code)) => Pending::open(link, code),
                _ => denied(),
            }
        })
    })
}
