//! A marker from the descendant precedes the inventory and sample.

use super::*;
use crate::execution::private::tests::fixture;
use std::num::NonZeroU64;
use std::time::Duration;

#[tokio::test]
async fn c1_1c_limit_scope() {
    tokio::time::timeout(Duration::from_secs(30), async {
        let value = NonZeroU64::new(128 << 20).expect("positive");
        let mut command = fixture();
        assert!(apply(&mut command, Limit::EnforceRss(value), Coverage::Tree).is_err());
        assert!(apply(&mut command, Limit::MonitorRss(value), Coverage::Pipeline).is_err());
        assert!(supports(Limit::ObserveRss, Coverage::Tree));
        assert!(!supports(Limit::EnforceCpuMs(value), Coverage::Tree));
        let child = command.args(["tree=1", "hang"]).spawn().expect("fixture");
        let mut lines = child.lines().expect("single reader");
        let marker = lines.next().await.expect("descendant").expect("read");
        assert!(marker.text.starts_with("PID 1 "));
        assert_eq!(child.processes().await.expect("tree").len(), 2);
        let observed = sample(&child).await.expect("sample").expect("complete tree");
        assert_eq!(observed.tree_id, child.tree_id());
        assert!(observed.rss_bytes > 0 && observed.sampled_at > 0);
        child.stop(Some(Duration::ZERO)).await.expect("cleanup");
        assert!(sample(&child).await.expect("empty inventory").is_none());
    })
    .await
    .expect("missing tree observation");
}
