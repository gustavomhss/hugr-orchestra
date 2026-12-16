//! The cursor owns its own ABI reference. Dropping it releases that reader only.
use super::*;

/// One data block, or a line fragment for a lines cursor.
#[derive(Debug)]
pub struct Chunk {
    /// stdout, stderr or PTY ABI stream identifier.
    pub stream: u32,
    /// Raw data, decoded UTF-8 chunk or UTF-8 line.
    pub format: u32,
    /// Exact returned bytes, including embedded zeroes.
    pub data: Vec<u8>,
    /// Gap before this block, when reported.
    pub lost_before: Option<u64>,
    /// A line continues in another block.
    pub continues: bool,
    /// Opaque reconnect position for managed readers.
    pub position: Option<Vec<u8>>,
}

/// A single-consumer output reader.
pub struct Cursor {
    context: Arc<Context>,
    id: u64,
    managed: bool,
    pending: Option<Operation>,
}

impl Drop for Cursor {
    fn drop(&mut self) {
        release(self.context.api, self.id);
    }
}

impl Child {
    /// Select native-size chunks for this child's single output reader.
    pub fn chunks(&self) -> Result<Cursor, Error> {
        self.reader(c::VIEW_CHUNKS)
    }

    /// Select UTF-8 lines for this child's single output reader.
    pub fn lines(&self) -> Result<Cursor, Error> {
        self.reader(c::VIEW_LINES)
    }

    fn reader(&self, view: u32) -> Result<Cursor, Error> {
        let output = self.context.api.child_output.ok_or(INVALID)?;
        let options = c::OutputOptions {
            struct_size: size_of::<c::OutputOptions>() as u32,
            view,
        };
        let (mut id, mut diagnostic) = (0, 0);
        // SAFETY: child and view remain live, outputs are separate writable scalars.
        let status = unsafe { output(self.id, &options, &mut id, &mut diagnostic) };
        direct(&self.context, status, diagnostic)?;
        if id == 0 {
            return Err(INVALID);
        }
        Ok(Cursor::new(self.context.clone(), id, false))
    }
}

impl Cursor {
    pub(crate) fn new(context: Arc<Context>, id: u64, managed: bool) -> Self {
        Self {
            context,
            id,
            managed,
            pending: None,
        }
    }

    /// Wait for a block. Only a confirmed end yields None.
    /// Dropping this future preserves the pending read for the next call.
    pub async fn next(&mut self) -> Result<Option<Chunk>, Error> {
        if self.pending.is_none() {
            let read = self.context.api.read_start.ok_or(INVALID)?;
            self.pending = Some(self.context.submit(|tag, op, err| {
                // SAFETY: this reader is exclusive and null selects default read options.
                unsafe { read(self.context.id, tag, self.id, null(), op, err) }
            })?);
        }
        let result = self.pending.as_mut().ok_or(INVALID)?.await;
        self.pending = None;
        let receipt = result?;
        if receipt.item.kind == c::KIND_END && receipt.item.code == 0 && receipt.item.result == 0 {
            return Ok(None);
        }
        let view = receipt.checked(c::KIND_OUTPUT_ITEM)?;
        let item = receipt.read(view.value.cast::<c::OutputItem>())?;
        let position = if item.struct_size >= size_of::<c::OutputItemJ6>() as u32 {
            let extended = receipt.read(view.value.cast::<c::OutputItemJ6>())?;
            let bytes = receipt.copy(extended.next_position).map_err(|error| {
                if self.managed {
                    Error::Status(c::STATUS_INCOMPATIBLE_ABI)
                } else {
                    error
                }
            })?;
            Some(bytes)
        } else {
            None
        };
        if self.managed && position.as_ref().is_none_or(Vec::is_empty) {
            return Err(Error::Status(c::STATUS_INCOMPATIBLE_ABI));
        }
        Ok(Some(Chunk {
            stream: item.stream,
            format: item.format,
            data: receipt.copy(item.data)?,
            lost_before: (item.flags & c::OUTPUT_HAS_LOST_BEFORE != 0).then_some(item.lost_before),
            continues: item.flags & c::OUTPUT_CONTINUES != 0,
            position,
        }))
    }
}
