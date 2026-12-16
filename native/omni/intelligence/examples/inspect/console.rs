//! Run one offline interaction with line-based input, without changing host terminal state.
use super::{presentation::Answer, reader};
use fabric_intelligence::read::inspect::{Evidence, Move, Reference, inspect};
use std::io::{BufRead, Write};

pub fn run(
    mut args: impl Iterator<Item = String>,
    input: impl BufRead,
    mut output: impl Write,
) -> Result<(), Box<dyn std::error::Error>> {
    let key = args.next().unwrap_or_else(|| "run-win".to_owned());
    let mut reference = match key.as_str() {
        "run-win" => Reference::whole("local", "win-1", "run-win"),
        "run-linux" => Reference::whole("local", "linux-1", "run-linux"),
        _ => Reference::parse(key.as_bytes(), 4096)?,
    };
    let agent = match args.next().as_deref() {
        Some("--agent") => true,
        None => false,
        _ => return Err("Expected run-win, run-linux or an inspect reference, then optional --agent".into()),
    };
    if args.next().is_some() {
        return Err("Unexpected argument".into());
    }
    let trace = reader::load(&reference.execution_id)?;
    let source = Evidence::trace("local", &trace);
    let mut input = input.lines();
    loop {
        let view = inspect(std::slice::from_ref(&source), &reference, reader::public_fixture)?;
        let selected = view.citation.selection.as_ref().ok_or("Missing focus")?;
        let answer = Answer::new(&view, source.execution(), selected);
        if agent {
            serde_json::to_writer(&mut output, &answer)?;
            writeln!(output)?;
            break;
        }
        writeln!(
            output,
            "\n{} · histórico · {}–{} · CPU {} · memória {}",
            reference.execution_id,
            selected.from_seq,
            selected.last(),
            answer.cpu,
            answer.memory
        )?;
        for fact in &answer.facts {
            writeln!(output, "{:>10}   {}", fact.relation, fact.text)?;
        }
        if answer.omitted > 0 {
            writeln!(output, "{} eventos adicionais na seleção", answer.omitted)?;
        }
        writeln!(output, "←/p  →/n  Home/h  End/e  abrir/o  citar/c  sair/q   + Enter")?;
        output.flush()?;
        let Some(line) = input.next() else { break };
        let action = match line?.trim() {
            "p" | "\x1b[D" | "\x1b[A" => Move::Previous,
            "n" | "\x1b[C" | "\x1b[B" => Move::Next,
            "h" | "\x1b[H" | "\x1b[1~" | "\x1bOH" => Move::First,
            "e" | "\x1b[F" | "\x1b[4~" | "\x1bOF" => Move::Last,
            "c" => {
                serde_json::to_writer(&mut output, &answer.focus)?;
                writeln!(output)?;
                continue;
            }
            "o" => {
                if let Err(err) = reader::report(&view, &mut output) {
                    writeln!(output, "{err}")?;
                }
                writeln!(output)?;
                continue;
            }
            "q" => break,
            _ => continue,
        };
        reference.selection = Some(source.navigate(selected, action)?);
    }
    Ok(())
}
