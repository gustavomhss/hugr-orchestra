# Event streams

After an event connection gap, the app refreshes open session histories. While a refresh is pending, the timeline
shows that history is being updated. If the initial retries fail, it reports that history is out of date and offers
**Retry now**. Automatic recovery continues at a bounded background rate, so an endpoint coming back online can
restore the history without changing tabs or reconnecting again. A session becoming idle does not by itself mark
its history as reconciled.

The Promise client exposes event subscriptions as async iterables; the Effect client exposes streams. Neither client reconnects automatically.

Promise SSE parsing accepts valid events without a fixed frame-size ceiling, matching the current Effect decoder and ordinary Promise JSON transport. Large attachments and other event content remain intact. This does not guarantee bounded memory: a large payload or an incomplete frame can retain substantial memory.

Pass an `AbortSignal` in Promise request options to cancel a subscription, or leave its `for await` loop. Ending iteration cancels the response reader and releases its lock. Malformed JSON still fails the subscription with `ClientError` reason `MalformedResponse`.
