//! Preserve unsigned logical quantities in full, including values above i64::MAX.
//! Only admission and settlement change which reservations are outstanding.
use super::Journal;
use crate::admission::budget::Debit;
use crate::owner::Error;
use rusqlite::{Connection, Transaction, params};
use std::num::NonZeroU64;

pub(crate) struct Pending {
    pub(crate) scopes: Vec<String>,
    pub(crate) cpu: Option<NonZeroU64>,
    pub(crate) memory: Option<NonZeroU64>,
}

pub(super) fn initialize(db: &Connection) -> Result<(), Error> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS reservation (
            obligation INTEGER PRIMARY KEY REFERENCES admission(obligation),
            cpu BLOB CHECK(cpu IS NULL OR length(cpu)=8),
            memory BLOB CHECK(memory IS NULL OR length(memory)=8),
            CHECK(cpu IS NOT NULL OR memory IS NOT NULL)
        ) STRICT;",
    )?;
    Ok(())
}

pub(super) fn record(tx: &Transaction<'_>, debit: &Debit) -> Result<(), Error> {
    let charge = debit.request().reservation();
    if charge.cpu.is_none() && charge.memory.is_none() {
        return Ok(());
    }
    tx.execute(
        "INSERT INTO reservation(obligation,cpu,memory) VALUES (?1,?2,?3)",
        params![
            debit.id(),
            charge.cpu.map(|n| n.get().to_be_bytes()),
            charge.memory.map(|n| n.get().to_be_bytes())
        ],
    )?;
    Ok(())
}

fn quantity(data: Option<[u8; 8]>) -> Result<Option<NonZeroU64>, Error> {
    data.map(|bytes| NonZeroU64::new(u64::from_be_bytes(bytes)).ok_or(Error::RecoveryRequired))
        .transpose()
}

impl Journal {
    pub(crate) fn pending(&self) -> Result<Vec<Pending>, Error> {
        let mut open = self.connection.prepare(
            "SELECT a.obligation,r.cpu,r.memory FROM admission a
             LEFT JOIN reservation r ON a.obligation=r.obligation
             WHERE a.status='open' ORDER BY a.obligation",
        )?;
        let mut fields = self.connection.prepare("SELECT scope FROM debit WHERE obligation=?1")?;
        let mut result = Vec::new();
        let mut rows = open.query([])?;
        while let Some(row) = rows.next()? {
            let id: u64 = row.get(0)?;
            result.push(Pending {
                scopes: fields
                    .query_map([id], |row| row.get::<_, String>(0))?
                    .collect::<Result<_, _>>()?,
                cpu: quantity(row.get(1)?)?,
                memory: quantity(row.get(2)?)?,
            });
        }
        Ok(result)
    }
}
