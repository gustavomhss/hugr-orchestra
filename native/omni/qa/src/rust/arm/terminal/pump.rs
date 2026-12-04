//! One reader, one pinned operation, and reply writes that are never raced against that operation.

use std::future::Future;
use std::time::Instant;

use hugr_omni::{Child, Output};

use super::{Seen, Terminal};

#[cfg(test)]
mod tests;

// These private boundaries let controls coordinate actual pending futures without a second output consumer.
pub(super) struct OutputChunk {
    text: String,
    lost: u64,
}

pub(super) trait Reader {
    fn next(&mut self) -> impl Future<Output = Option<Result<OutputChunk, String>>> + Send;
}

pub(super) trait Writer {
    fn write(&self, text: &str) -> impl Future<Output = Result<(), String>> + Send;
}

impl Reader for Output {
    async fn next(&mut self) -> Option<Result<OutputChunk, String>> {
        Output::next(self).await.map(|chunk| {
            chunk
                .map(|chunk| OutputChunk {
                    text: chunk.data.to_string(),
                    lost: chunk.lost_before.unwrap_or(0),
                })
                .map_err(|e| e.to_string())
        })
    }
}

impl Writer for Child {
    async fn write(&self, text: &str) -> Result<(), String> {
        Child::write(self, text)
            .await
            .map_err(|e| format!("QA terminal reply write failed: {e}"))
    }
}

pub(super) async fn more(
    terminal: &mut Terminal,
    reader: &mut impl Reader,
    writer: &impl Writer,
    seen: &mut Seen,
    until: Option<Instant>,
) -> Result<bool, String> {
    healthy(terminal)?;
    let result = async {
        if terminal.ended {
            return Ok(false);
        }
        let chunk = bounded(until, async { Ok(reader.next().await) }).await?;
        consume(terminal, chunk, writer, seen, until).await
    }
    .await;
    remember(terminal, result)
}

pub(super) async fn during<T>(
    terminal: &mut Terminal,
    reader: &mut impl Reader,
    writer: &impl Writer,
    seen: &mut Seen,
    operation: impl Future<Output = Result<T, String>>,
    until: Option<Instant>,
) -> Result<T, String> {
    healthy(terminal)?;
    tokio::pin!(operation);
    let result = async {
        loop {
            // Output::next keeps partial decoding in Output; acquiring a chunk is cancellation-safe.
            // The operation is created once: cancelling a Child::write does not unqueue its bytes.
            let event = bounded(until, async {
                tokio::select! {
                    biased;
                    result = &mut operation => Ok(Event::Done(result)),
                    chunk = reader.next(), if !terminal.ended => Ok(Event::Chunk(chunk)),
                }
            })
            .await?;
            match event {
                Event::Done(result) => return result,
                Event::Chunk(chunk) => {
                    // Once consumed, parser state, Seen and every reply finish outside the selection.
                    consume(terminal, chunk, writer, seen, until).await?;
                }
            }
        }
    }
    .await;
    remember(terminal, result)
}

enum Event<T> {
    Done(Result<T, String>),
    Chunk(Option<Result<OutputChunk, String>>),
}

async fn consume(
    terminal: &mut Terminal,
    chunk: Option<Result<OutputChunk, String>>,
    writer: &impl Writer,
    seen: &mut Seen,
    until: Option<Instant>,
) -> Result<bool, String> {
    let Some(chunk) = chunk else {
        terminal.ended = true;
        terminal.trace_event("eof");
        return Ok(false);
    };
    let chunk = chunk?;
    terminal.trace_bytes("output", chunk.text.as_bytes(), chunk.lost);
    let replies = terminal.feed(&chunk.text, chunk.lost);
    terminal.trace_repl_phase("screen-after-output");
    seen.push(&chunk.text);
    for reply in replies? {
        terminal.trace_bytes("terminal-reply", reply.as_bytes(), 0);
        bounded(until, writer.write(&reply)).await?;
        terminal.trace_event("terminal-reply-accepted");
    }
    Ok(true)
}

async fn bounded<T>(until: Option<Instant>, future: impl Future<Output = Result<T, String>>) -> Result<T, String> {
    match until {
        None => future.await, // write retains the workload's existing outer bound.
        Some(until) => {
            if Instant::now() >= until {
                return Err("timed out".into());
            }
            tokio::time::timeout_at(until.into(), future)
                .await
                .map_err(|_| "timed out".to_owned())?
        }
    }
}

fn healthy(terminal: &Terminal) -> Result<(), String> {
    terminal.failure.as_ref().map_or(Ok(()), |error| Err(error.clone()))
}

fn remember<T>(terminal: &mut Terminal, result: Result<T, String>) -> Result<T, String> {
    if let Err(error) = &result {
        // A timed out reply may already be queued. Poison this interaction; never retry it.
        terminal.failure = Some(error.clone());
    }
    result
}
