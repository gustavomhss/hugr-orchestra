//! One controlled producer, 4 KiB blocks, one pending slot per reader. No time-based synchronization.
use super::*;
use fabric_intelligence::live::{observe::Observation, readers::*};
use std::time::Instant;

#[test]
fn bounded_delivery_under_load() {
    let mode = std::env::var("FABRIC_B2_MODE").unwrap_or_else(|_| "blocked".into());
    let blocks = match std::env::var("FABRIC_B2_BLOCKS").as_deref() {
        Ok("2560") => 2560,
        _ => 256,
    };
    assert!(matches!(mode.as_str(), "off" | "one" | "two" | "blocked"));
    let key = attempt("81");
    let mut pool = Readers::new(key.clone(), Channel::Stdout, 2, 4096).unwrap();
    let fast = (mode != "off").then(|| pool.join(G).unwrap());
    let other = matches!(mode.as_str(), "two" | "blocked").then(|| pool.join(G).unwrap());
    let mut obs = fast.map(|_| Observation::open(key.clone(), G).unwrap());
    let mut producer = 0;
    let mut delivered = 0;
    let mut first = 0;
    let mut worst = 0;
    let mut peak = 0;
    let mut updates = 0;
    let start = Instant::now();
    let mut data = [0u8; 4096];
    for i in 0..blocks {
        let produced = Instant::now();
        data.fill((i % 251) as u8);
        std::hint::black_box(&data);
        producer += 1;
        let b = Block {
            attempt: &key,
            channel: Channel::Stdout,
            id: i + 1,
            start: i * 4096,
            data: &data,
            lost_before: Some(0),
            dropped: Some(0),
            end: End::Unknown,
        };
        if let Some(o) = &mut obs {
            let s = sample(i % 500);
            let before = Instant::now();
            o.record(&key, o.ticket(), i + 1, s, G).unwrap();
            updates += before.elapsed().as_nanos();
        }
        for id in [other, fast].into_iter().flatten() {
            let queued = pool.queue(id, G, &b).unwrap();
            peak = peak.max(pool.usage().1);
            if Some(id) == other && mode == "blocked" {
                assert_eq!(queued, i == 0);
                continue;
            }
            assert!(queued);
            let p = pool.pending(id, G).unwrap().unwrap();
            assert_eq!((p.lag, p.lost), (0, Some(0)));
            assert_eq!(p.bytes.as_slice(), data);
            let receipt = p.receipt;
            pool.ack(id, G, receipt).unwrap();
            if Some(id) == fast {
                delivered += 1;
                if i == 0 {
                    first = start.elapsed().as_nanos();
                }
                worst = worst.max(produced.elapsed().as_nanos());
            }
        }
    }
    assert_eq!(delivered, if fast.is_some() { blocks } else { 0 });
    assert_eq!(producer, blocks);
    assert!(peak <= 8192);
    // An independent control confirmation must precede releasing the blocked reader.
    let control = Instant::now();
    let mut control_stream = fabric_intelligence::live::source::Stream::new(G).unwrap();
    control_stream.publish(control_stream.ticket(), 1, blocks).unwrap();
    assert_eq!(control_stream.last(G).unwrap(), Some((1, &blocks)));
    let control_ns = control.elapsed().as_nanos();
    if mode == "blocked" {
        assert_eq!(pool.usage(), (8192, 4096));
    }
    let stop = Instant::now();
    for id in [fast, other].into_iter().flatten() {
        pool.leave(id);
    }
    let stop_ns = stop.elapsed().as_nanos();
    assert_eq!(pool.usage(), (0, 0));
    // The external producer still owns its single drain.
    producer += 1;
    assert_eq!(producer, blocks + 1);
    assert!(pool.join(NO).is_err());
    println!(
        "B2-LOAD blocks={blocks} delivered={delivered} first_ns={first} max_delay_ns={worst} peak_pending={peak} residual={} control_ns={control_ns} stop_ns={stop_ns} update_ns={} elapsed_ns={}",
        pool.usage().0,
        updates / u128::from(blocks),
        start.elapsed().as_nanos()
    );
    #[cfg(windows)]
    if std::env::var_os("FABRIC_B2_MODE").is_some() {
        use std::io::{Read, Write};
        std::io::stdout().flush().unwrap();
        let mut ack = [0];
        std::io::stdin().read_exact(&mut ack).unwrap();
        assert_eq!(ack, [1]);
    }
}
