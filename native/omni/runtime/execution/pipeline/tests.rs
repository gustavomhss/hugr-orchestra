//! Cross-platform CI scenarios use fixture bytes and native outcomes as the oracle.

use super::*;
use crate::execution::private::tests::fixture;
use hugr_fabric::PtySize;
use tokio::time::timeout;

fn program(words: &[&str]) -> Command {
    let mut command = fixture();
    command.args(words);
    command
}

async fn run(pipeline: Pipeline) -> Report {
    timeout(Duration::from_secs(30), pipeline.run())
        .await
        .expect("pipeline stalled")
        .expect("valid chain")
}

#[tokio::test]
async fn c1_1f_pipe_edges() {
    let data: Vec<_> = (0u8..=255).cycle().take((2 << 20) + 1).collect();
    let mut chain = Pipeline::new((0..3).map(|_| program(&["cat"])).collect());
    chain.max_output_bytes = data.len();
    chain.input = Some(data.clone());
    let result = run(chain).await;
    assert_eq!(result.result, Outcome::Success);
    assert!(result.cleanup);
    let capture = result.output.expect("final stdout");
    assert!(capture.complete);
    assert_eq!(capture.data, data);
    for stage in result.stages {
        assert!(stage.diagnostic.data.is_empty());
        assert_eq!(stage.facts.root.expect("root").code, Some(0));
    }
}

#[tokio::test]
async fn c1_1g_pipeline_p7() {
    let commands = vec![
        program(&["out=report"]),
        program(&["cat", "err=filter", "exit=2"]),
        program(&["cat"]),
    ];
    let result = run(Pipeline::new(commands)).await;
    assert_eq!(result.result, Outcome::Failure);
    let codes: Vec<_> = result
        .stages
        .iter()
        .map(|stage| stage.facts.root.as_ref().and_then(|exit| exit.code))
        .collect();
    assert_eq!(codes, [Some(0), Some(2), Some(0)]);
    assert_eq!(result.stages[1].diagnostic.data, b"filter");
    assert_eq!(result.output.expect("report").data, b"report");
    assert!(result.cleanup);
}

#[tokio::test]
async fn every_partial_launch_closes_untransferred_ends() {
    for missing in 0..3 {
        let mut commands: Vec<_> = (0..3).map(|_| program(&["cat"])).collect();
        commands[missing] = Command::new("fabric-nonexistent-stage-ab017");
        let result = run(Pipeline::new(commands)).await;
        assert!(result.cleanup);
        assert_eq!(result.result, Outcome::Failure);
        assert!(result.stages[missing].facts.start_failure.is_some());
        for stage in &result.stages[..missing] {
            assert_eq!(stage.facts.creation, Creation::Prevented);
        }
        for stage in &result.stages[missing + 1..] {
            assert_eq!(stage.facts.creation, Creation::Started);
        }
    }
}

#[tokio::test]
async fn group_limits_and_preflight_apply_before_any_later_effect() {
    let cancelled = Pipeline::new(vec![program(&["hang"]), program(&["cat"])]);
    cancelled.cancel.cancel();
    let result = run(cancelled).await;
    assert_eq!(result.result, Outcome::Cancelled);
    assert!(
        result.cleanup
            && result
                .stages
                .iter()
                .all(|stage| stage.facts.creation == Creation::Prevented)
    );

    let mut limited = Pipeline::new(vec![program(&["out=abcdef"]), program(&["cat"])]);
    limited.max_output_bytes = 2;
    let result = run(limited).await;
    assert_eq!(result.result, Outcome::OutputLimit);
    assert_eq!(result.output.expect("prefix").data, b"ab");
    assert!(result.cleanup);

    let mut expired = Pipeline::new(vec![program(&["hang"])]);
    expired.timeout = Some(Duration::ZERO);
    assert_eq!(run(expired).await.result, Outcome::Timeout);
    let mut bad = fixture();
    bad.pty(PtySize::default());
    assert!(matches!(
        Pipeline::new(vec![bad, fixture()]).run().await,
        Err(Invalid::Options(0))
    ));
}

#[tokio::test]
async fn early_consumer_exit_never_invents_success_for_the_producer() {
    let result = run(Pipeline::new(vec![
        program(&["bytes=stdout:16777216"]),
        program(&["exit=0"]),
    ]))
    .await;
    let producer = result.stages[0].facts.root.as_ref().expect("producer");
    assert_eq!(result.result == Outcome::Success, producer.success());
    assert_eq!(result.stages[1].facts.root.as_ref().expect("consumer").code, Some(0));
    assert!(result.cleanup);
}

#[tokio::test]
async fn owner_cancellation_during_handoff_prevents_the_first_send() {
    let mut positions = Vec::new();
    let mut launches = Vec::new();
    for position in 0..2 {
        let mut owner = Custody::new(Stage {
            owner: 1,
            obligation: 1,
            position,
        });
        launches.push(owner.begin().expect("owner launch"));
        positions.push(owner);
    }
    positions[0].cancel();
    let pipeline = Pipeline::new(vec![program(&["hang"]), program(&["cat"])]);
    let report = timeout(Duration::from_secs(30), pipeline.run_managed(launches))
        .await
        .expect("cancelled launch")
        .expect("accepted");
    assert_eq!(report.result, Outcome::Cancelled);
    assert!(report.cleanup && positions.iter().all(|p| p.snapshot().creation == Creation::Prevented));
}

#[tokio::test]
async fn native_forwarding_does_not_recapture_or_truncate_stdout() {
    use std::io::Read;
    let (mut reader, writer) = std::io::pipe().expect("pipe");
    let mut pipeline = Pipeline::new(vec![program(&["bytes=stdout:2097152"]), program(&["cat"])]);
    pipeline.max_output_bytes = 0;
    let drain = tokio::task::spawn_blocking(move || {
        let mut bytes = Vec::new();
        reader.read_to_end(&mut bytes).expect("stdout");
        bytes
    });
    timeout(Duration::from_secs(30), async {
        let report = pipeline.run_streaming(writer).await.expect("report");
        assert!(report.output.is_none());
        assert!(report.cleanup);
        assert_eq!(report.result, Outcome::Success);
        assert_eq!(drain.await.expect("reader").len(), 2 << 20);
    })
    .await
    .expect("forwarding stalled");
}

#[tokio::test]
async fn managed_command_bounds_each_stream_and_interrupts_on_stderr_overflow() {
    for limit in [0, 2] {
        let mut command = Pipeline::new(vec![program(&["err=abc", "hang"])]);
        command.command_capture();
        command.max_output_bytes = limit;
        command.grace = Duration::ZERO;
        let report = run(command).await;
        assert_eq!(report.result, Outcome::OutputLimit);
        assert!(report.cleanup);
        let stderr = &report.stages[0].diagnostic;
        assert_eq!(stderr.data, &b"abc"[..limit]);
        assert_eq!(stderr.dropped, (3 - limit) as u64);
        assert!(!stderr.complete);
    }

    let mut command = Pipeline::new(vec![program(&["out=xy", "err=ab"])]);
    command.command_capture();
    command.max_output_bytes = 2;
    let report = run(command).await;
    assert_eq!(report.result, Outcome::Success);
    assert_eq!(report.output.expect("stdout").data, b"xy");
    assert_eq!(report.stages[0].diagnostic.data, b"ab");
    assert!(report.cleanup);
}

#[tokio::test]
async fn pipeline_diagnostic_tail_never_triggers_the_command_capture_limit() {
    let mut pipeline = Pipeline::new(vec![program(&["bytes=stderr:65537"])]);
    pipeline.max_output_bytes = 0;
    let report = run(pipeline).await;
    assert_eq!(report.result, Outcome::Success);
    assert!(report.cleanup);
    let stderr = &report.stages[0].diagnostic;
    assert_eq!(stderr.data.len(), 65536);
    assert_eq!(stderr.dropped, 1);
}
