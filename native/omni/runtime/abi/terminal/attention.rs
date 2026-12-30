//! A write receipt does not resolve a pending application decision.
use super::*;

impl Inputs {
    pub(crate) fn optional_text(&self, p: *const c::Bytes) -> Call<Option<String>> {
        (!p.is_null()).then(|| self.text(self.fixed(p)?)).transpose()
    }
}

pub(crate) unsafe extern "C" fn notice(
    ctx: u64,
    tag: u64,
    id: u64,
    p: *const c::AttentionNotice,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: caller lends the full notice and any nested strings through return.
        let i = unsafe { Inputs::new() };
        let spec = i.prefix(p)?;
        let key = i.fixed(spec.key)?;
        let subject = i.terminal(key.terminal)?;
        let pending = match spec.event {
            c::ATTENTION_EVENT_OPEN => true,
            c::ATTENTION_EVENT_RESOLVED => false,
            _ => return Err(BAD),
        };
        let notice = Notice {
            id: i.text(key.notice_id)?,
            item: i.optional_text(spec.item_id)?,
            prompt: i.optional_text(spec.prompt)?,
            decision: i.optional_text(spec.decision)?,
            pending,
        };
        if notice.id.is_empty() || pending && notice.decision.is_some() {
            return Err(BAD);
        }
        let action = if pending {
            c::ACTION_OPEN_ATTENTION
        } else {
            c::ACTION_RESOLVE_ATTENTION
        };
        start(ctx, tag, op, |_| async move {
            let Ok(mut state) = link.host.state.lock() else {
                return denied();
            };
            if link.actions(&state, &subject) & action == 0 {
                return denied();
            }
            let Some(device) = state.terminals.values_mut().find(|d| d.subject == subject) else {
                return Reply::stale();
            };
            if pending {
                if let Some(prior) = &device.notice
                    && prior.id == notice.id
                {
                    if prior.item != notice.item || prior.prompt != notice.prompt {
                        return Reply::stale();
                    }
                    return Reply::attention(&subject, prior);
                }
                if device.keyboard.request(notice.id.clone()).is_err() {
                    return Reply::stale();
                }
                let reply = Reply::attention(&subject, &notice);
                device.notice = Some(notice);
                reply
            } else {
                let Some(prior) = device.notice.as_mut().filter(|n| n.id == notice.id) else {
                    return Reply::stale();
                };
                if notice.item.is_some() && notice.item != prior.item {
                    return Reply::stale();
                }
                if prior.pending {
                    if device.keyboard.resolve(&notice.id).is_err() {
                        return Reply::stale();
                    }
                    prior.pending = false;
                    prior.decision = notice.decision;
                } else if notice.decision != prior.decision {
                    return Reply::stale();
                }
                Reply::attention(&subject, prior)
            }
        })
    })
}
