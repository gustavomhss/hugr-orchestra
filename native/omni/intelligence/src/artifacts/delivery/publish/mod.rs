//! Publication only ever links a verified independent copy. A set is not a transaction.
use super::*;

/// A destination whose parent and private staging area are under host custody.
pub struct Target<'a> {
    depot: &'a Depot,
    directory: Directory,
}
/// A single authorized name and version. All outputs are prepared before publication.
pub struct Output<'a> {
    /// Destination leaf assigned by the host, never derived from the artifact ID.
    pub name: &'a str,
    /// Explicit request for one version.
    pub version: Version<'a>,
    /// The source selected by producer identity.
    pub asset: &'a Asset<'a>,
}
/// Evidence for one file, in declared order.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Effect {
    /// Earlier preparation, publication or authorization failed.
    NotAttempted,
    /// The atomic link operation succeeded.
    Published,
    /// An existing name prevented creation.
    Occupied,
    /// The operation was refused before invocation.
    Refused,
    /// The effect could not be confirmed. Do not try again.
    Unknown,
}
/// The origin consumes these facts. Cleanup pending does not reverse a publication.
#[derive(Debug)]
pub struct Delivery {
    /// Original slots, including those left untouched.
    pub effects: Vec<Effect>,
    /// Actual filesystem publication calls.
    pub attempts: usize,
    /// Number of private names awaiting removal.
    pub pending: usize,
    /// Cause of an incomplete delivery, if any.
    pub failure: Option<Error>,
}
struct Ready<'a> {
    original: &'a Asset<'a>,
    destination: PathBuf,
    file: Private<'a>,
}
/// A single-use batch. Dropping it discards only private names.
pub struct Batch<'a> {
    target: &'a Target<'a>,
    files: Vec<Ready<'a>>,
    _worker: Permit,
}
impl Depot {
    /// Only admit a host-qualified local volume with exclusive link creation,
    /// stable ancestors, private staging and compatible permissions.
    pub fn target(&self, path: &Path, qualified: bool) -> Result<Target<'_>> {
        if !qualified {
            return Err(Error::Unsupported);
        }
        self.root.validate()?;
        let directory = Directory::pin(path, false)?;
        if directory.path == self.root.path || !self.root.same_volume(&directory)? {
            return Err(Error::Unsupported);
        }
        Ok(Target { depot: self, directory })
    }
}
impl Target<'_> {
    fn destination(&self, name: &str) -> Result<PathBuf> {
        if name.is_empty()
            || name.len() > 255
            || name.ends_with(['.', ' '])
            || name.contains(['/', '\\', ':', '\0'])
            || name.chars().any(char::is_control)
        {
            return Err(Error::Destination);
        }
        #[cfg(windows)]
        {
            let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
            if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
                || ["COM", "LPT"].iter().any(|p| {
                    stem.strip_prefix(p)
                        .is_some_and(|n| n.chars().count() == 1 && n.chars().any(char::is_numeric))
                })
            {
                return Err(Error::Destination);
            }
        }
        Ok(self.directory.path.join(name))
    }
    /// Early refusal for the origin. Only the later exclusive operation settles a race.
    pub fn preflight(&self, names: &[&str]) -> Result<()> {
        if names.is_empty() || names.len() > MAX_OUTPUTS {
            return Err(Error::Destination);
        }
        self.directory.validate()?;
        self.depot.root.validate()?;
        for (i, name) in names.iter().enumerate() {
            if names[..i].contains(name) {
                return Err(Error::Destination);
            }
            match fs::symlink_metadata(self.destination(name)?) {
                Ok(_) => return Err(Error::Occupied),
                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                Err(_) => return Err(Error::Unsupported),
            }
        }
        Ok(())
    }
    /// Charge the whole set before copying any file. Usage includes unsuccessful preparations.
    pub fn prepare<'a>(&'a self, outputs: &[Output<'a>], a: &impl Authority, usage: &mut Usage) -> Result<Batch<'a>> {
        *usage = Usage::default();
        if outputs.len() > MAX_OUTPUTS {
            return Err(Error::Destination);
        }
        let _worker = self.depot.budget.worker()?;
        let _memory = self.depot.budget.memory(verify::BLOCK)?;
        self.preflight(&outputs.iter().map(|o| o.name).collect::<Vec<_>>())?;
        let mut reserved = Vec::with_capacity(outputs.len());
        for output in outputs {
            let path = self.destination(output.name)?;
            output.asset.authorize(output.version, Action::Prepare(&path), a)?;
            reserved.push((path, self.depot.budget.disk(bytes(output.version)?)?));
        }
        let mut files = Vec::with_capacity(outputs.len());
        for (o, (destination, space)) in outputs.iter().zip(reserved) {
            o.asset.authorize(o.version, Action::Prepare(&destination), a)?;
            let file = Private::copy(self.depot, o.asset.path()?, o.version, space, usage)?;
            files.push(Ready {
                original: o.asset,
                destination,
                file,
            });
        }
        Ok(Batch {
            target: self,
            files,
            _worker,
        })
    }
}
impl Batch<'_> {
    /// The origin authorizes each publication. A missing acknowledgement stops the batch.
    /// No callback is made under a storage lock. Never repeat an unconfirmed operation.
    pub fn publish(self, authority: &impl Authority, mut acknowledge: impl FnMut(usize, Effect) -> bool) -> Delivery {
        let mut result = Delivery {
            effects: vec![Effect::NotAttempted; self.files.len()],
            attempts: 0,
            pending: 0,
            failure: None,
        };
        for (index, mut item) in self.files.into_iter().enumerate() {
            if result.failure.is_none() {
                let op = || {
                    let version = item.original.version();
                    item.original
                        .authorize(version, Action::Publish(&item.destination), authority)?;
                    self.target.directory.validate()?;
                    item.file.path(version)
                };
                let (effect, failure) = match op() {
                    Err(e) => (Effect::Refused, Some(e)),
                    Ok(temp) => {
                        result.attempts += 1;
                        match fs::hard_link(temp, &item.destination) {
                            Ok(()) => (Effect::Published, None),
                            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
                                (Effect::Occupied, Some(Error::Occupied))
                            }
                            Err(_) => (Effect::Unknown, Some(Error::Unknown)),
                        }
                    }
                };
                if acknowledge(index, effect) {
                    result.effects[index] = effect;
                    result.failure = failure;
                } else {
                    result.effects[index] = Effect::Unknown;
                    result.failure = Some(Error::Unknown);
                }
            }
            result.pending += usize::from(!item.file.remove());
        }
        result
    }
}
