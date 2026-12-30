//! Capability checks distinguish best-effort samples, monitored thresholds and hard ceilings.

use crate::admission::budget::{Coverage, Limit};
use hugr_fabric::{Child, Command, Error, binding};

/// Unsupported native requirement, returned before creating the child.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Unsupported {
    /// Exact metric, mode and threshold requested.
    pub limit: Limit,
    /// The entire scope for which the requirement applies.
    pub coverage: Coverage,
}

/// A factual measurement on the qualified tree, independent of its enforcement policy.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sample {
    /// Generation-qualified identity, never inferred from a PID.
    pub tree_id: String,
    /// Resident bytes at the sample, with no substitution of committed or footprint bytes.
    pub rss_bytes: u64,
    /// Unix timestamp in milliseconds.
    pub sampled_at: u64,
}

/// Current supervisor guarantees. A per-stage watchdog cannot satisfy a group requirement.
pub fn supports(limit: Limit, coverage: Coverage) -> bool {
    matches!(
        (coverage, limit),
        (Coverage::Tree, Limit::ObserveRss | Limit::MonitorRss(_))
    )
}

/// Attach the proven monitoring policy without converting a hard limit into an approximation.
pub fn apply(command: &mut Command, limit: Limit, coverage: Coverage) -> Result<(), Unsupported> {
    if !supports(limit, coverage) {
        return Err(Unsupported { limit, coverage });
    }
    if let Limit::MonitorRss(value) = limit {
        command.max_rss_bytes(value.get());
    }
    Ok(())
}

/// The Core queries live members, performs OS reads off the executor, then rechecks membership.
pub async fn sample(child: &Child) -> Result<Option<Sample>, Error> {
    Ok(binding::tree_rss(child).await?.map(|(rss_bytes, sampled_at)| Sample {
        tree_id: child.tree_id(),
        rss_bytes,
        sampled_at,
    }))
}

#[cfg(test)]
mod tests;
