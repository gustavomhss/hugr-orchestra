//! Streaming prefix matcher. No temporary concatenations, rescans or pattern-dependent read buffering.

use std::sync::Arc;
use std::sync::atomic::{AtomicU8, Ordering};

use hugr_fabric::CancellationToken;

const FOUND: u8 = 1;
const ABSENT: u8 = 2;

/// Empty, oversized, repeated or late registration.
#[derive(Debug, Clone, Copy)]
pub struct InvalidMarker;

/// A receipt for exactly one pattern on one source of one attempt.
#[derive(Debug, Clone, Default)]
pub struct Marker {
    status: Arc<AtomicU8>,
    resolved: CancellationToken,
}

impl Marker {
    /// None before a decision or if the observation was incomplete.
    pub fn observed(&self) -> Option<bool> {
        match self.status.load(Ordering::Acquire) {
            FOUND => Some(true),
            ABSENT => Some(false),
            _ => None,
        }
    }

    /// Wait without polling. A lost read never becomes negative evidence.
    pub async fn wait(&self) -> Option<bool> {
        self.resolved.cancelled().await;
        self.observed()
    }
}

#[derive(Debug)]
pub(super) struct Search {
    pattern: Vec<u8>,
    fallback: Vec<usize>,
    matched: usize,
    result: Marker,
}

impl Search {
    pub(super) fn new(pattern: &[u8]) -> Result<(Self, Marker), InvalidMarker> {
        if pattern.is_empty() || pattern.len() > 64 << 10 {
            return Err(InvalidMarker);
        }
        let mut fallback = vec![0; pattern.len()];
        for i in 1..pattern.len() {
            let mut j = fallback[i - 1];
            while j > 0 && pattern[i] != pattern[j] {
                j = fallback[j - 1];
            }
            fallback[i] = j + usize::from(pattern[i] == pattern[j]);
        }
        let result = Marker::default();
        Ok((
            Self {
                pattern: pattern.to_vec(),
                fallback,
                matched: 0,
                result: result.clone(),
            },
            result,
        ))
    }

    pub(super) fn accept(&mut self, bytes: &[u8]) {
        if self.matched == self.pattern.len() {
            return;
        }
        for &byte in bytes {
            while self.matched > 0 && self.pattern[self.matched] != byte {
                self.matched = self.fallback[self.matched - 1];
            }
            if self.pattern[self.matched] == byte {
                self.matched += 1;
                if self.matched == self.pattern.len() {
                    self.result.status.store(FOUND, Ordering::Release);
                    self.result.resolved.cancel();
                    break;
                }
            }
        }
    }

    pub(super) fn end(self, intact: bool) {
        if intact && self.matched != self.pattern.len() {
            self.result.status.store(ABSENT, Ordering::Release);
        }
        self.result.resolved.cancel();
    }
}
