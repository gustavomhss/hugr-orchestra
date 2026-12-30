//! Reader-cache handoff, resource release, concurrency and failure controls on real threads and pipes.

use std::fs::File;
use std::io::{Read, Write};
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use super::{Cache, IDLE, Job};
use crate::error::ErrorCode;
use crate::io::Pipe;

const LIMIT: Duration = Duration::from_secs(20);

/// Owns a separate cache, so concurrent output tests cannot consume its idle workers.
struct Pool {
    cache: Arc<Cache>,
    workers: Vec<JoinHandle<()>>,
    exited: mpsc::Sender<()>,
    exits: mpsc::Receiver<()>,
    retired: usize,
}

impl Pool {
    fn new() -> Pool {
        let (exited, exits) = mpsc::channel();
        Pool {
            cache: Arc::new(Cache::new()),
            workers: Vec::new(),
            exited,
            exits,
            retired: 0,
        }
    }

    fn submit(&mut self, job: impl FnOnce() + Send + 'static) {
        let dispatcher = Arc::clone(&self.cache);
        let worker = Arc::clone(&self.cache);
        let exited = self.exited.clone();
        dispatcher
            .dispatch(Box::new(job), |job| {
                self.workers.push(thread::Builder::new().spawn(move || {
                    worker.work(job);
                    let _ = exited.send(());
                })?);
                Ok(())
            })
            .unwrap();
    }

    fn idle(&self, count: usize) {
        let (idle, _) = self
            .cache
            .changed
            .wait_timeout_while(self.cache.lock(), LIMIT, |idle| idle.len() < count)
            .unwrap();
        assert_eq!(idle.len(), count, "readers did not become idle within the bound");
    }

    fn retired(&mut self, count: usize) {
        for _ in 0..count {
            self.exits.recv_timeout(LIMIT).expect("reader did not retire");
            self.retired += 1;
        }
    }

    fn close(&self) {
        // Tests dispose their own cache. A foreign PID also prevents an in-flight job from returning
        // to it on a failing test; production's static cache has no shutdown path or extra Drop lock.
        self.cache
            .home
            .store(std::process::id().wrapping_add(1).max(1), Ordering::Release);
        self.cache.lock().clear();
    }

    fn finish(mut self) {
        assert_eq!(self.cache.lock().len() + self.retired, self.workers.len());
        self.close();
        self.retired(self.workers.len() - self.retired);
        for worker in self.workers.drain(..) {
            worker.join().expect("reader panicked");
        }
    }
}

impl Drop for Pool {
    fn drop(&mut self) {
        self.close();
    }
}

#[test]
fn repeated_handoff_reuses_the_thread_and_releases_file_and_capture_before_idle() {
    let mut pool = Pool::new();
    let mut first = None;
    for byte in 0..8 {
        let (source, mut writer) = std::io::pipe().unwrap();
        let mut source = File::from(Pipe::from(source));
        let capture = Arc::new(());
        let released = Arc::downgrade(&capture);
        let (sent, received) = mpsc::channel();
        pool.submit(move || {
            let _capture = capture;
            let mut data = [0];
            source.read_exact(&mut data).unwrap();
            sent.send((thread::current().id(), data[0])).unwrap();
        });
        writer.write_all(&[byte]).unwrap();
        let (worker, observed) = received.recv_timeout(LIMIT).unwrap();
        assert_eq!(observed, byte);
        assert_eq!(*first.get_or_insert(worker), worker, "idle reader was not reused");
        pool.idle(1);
        assert!(
            released.upgrade().is_none(),
            "the idle worker retained its previous capture"
        );
        assert_eq!(writer.write(b"x").unwrap_err().kind(), std::io::ErrorKind::BrokenPipe);
    }
    assert_eq!(pool.workers.len(), 1);
    pool.finish();
}

#[test]
fn occupied_readers_do_not_queue_new_pipes_and_only_two_idle_workers_remain() {
    let mut pool = Pool::new();
    let (started, starts) = mpsc::channel();
    let mut release = Vec::new();
    let mut identities = std::collections::HashSet::new();
    for _ in 0..3 {
        let (done, wait) = mpsc::channel();
        let started = started.clone();
        pool.submit(move || {
            started.send(thread::current().id()).unwrap();
            wait.recv_timeout(LIMIT).unwrap();
        });
        release.push(done);
        identities.insert(starts.recv_timeout(LIMIT).expect("a busy reader delayed a new pipe"));
    }
    assert_eq!(identities.len(), 3);
    assert_eq!(pool.workers.len(), 3);
    for done in release {
        done.send(()).unwrap();
    }
    pool.idle(IDLE);
    pool.retired(1);
    pool.finish();
}

#[test]
fn a_disconnected_idle_channel_returns_the_job_to_creation_once() {
    let cache = Cache::new();
    let (idle, gone) = mpsc::sync_channel(1);
    drop(gone);
    cache.lock().push(idle);
    let calls = Arc::new(AtomicUsize::new(0));
    let observed = Arc::clone(&calls);
    let mut created = 0;
    cache
        .dispatch(
            Box::new(move || {
                calls.fetch_add(1, Ordering::SeqCst);
            }),
            |job| {
                created += 1;
                job();
                Ok(())
            },
        )
        .unwrap();
    assert_eq!(created, 1);
    assert_eq!(observed.load(Ordering::SeqCst), 1);
    assert!(cache.lock().is_empty());
}

#[test]
fn a_full_stale_channel_keeps_both_jobs_and_falls_back_without_waiting() {
    let cache = Arc::new(Cache::new());
    let (idle, occupied) = mpsc::sync_channel::<Job>(1);
    let old = Arc::new(AtomicUsize::new(0));
    let observed = Arc::clone(&old);
    assert!(
        idle.try_send(Box::new(move || {
            old.fetch_add(1, Ordering::SeqCst);
        }))
        .is_ok()
    );
    cache.lock().push(idle);
    let (done, completed) = mpsc::channel();
    let dispatch = Arc::clone(&cache);
    let caller = thread::spawn(move || {
        dispatch
            .dispatch(Box::new(move || done.send(()).unwrap()), |job| {
                job();
                Ok(())
            })
            .unwrap();
    });
    completed
        .recv_timeout(LIMIT)
        .expect("the new job waited behind the occupied channel");
    assert_eq!(observed.load(Ordering::SeqCst), 0);
    occupied.try_recv().unwrap()();
    caller.join().unwrap();
    assert_eq!(observed.load(Ordering::SeqCst), 1);
    assert!(cache.lock().is_empty());
}

#[test]
fn creation_failure_releases_the_new_pipe_and_keeps_an_existing_reader_independent() {
    let mut pool = Pool::new();
    let (source, mut writer) = std::io::pipe().unwrap();
    let mut source = File::from(Pipe::from(source));
    let (started, starts) = mpsc::channel();
    let (done, completed) = mpsc::channel();
    pool.submit(move || {
        started.send(()).unwrap();
        let mut data = [0];
        source.read_exact(&mut data).unwrap();
        done.send(data[0]).unwrap();
    });
    starts.recv_timeout(LIMIT).unwrap();
    let (failed, mut failed_writer) = std::io::pipe().unwrap();
    let failed = File::from(Pipe::from(failed));
    let capture = Arc::new(());
    let released = Arc::downgrade(&capture);
    let error = pool
        .cache
        .dispatch(
            Box::new(move || {
                let _owned = (capture, failed);
                panic!("a failed thread creation ran its job");
            }),
            |_job| Err(std::io::Error::other("injected thread creation failure")),
        )
        .unwrap_err();
    assert_eq!(error.code(), ErrorCode::Io);
    assert!(released.upgrade().is_none());
    assert_eq!(
        failed_writer.write(b"x").unwrap_err().kind(),
        std::io::ErrorKind::BrokenPipe
    );
    writer.write_all(b"a").unwrap();
    assert_eq!(completed.recv_timeout(LIMIT).unwrap(), b'a');
    pool.idle(1);
    pool.finish();
}

#[test]
fn a_foreign_pid_is_refused_before_an_inherited_mutex_or_channel_is_touched() {
    let cache = Arc::new(Cache::new());
    cache
        .home
        .store(std::process::id().wrapping_add(1).max(1), Ordering::Release);
    let locked = cache.lock();
    let inherited = Arc::clone(&cache);
    let (done, completed) = mpsc::channel();
    let refused = thread::spawn(move || {
        let result = inherited.dispatch(Box::new(|| panic!("a foreign job ran")), |_| {
            panic!("a foreign process attempted to start a reader")
        });
        done.send(result.map_err(|error| error.code())).unwrap();
    });
    assert_eq!(completed.recv_timeout(LIMIT).unwrap(), Err(ErrorCode::Io));
    drop(locked);
    refused.join().unwrap();
}
