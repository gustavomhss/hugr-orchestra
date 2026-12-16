use super::*;
#[test]
fn controlled_report_on_local_volume() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../docs/evidence/qualification-2026-12-03/runs/27685c8a/full-qa/negative/report.md");
    let start = Instant::now();
    let markdown = fs::read_to_string(&path).unwrap();
    let original = start.elapsed().as_nanos();
    assert!(markdown.contains("**FAIL**") && markdown.contains("27685c8a"));
    // Controlled producer. The supervised rustdoc conversion is a separate B5 journey.
    let start = Instant::now();
    let html = format!(
        "<pre>{}</pre>",
        markdown.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
    );
    fs::write(&area.source, html.as_bytes()).unwrap();
    let meta = artifact("report", html.as_bytes());
    let produced = start.elapsed().as_nanos();
    let v = version(&meta, "105");
    let a = Auth::new();
    let mut usage = Usage::default();
    let start = Instant::now();
    let preserved = d.preserve(v, source(v, &area.source), copy(), &a, &mut usage).unwrap();
    let preserve = start.elapsed().as_nanos();
    assert_eq!((usage.read, usage.staged), (meta.bytes, meta.bytes));
    let start = Instant::now();
    let batch = target
        .prepare(&[output(&preserved, "report.html")], &a, &mut usage)
        .unwrap();
    let prepare = start.elapsed().as_nanos();
    assert_eq!((usage.read, usage.staged), (meta.bytes, meta.bytes));
    let space = budget.usage().disk;
    assert_eq!(space as u64, 2 * meta.bytes);
    let start = Instant::now();
    let mut publish = 0;
    let result = batch.publish(&a, |_, effect| {
        publish = start.elapsed().as_nanos();
        effect == Effect::Published
    });
    let cleanup = start.elapsed().as_nanos() - publish;
    assert_eq!((result.effects, result.pending), (vec![Effect::Published], 0));
    assert_eq!(fs::read(area.public.join("report.html")).unwrap(), html.as_bytes());
    assert_eq!(budget.usage().disk as u64, meta.bytes);
    assert_eq!(fs::read_to_string(&path).unwrap(), markdown);
    drop(preserved);
    assert_eq!(area.count(), 0);
    assert_eq!(budget.usage(), Caps::default());
    println!(
        "B4-LOAD original_ns={original} producer_ns={produced} preserve_ns={preserve} prepare_ns={prepare} publication_ns={publish} cleanup_ns={cleanup} version_bytes={} read_per_copy={} written_per_copy={} disk={space} residual={}",
        meta.bytes,
        usage.read,
        usage.staged,
        budget.usage().disk
    );
    #[cfg(windows)]
    if std::env::var_os("FABRIC_B4_SAMPLE").is_some() {
        use std::io::{Read, Write};
        std::io::stdout().flush().unwrap();
        let mut ack = [0];
        std::io::stdin().read_exact(&mut ack).unwrap();
        assert_eq!(ack, [1]);
    }
}
