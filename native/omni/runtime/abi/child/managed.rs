//! A resumable reader belongs to one attempt, one stream and one view.
//! Read-ahead may advance the private cursor, never the returned checkpoint.
use super::*;
use crate::access::{Link, Subject, connection, denied};
use crate::intent::Intent;
use fabric_runtime::execution::streams;
use hugr_fabric::Stream;
const MAX_LINE: usize = 1 << 20;

struct Position {
    tag: Vec<u8>,
    offset: u64,
}
impl Position {
    fn new(actor: &str, subject: &Subject, stream: u32, view: u32, after: Option<&[u8]>) -> Call<Self> {
        let mut tag = Intent::default();
        tag.field(b"fabric.output.v1");
        tag.field(actor.as_bytes());
        match subject {
            Subject::Execution(target, id) if matches!(stream, c::STREAM_STDOUT | c::STREAM_STDERR) => {
                tag.field(target.as_bytes());
                tag.field(id.as_bytes());
            }
            Subject::Terminal(target, id, tty) if stream == c::STREAM_PTY => {
                tag.field(target.as_bytes());
                tag.field(id.as_bytes());
                tag.field(tty.as_bytes());
            }
            _ => return Err(INVALID),
        }
        tag.number(u64::from(stream));
        tag.number(u64::from(view));
        let tag = tag.bytes().to_vec();
        let offset = match after {
            Some(token) => u64::from_be_bytes(
                token
                    .strip_prefix(tag.as_slice())
                    .ok_or(INVALID)?
                    .try_into()
                    .map_err(|_| INVALID)?,
            ),
            None => 0,
        };
        Ok(Self { tag, offset })
    }
    fn advance(&mut self, amount: u64) -> Vec<u8> {
        self.offset = self.offset.saturating_add(amount);
        let mut value = self.tag.clone();
        value.extend_from_slice(&self.offset.to_be_bytes());
        value
    }
}

#[derive(Default)]
struct Lines {
    data: Vec<u8>,
    start: usize,
    scanned: usize,
    lost: u64,
    next: Option<streams::Block>,
    ended: bool,
}

impl Lines {
    fn fragment(&mut self) -> Option<(Vec<u8>, u64, u64, bool)> {
        let line = &self.data[self.start..];
        let terminal = self.next.is_some() || self.ended;
        let newline = line[self.scanned..]
            .iter()
            .position(|b| *b == b'\n')
            .map(|n| self.scanned + n);
        if newline.is_none() && line.len() <= MAX_LINE + 1 && !terminal {
            self.scanned = line.len();
            return None;
        }
        if line.is_empty() && self.lost == 0 {
            return None;
        }
        let end = newline.unwrap_or(line.len());
        let content = if newline.is_some() && line[..end].ends_with(b"\r") {
            end - 1
        } else {
            end
        };
        let mut length = content.min(MAX_LINE);
        if length < content {
            while length > 0 && line[length] & 0xc0 == 0x80 && MAX_LINE - length < 3 {
                length -= 1;
            }
        }
        let data = String::from_utf8_lossy(&line[..length]).into_owned().into_bytes();
        let continues = length < content;
        let consumed = if continues {
            length
        } else {
            end + usize::from(newline.is_some())
        };
        let lost = std::mem::take(&mut self.lost);
        self.start += consumed;
        self.scanned = 0;
        Some((data, consumed as u64, lost, continues))
    }

    fn append(&mut self, block: streams::Block) {
        if self.start > 0 {
            self.data.drain(..self.start);
            self.start = 0;
        }
        self.lost = self.lost.saturating_add(block.missing);
        self.data.extend_from_slice(&block.data);
    }
}

pub(super) struct ManagedReader {
    source: streams::Cursor,
    streams: streams::Streams,
    subject: Subject,
    stream: u32,
    link: Arc<Link>,
    position: Position,
    lines: Option<Lines>,
    actions: u32,
}

impl ManagedReader {
    pub(super) async fn next(&mut self) -> Reply {
        loop {
            if !self.link.permits(&self.subject, self.actions) {
                return denied();
            }
            if let Some(lines) = &mut self.lines {
                if let Some((bytes, consumed, lost, continues)) = lines.fragment() {
                    let position = self.position.advance(consumed.saturating_add(lost));
                    return Reply::positioned(self.stream, bytes, lost, position, Some(continues));
                }
                if let Some(block) = lines.next.take() {
                    lines.append(block);
                    continue;
                }
                if lines.ended {
                    return self.end();
                }
            }
            let block = self.source.next().await;
            if !self.link.permits(&self.subject, self.actions) {
                return denied();
            }
            if let Some(lines) = &mut self.lines {
                match block {
                    None => lines.ended = true,
                    Some(block) if block.missing != 0 && lines.start < lines.data.len() => lines.next = Some(block),
                    Some(block) => lines.append(block),
                }
                continue;
            }
            let Some(block) = block else { return self.end() };
            let position = self
                .position
                .advance((block.data.len() as u64).saturating_add(block.missing));
            return Reply::positioned(self.stream, block.data.to_vec(), block.missing, position, None);
        }
    }

    fn end(&self) -> Reply {
        if self.streams.interrupted() {
            Reply::unavailable()
        } else {
            Reply::empty(c::KIND_END)
        }
    }
}

fn number(text: &str) -> Option<u64> {
    let n = text.parse::<u64>().ok()?;
    (n.to_string() == text).then_some(n)
}

async fn locate(link: &Link, subject: &Subject) -> Result<Option<streams::Streams>, fabric_runtime::owner::Error> {
    let managed = &link.host.managed;
    match subject {
        Subject::Terminal(..) => Ok(crate::terminal::streams(link, subject)),
        Subject::Execution(_, execution) => {
            if let Some(id) = execution.strip_prefix("service-").and_then(number) {
                return managed.service_streams(id).await;
            }
            let mut parts = execution.split('-');
            let Some(owner) = parts.next().and_then(number) else {
                return Ok(None);
            };
            let Some(obligation) = parts.next().and_then(number) else {
                return Ok(None);
            };
            let position = match parts.next() {
                Some(p) => match number(p).and_then(|v| usize::try_from(v).ok()) {
                    Some(p) => p,
                    None => return Ok(None),
                },
                None => 0,
            };
            if parts.next().is_some() {
                return Ok(None);
            }
            let Some(key) = managed.key_for_attempt(owner, obligation).await? else {
                return Ok(None);
            };
            managed.streams(&key, position).await
        }
        _ => Ok(None),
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
        let view = if query.options.is_null() {
            c::VIEW_CHUNKS
        } else {
            inputs.prefix(query.options)?.view
        };
        if !matches!(view, c::VIEW_CHUNKS | c::VIEW_LINES) {
            return Err(INVALID);
        }
        let stream = query.stream;
        let source_stream = match stream {
            c::STREAM_STDOUT => Stream::Stdout,
            c::STREAM_STDERR => Stream::Stderr,
            c::STREAM_PTY => Stream::Pty,
            _ => return Err(INVALID),
        };
        let after = (!query.after.is_null())
            .then(|| inputs.bytes(inputs.fixed(query.after)?))
            .transpose()?;
        let position = Position::new(&link.actor, &subject, stream, view, after)?;
        let actions = c::ACTION_READ_OUTPUT | c::ACTION_READ_HISTORY;
        start(context, tag, op, |_| async move {
            if !link.permits(&subject, actions) {
                return denied();
            }
            let streams = match locate(&link, &subject).await {
                Ok(Some(value)) => value,
                Ok(None) => return Reply::unavailable(),
                Err(e) => return Reply::owner_error(e),
            };
            if !link.permits(&subject, actions) {
                return denied();
            }
            let Some(source) = streams.reader(source_stream, position.offset) else {
                return Reply::stale();
            };
            let closed = link.closed.child_token();
            let lines = (view == c::VIEW_LINES).then(Lines::default);
            let reader = Reader::Managed(Box::new(ManagedReader {
                link,
                subject,
                stream,
                source,
                streams,
                position,
                lines,
                actions,
            }));
            Reply::cursor(Cursor {
                context,
                closed,
                reader: Arc::new(AsyncMutex::new(reader)),
            })
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn delivered_offsets_include_delimiters_and_final_loss() {
        let mut lines = Lines {
            data: b"abc\r".to_vec(),
            ..Lines::default()
        };
        assert_eq!(lines.fragment(), None);
        lines.data.extend_from_slice(b"\n\nend");
        assert_eq!(lines.fragment(), Some((b"abc".to_vec(), 5, 0, false)));
        assert_eq!(lines.fragment(), Some((vec![], 1, 0, false)));
        assert_eq!(lines.fragment(), None);
        lines.ended = true;
        assert_eq!(lines.fragment(), Some((b"end".to_vec(), 3, 0, false)));
        lines.lost = 73;
        assert_eq!(lines.fragment(), Some((vec![], 0, 73, false)));
        assert_eq!(lines.fragment(), None);
    }

    #[test]
    fn a_line_fragment_never_splits_a_utf8_character() {
        let mut lines = Lines {
            data: vec![b'a'; MAX_LINE - 1],
            ..Lines::default()
        };
        lines.data.extend_from_slice("😀\n".as_bytes());
        assert!(
            lines
                .fragment()
                .is_some_and(|(data, count, _, more)| data.len() == MAX_LINE - 1 && count == data.len() as u64 && more)
        );
        assert_eq!(lines.fragment(), Some(("😀".as_bytes().to_vec(), 5, 0, false)));
    }

    #[test]
    fn checkpoint_is_bound_to_attempt_stream_view_and_participant() -> Call<()> {
        let execution = Subject::Execution("local".into(), "1-2".into());
        let other = Subject::Execution("local".into(), "1-3".into());
        let mut start = Position::new("A", &execution, c::STREAM_STDERR, c::VIEW_CHUNKS, None)?;
        let token = start.advance(17);
        let resume = |actor, subject: &Subject, stream, view| Position::new(actor, subject, stream, view, Some(&token));
        assert!(resume("A", &execution, c::STREAM_STDERR, c::VIEW_CHUNKS).is_ok_and(|p| p.offset == 17));
        assert!(resume("A", &other, c::STREAM_STDERR, c::VIEW_CHUNKS).is_err());
        assert!(resume("A", &execution, c::STREAM_STDOUT, c::VIEW_CHUNKS).is_err());
        assert!(resume("A", &execution, c::STREAM_STDERR, c::VIEW_LINES).is_err());
        assert!(resume("B", &execution, c::STREAM_STDERR, c::VIEW_CHUNKS).is_err());
        Ok(())
    }
}
