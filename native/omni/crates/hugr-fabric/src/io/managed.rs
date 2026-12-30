//! A managed tap observes the same reads as the ordinary queue, before its byte budget.
//! The private path has no tap. Producers never wait for a language-level consumer.

use std::fmt;

use super::{Pumps, Stream};

type Deliver = dyn Fn(Stream, Option<&[u8]>) + Send + Sync;

/// None indicates a gap on this source. The callback is a bounded synchronous recorder.
pub(crate) struct Tap(Box<Deliver>);

impl fmt::Debug for Tap {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Tap")
    }
}

impl Tap {
    pub(crate) fn new(record: impl Fn(Stream, Option<&[u8]>) + Send + Sync + 'static) -> Self {
        Self(Box::new(record))
    }

    pub(super) fn submit(&self, stream: Stream, chunk: Option<&[u8]>) {
        (self.0)(stream, chunk);
    }
}

/// end() permits a final drain. Only EOF or the bounded cut proves that no further bytes can arrive.
pub(crate) async fn drained(pumps: &Pumps) {
    loop {
        let changed = pumps.shared.changed.notified();
        if pumps.shared.lock().over() {
            return;
        }
        changed.await;
    }
}
