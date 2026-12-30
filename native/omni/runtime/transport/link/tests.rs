//! VINC1 checks the exact target before any read and rejects stale association.

use super::*;
use tokio::io::duplex;

#[tokio::test]
async fn c1_3d_bound_channel() -> Result<(), Error> {
    let target = Reference {
        origin: "local".into(),
        key: "B3".into(),
    };
    let (mut server, client) = duplex(128);
    let (server_result, client_result) = tokio::join!(
        wire::negotiate(&mut server, &target, 7),
        Client::connect(client, &target, 7)
    );
    server_result?;
    drop(client_result?);
    let (mut server, client) = duplex(128);
    let serve = async {
        let result = wire::negotiate(&mut server, &target, 8).await;
        drop(server);
        result
    };
    let (server_result, client_result) = tokio::join!(serve, Client::connect(client, &target, 7));
    assert!(server_result.is_err());
    assert!(client_result.is_err());
    Ok(())
}

#[tokio::test]
async fn control_does_not_accept_a_data_hello_or_wrong_cursor() -> Result<(), Error> {
    let target = Reference {
        origin: "local".into(),
        key: "B3".into(),
    };
    for cursor in [None, Some((1, 0)), Some((0, 1)), Some((0, 0))] {
        let (mut server, client) = duplex(128);
        let accept = async {
            let result = match cursor {
                None => wire::negotiate(&mut server, &target, 1).await,
                Some((position, offset)) => {
                    wire::negotiate_data(&mut server, &target, 1, position, offset, false).await
                }
            };
            drop(server);
            result
        };
        let (server, client) = tokio::join!(accept, connect_data(client, &target, 1, 0, 0));
        if cursor == Some((0, 0)) {
            server?;
            drop(client?);
        } else {
            assert!(matches!(server, Err(Error::Incompatible)));
            assert!(client.is_err());
        }
    }
    Ok(())
}

#[tokio::test]
async fn control_separates_liveness_decision_and_exit() -> Result<(), Error> {
    use crate::execution::pipeline::Outcome;
    use crate::owner::{Receipt, Report, Status};
    let target = Reference {
        origin: "local".into(),
        key: "R".into(),
    };
    let (mut server, client) = duplex(128);
    let (accepted, connected) = tokio::join!(
        wire::negotiate(&mut server, &target, 7),
        Client::connect(client, &target, 7)
    );
    accepted?;
    let mut client = connected?;
    let mut report = Report::receipt_only(Receipt {
        obligation: 4,
        owner: 1,
        status: Status::Outstanding,
    });
    report.started = true;
    report.start_known = true;
    report.live = true;
    wire::send_report(&mut server, Some(&report)).await?;
    let running = client.lookup().await?.ok_or(Error::Unavailable)?;
    assert!(running.started && running.live);
    assert_eq!(running.outcome, Outcome::Unknown);

    report.live = false;
    report.outcome = Outcome::OutputLimit;
    report.exit_code = Some(0);
    report.receipt.status = Status::Cleaned;
    wire::send_report(&mut server, Some(&report)).await?;
    let final_report = client.lookup().await?.ok_or(Error::Unavailable)?;
    assert!(final_report.started && !final_report.live && !final_report.output_available);
    assert_eq!(final_report.exit_code, Some(0));
    assert_eq!(final_report.outcome, Outcome::OutputLimit);

    report.live = true;
    wire::send_report(&mut server, Some(&report)).await?;
    assert!(matches!(client.lookup().await, Err(Error::Incompatible)));
    Ok(())
}
