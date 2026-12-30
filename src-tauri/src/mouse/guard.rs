// The helper owns the cursor backup. A timeout must close our pipe, never
// kill the process that is responsible for restoring the user's pointer.
use std::{
    io::{self, Read, Write},
    process::{Child, ChildStdin},
    sync::mpsc::{self, Receiver},
    thread,
    time::Duration,
};

pub(super) struct Guard {
    input: ChildStdin,
    stopped: Receiver<bool>,
}

impl Guard {
    pub(super) fn start(mut child: Child, timeout: Duration) -> io::Result<Self> {
        let mut input = child.stdin.take().ok_or(io::ErrorKind::BrokenPipe)?;
        let mut output = child.stdout.take().ok_or(io::ErrorKind::BrokenPipe)?;
        let (confirm, ready) = mpsc::channel();
        let (finish, stopped) = mpsc::channel();
        // This thread alone may block on helper I/O. It also reaps the
        // child on a late acknowledgement, failed start or slow shutdown.
        thread::Builder::new()
            .name("cursor-guard".into())
            .spawn(move || {
                let mut ack = [0];
                let accepted = output.read_exact(&mut ack).is_ok() && ack == [1];
                let _ = confirm.send(accepted);
                drop(output);
                let _ = finish.send(child.wait().is_ok_and(|status| status.success()));
            })?;
        input.write_all(&[1])?;
        match ready.recv_timeout(timeout) {
            Ok(true) => Ok(Self { input, stopped }),
            Err(mpsc::RecvTimeoutError::Timeout) => Err(io::ErrorKind::TimedOut.into()),
            _ => Err(io::Error::other("Could not activate round cursor")),
        }
    }

    pub(super) fn stop(self, timeout: Duration) -> bool {
        drop(self.input);
        self.stopped.recv_timeout(timeout) == Ok(true)
    }
}

#[cfg(all(unix, test))]
mod tests {
    use super::*;
    use std::process::{Command, Stdio};

    fn child(script: &str) -> Child {
        Command::new("/bin/sh")
            .args(["-c", script])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .unwrap()
    }

    #[test]
    fn acknowledgements_eof_and_restore_failures() {
        let timeout = Duration::from_secs(10);
        for code in [0, 1] {
            let script = format!(r"head -c 1; cat >/dev/null; exit {code}");
            let guard = Guard::start(child(&script), timeout).unwrap();
            assert_eq!(guard.stop(timeout), code == 0);
        }
        assert!(Guard::start(child(r"printf '\002'; cat >/dev/null"), timeout).is_err());
    }

    #[test]
    fn missing_ack_times_out_and_closes_the_pipe() {
        // The test helper can exit only on EOF. Waiting for it before
        // closing the input would deadlock both ends.
        let result = Guard::start(child("cat >/dev/null"), Duration::from_millis(30));
        assert!(matches!(result, Err(e) if e.kind() == io::ErrorKind::TimedOut));
    }
}
