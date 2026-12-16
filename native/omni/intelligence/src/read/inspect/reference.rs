//! Inspect references locate evidence. No local permission is serialized.
use super::Error;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Kind {
    #[serde(rename = "inspect")]
    Inspect,
}

fn present<'de, T: Deserialize<'de>, D: serde::Deserializer<'de>>(de: D) -> Result<Option<T>, D::Error> {
    T::deserialize(de).map(Some)
}

/// Exact, inclusive event sequence interval within one stream.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Selection {
    /// Opaque stream, relative to a source.
    pub stream_id: String,
    /// Included first position.
    pub from_seq: u64,
    /// Included last position. Omission means one position.
    #[serde(default, deserialize_with = "present", skip_serializing_if = "Option::is_none")]
    pub to_seq: Option<u64>,
}

impl Selection {
    /// Create a point or a range without advancing any reader.
    pub fn new(stream: &str, first: u64, last: u64) -> Self {
        Self {
            stream_id: stream.into(),
            from_seq: first,
            to_seq: (first != last).then_some(last),
        }
    }
    /// Inclusive last position.
    pub fn last(&self) -> u64 {
        self.to_seq.unwrap_or(self.from_seq)
    }
    pub(super) fn check(&self) -> Result<(), Error> {
        if self.stream_id.is_empty() || self.from_seq == 0 || self.from_seq > self.last() || self.last() > (1 << 53) - 1
        {
            return Err(Error::Range);
        }
        Ok(())
    }
}

/// A v1 citation. A trusted integration separately resolves the source and current reader.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Reference {
    kind: Kind,
    version: u8,
    /// Origin scoped to the selected installation.
    pub origin_id: String,
    /// Execution target.
    pub target_id: String,
    /// Original execution.
    pub execution_id: String,
    /// Optional additional constraint.
    #[serde(default, deserialize_with = "present", skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    /// Optional explicit focus. Invalid focus never requests auto-selection.
    #[serde(default, deserialize_with = "present", skip_serializing_if = "Option::is_none")]
    pub selection: Option<Selection>,
}

impl Reference {
    /// Whole-attempt entry for a caller that knows the origin and target.
    pub fn whole(origin: &str, target: &str, execution: &str) -> Self {
        Self {
            kind: Kind::Inspect,
            version: 1,
            origin_id: origin.into(),
            target_id: target.into(),
            execution_id: execution.into(),
            session_id: None,
            selection: None,
        }
    }
    /// Parse a closed reference. Explicit nulls are not omitted fields.
    pub fn parse(bytes: &[u8], limit: usize) -> Result<Self, Error> {
        if bytes.len() > limit {
            return Err(Error::Reference);
        }
        // Serde also accepts positional arrays for structs and objects for enum tags.
        // Neither form is an inspect reference.
        let wire: serde_json::Value = serde_json::from_slice(bytes).map_err(|_| Error::Reference)?;
        if wire["kind"] != "inspect" || wire.get("selection").is_some_and(|v| !v.is_object()) {
            return Err(Error::Reference);
        }
        let r: Self = serde_json::from_value(wire).map_err(|_| Error::Reference)?;
        r.check()?;
        Ok(r)
    }
    pub(super) fn check(&self) -> Result<(), Error> {
        if self.version != 1
            || self.origin_id.is_empty()
            || self.target_id.is_empty()
            || self.execution_id.is_empty()
            || self.session_id.as_deref() == Some("")
        {
            return Err(Error::Reference);
        }
        if let Some(s) = &self.selection {
            s.check()?
        }
        Ok(())
    }
}
