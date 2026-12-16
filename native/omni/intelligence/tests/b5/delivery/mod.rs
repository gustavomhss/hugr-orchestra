//! Reference conversion supplied by CI. Host is the B4 in-memory origin.
use super::*;

#[test]
fn historical_bytes_and_reconnect_after_edit() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let depot = area.depot(&budget);
    let target = depot.target(&area.public, true).unwrap();
    let a = Auth::new();
    let html =
        std::env::var_os("FABRIC_B5_HTML").map_or_else(|| b"<p>FAIL 27685c8a</p>".to_vec(), |p| fs::read(p).unwrap());
    let text = std::str::from_utf8(&html).unwrap();
    assert!(text.contains("FAIL") && text.contains("27685c8a"));
    let meta = artifact("qa", &html);
    let old = version(&meta, "104");
    let mut usage = Usage::default();
    fs::write(&area.source, &html).unwrap();
    let start = Instant::now();
    let kept = depot
        .preserve(old, source(old, &area.source), copy(), &a, &mut usage)
        .unwrap();
    let preserve = start.elapsed().as_nanos();
    fs::write(&area.source, b"replacement").unwrap();
    assert_eq!(read(&kept, &a).unwrap(), html);
    let dest = area.public.join("qa.html");
    let host = Host::default();
    let occupied = Request { key: "occupied", ..REQ };
    fs::write(&dest, b"owner").unwrap();
    assert_eq!(
        submit(&host, occupied, Some(&target), &["qa.html"], |_| panic!()).unwrap(),
        Answer::NotStarted(Refusal::DestinationConflict)
    );
    assert_eq!(host.counts(), (0, 0, 0));
    assert_eq!(fs::read(&dest).unwrap(), b"owner");
    fs::remove_file(&dest).unwrap();
    host.disconnect.set(2);
    let start = Instant::now();
    let answer = submit(&host, REQ, Some(&target), &["qa.html"], |t| {
        host.starts.set(host.starts.get() + 1);
        fs::write(&area.source, &html).unwrap();
        let new = stable(&depot, version(&meta, "105"), &area.source);
        let batch = t.prepare(&[output(&new, "qa.html")], &a, &mut usage).unwrap();
        assert_eq!(budget.usage().disk as u64, 2 * meta.bytes);
        let delivery = batch.publish(&a, |_, effect| {
            assert_eq!(effect, Effect::Published);
            assert_eq!(fs::read(&dest).unwrap(), html);
            assert_eq!(host.recover(REQ.key), Ok(Answer::Pending));
            true
        });
        host.links.set(host.links.get() + delivery.attempts);
        Report::from_delivery("105".into(), Some(0), None, delivery)
    });
    let elapsed = start.elapsed().as_nanos();
    assert_eq!(answer, Err(Failure::Unavailable));
    assert_eq!(host.counts(), (1, 1, 1));
    fs::write(&dest, b"edited").unwrap();
    host.disconnect.set(0);
    let expected = host.recover(REQ.key).unwrap();
    assert!(matches!(&expected,Answer::Attempt(r) if r.success()==Some(true) && r.tool_work.is_none()));
    let before = (host.counts(), a.calls.get(), budget.usage());
    for _ in 0..2 {
        assert_eq!(
            submit(&host, REQ, Some(&target), &["qa.html"], |_| panic!()).unwrap(),
            expected
        );
    }
    assert_eq!(
        submit(
            &host,
            Request {
                intent: "different",
                ..REQ
            },
            Some(&target),
            &["qa.html"],
            |_| panic!()
        ),
        Err(Failure::Conflict)
    );
    assert_eq!(before, (host.counts(), a.calls.get(), budget.usage()));
    assert_eq!(fs::read(&dest).unwrap(), b"edited");
    assert_eq!(read(&kept, &a).unwrap(), html);
    drop(kept);
    assert_eq!(budget.usage(), Caps::default());
    assert_eq!(area.count(), 0);
    println!(
        "B5-HTML controlled_origin bytes={} sha={} preserve_ns={preserve} submit_ns={elapsed} links=1",
        meta.bytes, meta.sha256
    );
}
