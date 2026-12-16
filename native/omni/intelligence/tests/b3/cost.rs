use super::*;

#[test]
fn bounded_recording_under_load() {
    let mode = std::env::var("FABRIC_B3_MODE").unwrap_or_else(|_| "text".into());
    let blocks = std::env::var("FABRIC_B3_BLOCKS").map_or(256, |s| s.parse::<usize>().unwrap());
    let dir = Dir::new();
    let budget = Budget::new(LIMIT);
    let policy = (mode != "off").then(|| policy("cost", if mode == "text" { M / 2 } else { 0 }));
    let start = Instant::now();
    let mut session = budget.start(dir.0.join("cost"), policy, 0).unwrap();
    let reserve = budget.usage();
    let t = trace();
    let data = [42u8; 4096];
    let (mut peak, mut disk, mut synced, mut latency, mut confirmation) = (0, 0, 0, 0, 0);
    let mut control = 0;
    for i in 0..blocks {
        std::hint::black_box(&data);
        control += 1;
        if let Some((r, c, w)) = &mut session {
            if i == 0 {
                assert_eq!(w.step(0), Ok(Step::Opened));
                send(r, c, &t.events()[..2]);
            }
            if c.wants(Stdout) {
                let end = if i + 1 == blocks { Complete } else { Unknown };
                c.block(&block(r, (i + 1) as u64, (i * data.len()) as u64, &data, end), 0)
                    .unwrap();
            }
            let pending = c.pending().unwrap();
            let n = pending.events + pending.text + pending.writing;
            assert_eq!(pending.text, if mode == "text" { ((i + 1) * 4096).min(M) } else { 0 });
            assert!(n <= reserve.memory && pending.events > 0 && pending.writing == 0);
            peak = peak.max(n);
        }
    }
    assert_eq!(control, blocks);
    if let Some((r, c, w)) = &mut session {
        send(r, c, &t.events()[2..]);
        c.end_events(Complete, None).unwrap();
        // Include the final outcome, cleanup and reference before the first dequeue.
        let pending = c.pending().unwrap();
        let encoded = t
            .events()
            .iter()
            .map(|e| serde_json::to_vec(e).unwrap().len() + 1)
            .sum::<usize>();
        assert_eq!(pending.events, encoded);
        peak = peak.max(pending.events + pending.text + pending.writing);
        assert_eq!(peak, encoded + if mode == "text" { M } else { 0 });
        assert!(peak <= reserve.memory);
        for _ in 0..64 {
            let tick = Instant::now();
            match w.step(200).unwrap() {
                Step::Confirmed { .. } => {
                    synced += 1;
                    if synced == 1 {
                        confirmation = start.elapsed().as_nanos()
                    }
                    latency = latency.max(tick.elapsed().as_nanos());
                }
                Step::Sealed => break,
                _ => panic!("pending data missing"),
            }
        }
        assert_eq!(synced, if mode == "text" { 17 } else { 1 });
        assert_eq!(c.pending().unwrap(), Pending::default());
        disk = fs::read_dir(r.directory())
            .unwrap()
            .map(|f| f.unwrap().metadata().unwrap().len())
            .sum::<u64>();
        assert!(disk <= reserve.disk as u64);
    }
    drop(session);
    assert_eq!(budget.usage(), Usage::default());
    println!(
        "B3-LOAD blocks={blocks} peak_payload={peak} reserved={} disk={disk} batch_syncs={synced} max_write_ns={latency} first_confirm_ns={confirmation} elapsed_ns={} residual={}",
        reserve.memory,
        start.elapsed().as_nanos(),
        budget.usage().memory
    );
    #[cfg(windows)]
    if std::env::var_os("FABRIC_B3_MODE").is_some() {
        use std::io::{Read, Write};
        std::io::stdout().flush().unwrap();
        let mut ack = [0];
        std::io::stdin().read_exact(&mut ack).unwrap();
        assert_eq!(ack, [1]);
    }
}
