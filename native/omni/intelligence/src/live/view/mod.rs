//! One interpretation for the human interface and compact agent results.
mod wait;
use super::{
    Error, Grant,
    observe::{Age, Observation, Output, Remote},
    source::{Follow, State, actions::Contact},
};
use std::fmt::Write;
pub use wait::*;

/// Current request and optional authorized attempt. Does not open logs, reports or terminal.
pub fn local(request: &Follow, attempt: Option<&Observation>, g: Grant, now: u64) -> Result<String, Error> {
    let (record, current) = request.read(g)?;
    let Some(r) = record else {
        return Ok("Pedido sem confirmação. Consulte a origem pela mesma chave.".into());
    };
    let mut out = format!("{} · {} · ", r.origin, r.id);
    let facts = attempt.map(|a| a.facts(g, now)).transpose()?;
    let current = current && facts.as_ref().is_none_or(|f| f.current);
    if !current {
        out.push_str("Sem contato. Última confirmação · ")
    }
    match &r.state {
        State::Queued(reason) => {
            let _ = write!(out, "Na fila ({reason})");
        }
        State::NotStarted(reason, _) => {
            let _ = write!(out, "Não iniciado ({reason})");
        }
        State::Finished(result, _) => {
            let _ = write!(out, "Resultado do pedido: {result}");
        }
        State::Active => out.push_str("Pedido ativo"),
    }
    let Some(f) = facts else {
        if r.state == State::Active && r.stages.is_empty() && r.execution.is_none() {
            out.push_str(" · tentativa ainda não confirmada");
        }
        return Ok(out);
    };
    if !r.binds(f.attempt) {
        return Err(Error::Stale);
    }
    let id = &f.attempt.execution;
    let _ = write!(out, " · tentativa {id}");
    if let Some(i) = r
        .stages
        .iter()
        .position(|s| matches!(s,super::source::Stage::Started(x) if x==id))
    {
        let _ = write!(out, " · etapa {}/{}", i + 1, r.stages.len());
    }
    match f.age {
        Age::Unknown => out.push_str(" · idade desconhecida"),
        Age::Source(ms) => {
            let _ = write!(out, " · medido há {ms} ms");
        }
        Age::Received(ms) => {
            let _ = write!(out, " · recebido há {ms} ms");
        }
    }
    match f.sample.output {
        Output::Quiet => out.push_str(" · sem saída"),
        Output::Incomplete => out.push_str(" · saída incompleta"),
        Output::Unknown => out.push_str(" · saída desconhecida"),
        Output::Bytes(n) => {
            let _ = write!(out, " · {n} bytes no terminal");
        }
    }
    if let Some(ms) = f.cpu_ms {
        let _ = write!(out, " · CPU +{ms} ms");
    }
    if let Some(c) = &f.sample.count {
        let _ = write!(out, " · {} {} ({}, {})", c.completed, c.key[2], c.key[0], c.key[3]);
        if let Some(total) = c.total {
            let _ = write!(out, " de {total}");
        }
    }
    if let Some(n) = f.progress {
        let _ = write!(out, " · +{n} conclusões");
    } else if f.sample.exit.is_none() {
        out.push_str(" · progresso desconhecido");
    }
    if let Some(code) = f.sample.exit {
        let _ = write!(out, " · saída da raiz {code}");
        if !f.sample.cleaned {
            out.push_str(" · limpeza pendente")
        }
    }
    if f.sample.cleaned {
        out.push_str(" · árvore encerrada")
    }
    if f.sample.drained {
        out.push_str(" · canais drenados")
    }
    if r.interaction.as_ref() == Some(id) && f.sample.exit.is_none() {
        out.push_str(if current {
            " · intervenção solicitada na sessão"
        } else {
            " · pedido de ajuda anterior, confirme na origem"
        });
    }
    Ok(out)
}

/// Compact agent and human summary, with separate job and workflow verdicts.
pub fn remote(r: &Remote, now: u64) -> String {
    let mut out = match r.contact() {
        Contact::Denied => return "Acesso indisponível. Solicite acesso à origem.".into(),
        Contact::Online => String::new(),
        Contact::Offline => "Sem contato. Última confirmação · ".into(),
        Contact::Limited => "Cota esgotada. Última confirmação · ".into(),
        Contact::Exhausted => "Limite da consulta atingido. Última confirmação · ".into(),
        Contact::Pending => "Aguardando confirmação · ".into(),
    };
    let (Some(x), Some(c)) = (r.snapshot(), r.counts()) else {
        out.push_str("Estado desconhecido");
        return out;
    };
    let _ = write!(
        out,
        "{} · execução {} · tentativa {} · {}",
        x.repository, x.run, x.attempt, x.status
    );
    if let Some(sha) = &x.sha {
        let _ = write!(out, " · {sha}");
    }
    if let Some(conclusion) = &x.conclusion {
        let _ = write!(out, " · resultado {conclusion}");
    } else {
        out.push_str(" · resultado global desconhecido");
    }
    if let Some(n) = c.total {
        let _ = write!(out, " · {} de {n} encerrados", c.ended);
    } else {
        let _ = write!(out, " · cobertura parcial · {} encerrados observados", c.ended);
    }
    let _ = write!(out, " · {} aprovados", c.passed);
    if let Some((id, j)) = x.jobs.iter().find(|(_, j)| j.failed()) {
        let _ = write!(out, " · falha em {} (job {id})", j.name);
    }
    let [read, change] = r.ages(now);
    if let Some(ms) = read {
        let _ = write!(out, " · leitura há {ms} ms");
    }
    if let Some(ms) = change {
        let _ = write!(out, " · mudança há {ms} ms");
    }
    out
}
