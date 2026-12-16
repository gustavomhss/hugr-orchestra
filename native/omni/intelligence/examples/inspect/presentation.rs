//! The same bounded answer for terminal and programmatic consumers.
use fabric_intelligence::read::{
    inspect::{Reference, Selection, View},
    trace::{Detail, Event, Execution},
};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    pub focus: Reference,
    pub missing: u64,
    pub memory: String,
    pub cpu: String,
    pub facts: Vec<Fact>,
    pub omitted: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Fact {
    pub relation: &'static str,
    pub text: String,
    pub reference: Reference,
}

fn describe(e: &Event) -> String {
    match &e.detail {
        Detail::Started => "Execução iniciada".into(),
        Detail::Sample(s) => {
            let mut measurements = vec![];
            if let Some(n) = s.rss_bytes {
                measurements.push(if n % 1_048_576 == 0 {
                    format!("RSS {} MiB", n / 1_048_576)
                } else {
                    format!("RSS {n} bytes")
                });
            }
            if let Some(ms) = s.cpu_ms {
                measurements.push(format!("CPU acumulada {ms} ms"))
            }
            measurements.join(" · ")
        }
        Detail::RootExited(o) => {
            let result = if o.success() { "sucesso" } else { "sem sucesso" };
            let code = o
                .code
                .map(|n| format!("código {n}"))
                .or_else(|| o.signal.clone())
                .unwrap_or_default();
            format!("Saída da raiz · {} · {code} · {result}", o.reason)
        }
        Detail::TreeStopped => "Encerramento da árvore confirmado".into(),
        Detail::Artifact(a) => format!("Referência ao arquivo {} · {} bytes", a.id, a.bytes),
    }
}

impl Answer {
    pub fn new(view: &View<'_>, execution: &Execution, selection: &Selection) -> Self {
        let mut facts = Vec::new();
        let mut add = |e: &Event, extra: String| {
            let relation = if e.seq < selection.from_seq {
                "antes"
            } else if e.seq > selection.last() {
                "depois"
            } else {
                "seleção"
            };
            let mut reference = view.citation.clone();
            reference.selection = Some(Selection::new(&selection.stream_id, e.seq, e.seq));
            let time = view
                .started_ms
                .and_then(|t| e.at_ms.checked_sub(t))
                .map(|v| format!("+{v} ms"))
                .unwrap_or_else(|| format!("{} ms Unix", e.at_ms));
            facts.push(Fact {
                relation,
                reference,
                text: format!("#{} · {time} · {}{extra}", e.seq, describe(e)),
            });
        };
        if let Some(s) = view.sample.filter(|e| e.seq < selection.from_seq) {
            add(
                s,
                view.age_ms
                    .map(|n| format!(" · {n} ms antes da seleção"))
                    .unwrap_or_default(),
            );
        }
        const MAX: usize = 8;
        for e in view.events.iter().take(MAX) {
            add(e, String::new())
        }
        for e in [view.root, view.cleanup, view.next_artifact].into_iter().flatten() {
            if e.seq < selection.from_seq || e.seq > selection.last() {
                add(e, String::new())
            }
        }
        facts.sort_by_key(|f| f.reference.selection.as_ref().map(|s| s.from_seq));
        if view.missing > 0 {
            facts.push(Fact {
                relation: "seleção",
                text: format!("{} posições ausentes no intervalo", view.missing),
                reference: view.citation.clone(),
            });
        }
        if view.root.is_none() {
            facts.push(Fact {
                relation: "histórico",
                text: "Saída da raiz desconhecida. Não é possível afirmar sucesso.".into(),
                reference: view.citation.clone(),
            });
        }
        if let (Some(root), Some(clean)) = (view.root, view.cleanup)
            && let Some(delta) = clean.at_ms.checked_sub(root.at_ms)
        {
            facts.push(Fact {
                relation: "histórico",
                text: format!("{delta} ms entre confirmações. Não comprova que um auxiliar ficou vivo."),
                reference: view.citation.clone(),
            });
        }
        Self {
            focus: view.citation.clone(),
            missing: view.missing,
            memory: execution.memory.clone(),
            cpu: execution.cpu.clone(),
            facts,
            omitted: view.events.len().saturating_sub(MAX),
        }
    }
}
