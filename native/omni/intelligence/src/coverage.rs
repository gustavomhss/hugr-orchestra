//! A count never crosses stream boundaries or treats unknown loss as zero.
use std::ops::Range;

/// Size of the union of two half-open intervals from the same stream.
/// The stream key includes the source, execution and channel. An unknown extent,
/// invalid interval or mismatched stream has no common count.
pub fn covered<K: Eq>(left: (&K, Option<Range<u64>>), right: (&K, Option<Range<u64>>)) -> Option<u64> {
    let (a, b) = (left.1?, right.1?);
    if left.0 != right.0 || a.start > a.end || b.start > b.end {
        return None;
    }
    let (a, b) = if a.start <= b.start { (a, b) } else { (b, a) };
    Some((a.end - a.start) + b.end.saturating_sub(a.end.max(b.start)))
}
