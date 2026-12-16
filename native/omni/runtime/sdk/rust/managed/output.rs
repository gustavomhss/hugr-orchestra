//! Resume only the selected execution, stream and view.
use super::*;

/// A confirmed execution or terminal. Never inferred from a session name.
pub enum Source<'a> {
    /// Standard output of a command, final pipeline stage, or service.
    Stdout {
        /// Original target identifier.
        target: &'a str,
        /// Attempt identifier from the observation.
        execution: &'a str,
    },
    /// Standard error of this particular stage, command, or service.
    Stderr {
        /// Original target identifier.
        target: &'a str,
        /// Attempt identifier from the observation.
        execution: &'a str,
    },
    /// The single merged stream of this terminal.
    Terminal(&'a Terminal),
}

impl Origin {
    /// Read from one stream. Pass the prior consumed block's position to resume.
    pub async fn output(
        &self,
        source: Source<'_>,
        lines: bool,
        after: Option<&[u8]>,
    ) -> Result<crate::child::Cursor, Error> {
        let op = {
            let submit = |kind, selector, stream| {
                let subject = c::StateSubject {
                    struct_size: size_of::<c::StateSubject>() as u32,
                    kind,
                    selector,
                };
                let after = after.map(bytes);
                let options = c::OutputOptions {
                    struct_size: size_of::<c::OutputOptions>() as u32,
                    view: if lines { c::VIEW_LINES } else { c::VIEW_CHUNKS },
                };
                self.send(
                    self.handle.context.api.output_open_start,
                    &c::OutputQuery {
                        struct_size: size_of::<c::OutputQuery>() as u32,
                        stream,
                        subject: &subject,
                        after: optional(&after),
                        options: &options,
                    },
                )
            };
            match source {
                Source::Stdout { target, execution } | Source::Stderr { target, execution } => {
                    let key = c::ExecutionKey {
                        target_id: text(target),
                        execution_id: text(execution),
                    };
                    let stream = if matches!(source, Source::Stdout { .. }) {
                        c::STREAM_STDOUT
                    } else {
                        c::STREAM_STDERR
                    };
                    submit(c::SUBJECT_EXECUTION, ptr::from_ref(&key).cast(), stream)?
                }
                Source::Terminal(terminal) => {
                    let key = terminal.key();
                    submit(c::SUBJECT_TERMINAL, ptr::from_ref(&key).cast(), c::STREAM_PTY)?
                }
            }
        };
        let receipt = op.await?;
        let view = receipt.checked(c::KIND_CURSOR)?;
        if view.resource_kind != c::RESOURCE_CURSOR {
            return Err(INVALID);
        }
        Ok(crate::child::Cursor {
            context: self.handle.context.clone(),
            id: receipt.claim(c::RESOURCE_CURSOR)?,
            managed: true,
        })
    }
}
