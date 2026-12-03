//! Pending operations and reply acknowledgements are coordinated through channels, without process mocks or sleeps.

use std::future::{Future, poll_fn};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::task::Poll;
use std::time::{Duration, Instant};

use hugr_omni::{Chunk, Data, Stream};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};
use tokio::sync::oneshot;

use super::{Reader, Seen, Terminal, Writer, during, more};

impl Reader for UnboundedReceiver<Result<Chunk, String>> {
    async fn next(&mut self) -> Option<Result<Chunk, String>> {
        self.recv().await
    }
}

struct Replies {
    sent: UnboundedSender<String>,
    acknowledgement: Mutex<Option<oneshot::Receiver<()>>>,
    calls: AtomicUsize,
    fail: bool,
}

impl Writer for Replies {
    async fn write(&self, text: &str) -> Result<(), String> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        self.sent.send(text.to_owned()).map_err(|e| e.to_string())?;
        if self.fail {
            return Err("reply rejected".into());
        }
        let ack = self.acknowledgement.lock().map_err(|e| e.to_string())?.take();
        if let Some(ack) = ack {
            ack.await.map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

fn replies(fail: bool) -> (Replies, UnboundedReceiver<String>) {
    let (sent, received) = unbounded_channel();
    (
        Replies {
            sent,
            acknowledgement: Mutex::new(None),
            calls: AtomicUsize::new(0),
            fail,
        },
        received,
    )
}

fn chunk(text: &str, lost: u64) -> Result<Chunk, String> {
    Ok(Chunk {
        stream: Stream::Pty,
        data: Data::Text(text.to_owned()),
        lost_before: (lost > 0).then_some(lost),
    })
}

fn deadline() -> Option<Instant> {
    Some(Instant::now() + Duration::from_secs(2))
}

async fn expect_reply(received: &mut UnboundedReceiver<String>, expected: &str) -> Result<(), String> {
    let reply = tokio::time::timeout(Duration::from_secs(2), received.recv())
        .await
        .map_err(|e| e.to_string())?
        .ok_or("reply channel ended")?;
    assert_eq!(reply, expected);
    Ok(())
}

#[tokio::test]
async fn queries_are_served_during_a_pending_write_and_after_exit_was_sent() -> Result<(), String> {
    let mut terminal = Terminal::new();
    let mut seen = Seen::default();
    let (output, mut reader) = unbounded_channel();
    let (writer, mut received) = replies(false);
    let (accepted, acceptance) = oneshot::channel();
    let writes = AtomicUsize::new(0);
    let writing = async {
        writes.fetch_add(1, Ordering::SeqCst);
        output.send(chunk("QA> \u{1b}[6n", 0)).map_err(|e| e.to_string())?;
        acceptance.await.map_err(|e| e.to_string())
    };
    let peer = async {
        expect_reply(&mut received, "\u{1b}[1;5R").await?;
        accepted
            .send(())
            .map_err(|_| "write lost its acknowledgement".to_owned())
    };
    let pumping = during(&mut terminal, &mut reader, &writer, &mut seen, writing, None);
    let (result, peer) = tokio::join!(tokio::time::timeout(Duration::from_secs(3), pumping), peer);
    result.map_err(|e| e.to_string())??;
    peer?;
    assert_eq!(writes.load(Ordering::SeqCst), 1);
    let (exited, exit) = oneshot::channel();
    let waiting = async {
        output.send(chunk("\r\nQA> \u{1b}[6n", 0)).map_err(|e| e.to_string())?;
        exit.await.map_err(|e| e.to_string())
    };
    let peer = async {
        expect_reply(&mut received, "\u{1b}[2;5R").await?;
        exited.send(Some(0)).map_err(|_| "wait lost its result".to_owned())
    };
    let pumping = during(&mut terminal, &mut reader, &writer, &mut seen, waiting, deadline());
    let (result, peer) = tokio::join!(pumping, peer);
    assert_eq!(result?, Some(0));
    peer?;
    assert!(!terminal.ended); // Root exit remains sufficient even while another writer could hold the PTY.
    assert_eq!(seen.rest(), "QA> \r\nQA> ");
    Ok(())
}

#[tokio::test]
async fn an_acquired_chunk_finishes_its_reply_even_when_the_operation_becomes_ready() -> Result<(), String> {
    let mut terminal = Terminal::new();
    let mut seen = Seen::default();
    let (output, mut reader) = unbounded_channel();
    let (mut writer, _received) = replies(false);
    let (acknowledge, ack) = oneshot::channel();
    writer.acknowledgement = Mutex::new(Some(ack));
    output.send(chunk("\u{1b}[6n", 0)).map_err(|e| e.to_string())?;
    let (finish, finished) = oneshot::channel();
    let operation = async { finished.await.map_err(|e| e.to_string()) };
    let mut pump = Box::pin(during(
        &mut terminal,
        &mut reader,
        &writer,
        &mut seen,
        operation,
        deadline(),
    ));
    poll_fn(|cx| {
        assert!(pump.as_mut().poll(cx).is_pending());
        if writer.calls.load(Ordering::SeqCst) == 1 {
            Poll::Ready(())
        } else {
            Poll::Pending
        }
    })
    .await;
    finish.send(7).map_err(|_| "operation was dropped")?;
    poll_fn(|cx| {
        assert!(pump.as_mut().poll(cx).is_pending());
        Poll::Ready(())
    })
    .await;
    acknowledge
        .send(())
        .map_err(|_| "reply was cancelled when the operation completed")?;
    assert_eq!(pump.await?, 7);
    Ok(())
}

#[tokio::test]
async fn failed_or_timed_out_reply_is_never_retried() -> Result<(), String> {
    for fail in [true, false] {
        let mut terminal = Terminal::new();
        let mut seen = Seen::default();
        let (output, mut reader) = unbounded_channel();
        let (mut writer, mut received) = replies(fail);
        let (_held, ack) = oneshot::channel();
        writer.acknowledgement = Mutex::new(Some(ack));
        output.send(chunk("\u{1b}[6n", 0)).map_err(|e| e.to_string())?;
        let until = Some(Instant::now() + Duration::from_millis(30));
        let first = more(&mut terminal, &mut reader, &writer, &mut seen, until).await;
        assert_eq!(
            first,
            Err(if fail {
                "reply rejected".into()
            } else {
                "timed out".into()
            })
        );
        let again = more(&mut terminal, &mut reader, &writer, &mut seen, deadline()).await;
        assert_eq!(again, first);
        assert_eq!(writer.calls.load(Ordering::SeqCst), 1);
        assert_eq!(received.try_recv().map_err(|e| e.to_string())?, "\u{1b}[1;1R");
        assert!(received.try_recv().is_err());
    }
    Ok(())
}

#[tokio::test]
async fn operation_ready_first_does_not_consume_output_and_eof_does_not_resolve_wait() -> Result<(), String> {
    let mut terminal = Terminal::new();
    let mut seen = Seen::default();
    let (output, mut reader) = unbounded_channel();
    let (writer, _received) = replies(false);
    output.send(chunk("\u{1b}[6n", 0)).map_err(|e| e.to_string())?;
    assert_eq!(
        during(
            &mut terminal,
            &mut reader,
            &writer,
            &mut seen,
            async { Ok(9) },
            deadline()
        )
        .await?,
        9
    );
    assert_eq!(writer.calls.load(Ordering::SeqCst), 0);
    assert!(reader.try_recv().is_ok());
    drop(output);
    let waiting = std::future::pending::<Result<(), String>>();
    let until = Some(Instant::now() + Duration::from_millis(30));
    assert_eq!(
        during(&mut terminal, &mut reader, &writer, &mut seen, waiting, until).await,
        Err("timed out".into())
    );
    assert!(terminal.ended);
    Ok(())
}

#[tokio::test]
async fn explicit_loss_without_a_query_fails_the_driver_and_deadlines_do_not_restart() -> Result<(), String> {
    let mut terminal = Terminal::new();
    let mut seen = Seen::default();
    let (output, mut reader) = unbounded_channel();
    let (writer, _received) = replies(false);
    output.send(chunk("", 3)).map_err(|e| e.to_string())?;
    assert_eq!(
        more(&mut terminal, &mut reader, &writer, &mut seen, deadline()).await,
        Err("QA terminal lost 3 output bytes".into())
    );
    let mut terminal = Terminal::new();
    output.send(chunk("\u{1b}[6n", 0)).map_err(|e| e.to_string())?;
    let expired = Some(Instant::now() - Duration::from_millis(1));
    assert_eq!(
        more(&mut terminal, &mut reader, &writer, &mut seen, expired).await,
        Err("timed out".into())
    );
    assert_eq!(writer.calls.load(Ordering::SeqCst), 0);
    assert!(reader.try_recv().is_ok());
    Ok(())
}
