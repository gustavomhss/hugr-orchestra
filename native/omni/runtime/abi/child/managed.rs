//! Readers share the retained window, never keyboard authority.
use super::*;
use crate::access::{Link, Subject, connection, denied};
use fabric_runtime::execution::streams;
use hugr_fabric::Stream;

pub(super) struct ManagedReader {
    source: streams::Cursor,
    subject: Subject,
    stream: u32,
    link: Arc<Link>,
}

impl ManagedReader {
    pub(super) async fn next(&mut self) -> Reply {
        let mut missing = 0u64;
        while self.link.permits(&self.subject, c::ACTION_READ_OUTPUT) {
            let Some(block) = self.source.next().await else {
                return Reply::empty(c::KIND_END);
            };
            if !self.link.permits(&self.subject, c::ACTION_READ_OUTPUT) {
                return denied();
            }
            let stream = match block.stream {
                Stream::Stdout => c::STREAM_STDOUT,
                Stream::Stderr => c::STREAM_STDERR,
                Stream::Pty => c::STREAM_PTY,
            };
            missing = missing.saturating_add(block.missing);
            if self.stream == c::STREAM_ABSENT || stream == self.stream {
                return Reply::positioned(stream, block.data.to_vec(), missing, self.source.position());
            }
        }
        denied()
    }
}

pub(crate) unsafe extern "C" fn open(
    context: u64,
    tag: u64,
    id: u64,
    query: *const c::OutputQuery,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(context, id)?;
        // SAFETY: the caller lends the query, subject and optional position for this call.
        let inputs = unsafe { Inputs::new() };
        let query = inputs.prefix(query)?;
        let subject = inputs.subject(&link, query.subject)?;
        let chunks = query.options.is_null() || inputs.prefix(query.options)?.view == c::VIEW_CHUNKS;
        let stream = query.stream;
        if stream > c::STREAM_PTY {
            return Err(INVALID);
        }
        let offset = if query.after.is_null() {
            0
        } else {
            let bytes = inputs.bytes(inputs.fixed(query.after)?)?;
            u64::from_be_bytes(bytes.try_into().map_err(|_| INVALID)?)
        };
        start(context, tag, op, |_| async move {
            if !link.permits(&subject, c::ACTION_READ_OUTPUT)
                || (offset != 0 && !link.permits(&subject, c::ACTION_READ_HISTORY))
            {
                return denied();
            }
            if !chunks {
                return Reply::unsupported();
            }
            let available = match &subject {
                Subject::Request(key) => link.host.managed.streams(key, 0).await,
                Subject::Terminal(..) => Ok(crate::terminal::streams(&link, &subject)),
                _ => return Reply::unsupported(),
            };
            let streams = match available {
                Ok(Some(value)) => value,
                Ok(None) => return Reply::unavailable(),
                Err(e) => return Reply::owner_error(e),
            };
            if offset > streams.position() {
                return Reply::stale();
            }
            let closed = link.closed.child_token();
            let source = streams.cursor(offset);
            let reader = Reader::Managed(Box::new(ManagedReader {
                link,
                subject,
                stream,
                source,
            }));
            Reply::cursor(Cursor {
                context,
                closed,
                reader: Arc::new(AsyncMutex::new(reader)),
            })
        })
    })
}
