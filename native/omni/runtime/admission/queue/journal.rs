//! Durable key fencing for the interval before admission. Never persist a
//! command to replay. A committed admission always supersedes the queue record.

use super::Status;
use crate::admission::budget::Denial;
use crate::owner::{Error, Submission, Worker};
use crate::state::identity::Session;
use crate::storage::journal::Journal;
use rusqlite::{OptionalExtension, params};

impl Journal {
    pub(crate) fn init_queue(&self) -> Result<(), Error> {
        self.connection.execute_batch(
            "CREATE TABLE IF NOT EXISTS queued (
                request TEXT PRIMARY KEY,
                fingerprint BLOB NOT NULL CHECK(length(fingerprint)=32),
                session TEXT,
                mission TEXT,
                cause TEXT
            ) STRICT;",
        )?;
        Ok(())
    }

    /// Fence service requests in the same namespace as command admissions.
    /// The graph is not replayable. After a restart its key stays unavailable.
    pub(crate) fn reserve_service_key(&self, key: &str, owner: &Session) -> Result<bool, Error> {
        if self.lookup(key, None)?.is_some() {
            return Ok(false);
        }
        Ok(self.connection.execute(
            "INSERT INTO queued (request,fingerprint,session,mission,cause)
             VALUES (?1,zeroblob(32),?2,?3,'service') ON CONFLICT(request) DO NOTHING",
            params![key, owner.id, owner.mission],
        )? == 1)
    }

    pub(crate) fn service_key(&self, key: &str) -> Result<bool, Error> {
        Ok(self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM queued WHERE request=?1 AND cause='service')",
            [key],
            |row| row.get(0),
        )?)
    }

    pub(super) fn binding_at(&self, obligation: u64) -> Result<Option<Session>, Error> {
        Ok(self
            .connection
            .query_row(
                "SELECT s.id,s.name,q.mission,a.version FROM queued q
            JOIN admission a ON a.request=q.request JOIN session s ON s.id=q.session
            WHERE a.obligation=?1",
                [obligation],
                |row| {
                    Ok(Session {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        mission: row.get(2)?,
                        version: row.get(3)?,
                        open: true,
                        policy: Default::default(),
                    })
                },
            )
            .optional()?)
    }

    pub(super) fn queue_history(&self, key: &str, expected: Option<&[u8; 32]>) -> Result<Option<Status>, Error> {
        if let Some(receipt) = self.lookup(key, expected)? {
            return Ok(Some(Status::Admitted(receipt)));
        }
        let row = self
            .connection
            .query_row("SELECT fingerprint,cause FROM queued WHERE request=?1", [key], |r| {
                Ok((r.get::<_, Vec<u8>>(0)?, r.get::<_, Option<String>>(1)?))
            })
            .optional()?;
        let Some((fingerprint, cause)) = row else {
            return Ok(None);
        };
        if expected
            .is_some_and(|value| value.as_slice() != fingerprint.as_slice() || cause.as_deref() == Some("service"))
        {
            return Err(Error::Conflict);
        }
        // A service fence prevents a conflicting submission. A read-only
        // lookup must continue to the service owner for the actual result.
        if cause.as_deref() == Some("service") {
            return Ok(None);
        }
        Ok(Some(match cause.as_deref() {
            Some("cancelled") => Status::Denied(Denial::Cancelled),
            Some("expired") => Status::Denied(Denial::Expired),
            Some("changed") => Status::Denied(Denial::MissionChanged),
            Some("unsupported") => Status::Denied(Denial::UnsupportedLimit),
            Some("invalid") => Status::Denied(Denial::Invalid),
            Some("stale") => Status::Denied(Denial::Stale),
            Some(s) if s.starts_with("ceiling:") => Status::Denied(Denial::ExceedsBudget(s[8..].to_string())),
            _ => Status::Unavailable,
        }))
    }

    pub(super) fn register_wait(&self, entry: &super::Entry) -> Result<(), Error> {
        let session = entry.binding.as_ref();
        self.connection.execute(
            "INSERT INTO queued (request,fingerprint,session,mission) VALUES (?1,?2,?3,?4)",
            params![
                entry.request.key,
                entry.request.fingerprint.as_slice(),
                session.map(|s| &s.id),
                session.and_then(|s| s.mission.as_ref())
            ],
        )?;
        Ok(())
    }

    pub(super) fn finish_wait(&self, key: &str, why: &Denial) -> Result<(), Error> {
        let code = match why {
            Denial::Cancelled => "cancelled",
            Denial::Expired => "expired",
            Denial::MissionChanged => "changed",
            Denial::UnsupportedLimit => "unsupported",
            Denial::Invalid => "invalid",
            Denial::Stale => "stale",
            Denial::ExceedsBudget(scope) => &format!("ceiling:{scope}"),
            _ => "unknown",
        };
        if self.connection.execute(
            "UPDATE queued SET cause=?2 WHERE request=?1 AND cause IS NULL",
            params![key, code],
        )? != 1
        {
            return Err(Error::RecoveryRequired);
        }
        Ok(())
    }
}

impl Worker {
    /// Direct submission must not overtake a queued or withdrawn original.
    pub(crate) fn check_pending(&self, submission: &Submission) -> Result<(), Error> {
        match self
            .journal
            .queue_history(&submission.key, Some(&submission.fingerprint))?
        {
            Some(Status::Denied(reason)) => Err(Error::Denied(reason)),
            Some(Status::Unavailable | Status::Queued(_)) => Err(Error::Conflict),
            _ => Ok(()),
        }
    }
}
