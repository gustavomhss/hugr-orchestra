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
