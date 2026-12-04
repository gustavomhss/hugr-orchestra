//! Cursor controls use observed bytes and exact coordinates, never allocation or parser implementation details.

use super::Terminal;

#[test]
fn rendered_node_prompt_requires_fresh_cells_and_the_active_cursor() -> Result<(), String> {
    for false_prompt in [
        ">\u{1b}[1;2H",
        ">\u{1b}[2;3H",
        "> different text\u{1b}[1;3H",
        "\u{1b}]0;> \u{7}\u{1b}[1;3H",
        "\u{1b}[?25l>\u{1b}[1;3H",
        ">\u{1b}[1;3H\u{1b}[2J",
        "\u{1b}[1t\u{1b}[1;3H",
    ] {
        let mut terminal = Terminal::new();
        terminal.track_node_prompt();
        terminal.feed(false_prompt, 0)?;
        assert!(!terminal.node_prompt(0)?, "{false_prompt:?}");
    }

    let mut terminal = Terminal::new();
    terminal.track_node_prompt();
    let redraw = concat!(
        "\u{1b}[1t\u{1b}[2J\u{1b}[3;1H\u{1b}[?25l>\u{1b}[K\r\n",
        "\u{1b}[K\r\n\u{1b}[3;3H\u{1b}[?25h\u{1b}[1t"
    );
    for byte in redraw.as_bytes().chunks(1) {
        terminal.feed(std::str::from_utf8(byte).map_err(|error| error.to_string())?, 0)?;
    }
    assert!(terminal.node_prompt(0)?);
    let after = terminal.prompt_checkpoint().ok_or("missing prompt checkpoint")?;
    terminal.feed("\u{1b}[2;3H\u{1b}[3;3H", 0)?;
    assert!(!terminal.node_prompt(after)?);
    terminal.feed("\u{1b}[30;1H>\u{1b}[K\r\n\u{1b}[29;3H", 0)?;
    assert!(terminal.node_prompt(after)?);

    for unsupported in ["\u{1b}[2t", "\u{1b}[8;24;80t", "\u{1b}[1;0t", "\u{1b}[?1t"] {
        let mut terminal = Terminal::new();
        terminal.track_node_prompt();
        terminal.feed("> ", 0)?;
        terminal.feed(unsupported, 0)?;
        assert!(terminal.node_prompt(0).is_err(), "{unsupported:?}");
    }
    Ok(())
}

#[test]
fn conpty_primary_device_attributes_replies_in_order_without_moving_the_prompt() -> Result<(), String> {
    let text = "\u{1b}]0;title\u{1b}[c\u{7}\u{1b}[1t\u{1b}[c> \u{1b}[6n";
    for split in 0..=text.len() {
        let mut terminal = Terminal::new();
        terminal.track_node_prompt();
        let mut replies = terminal.feed(&text[..split], 0)?;
        replies.extend(terminal.feed(&text[split..], 0)?);
        assert_eq!(replies, ["\u{1b}[?1;0c", "\u{1b}[1;3R"]);
        assert!(terminal.node_prompt(0)?);
    }
    for unmodeled in ["\u{1b}[>c", "\u{1b}[?c", "\u{1b}[1c", "\u{1b}[?1;0c"] {
        let mut terminal = Terminal::new();
        terminal.track_node_prompt();
        assert!(terminal.feed(unmodeled, 0)?.is_empty());
        assert_eq!(terminal.feed("\u{1b}[c> ", 0)?, ["\u{1b}[?1;0c"]);
        assert!(terminal.node_prompt(0).is_err());
    }
    Ok(())
}

#[test]
fn original_r13_transcript_has_the_same_six_replies_across_chunks() -> Result<(), String> {
    let raw = include_bytes!(concat!(
        "../../../../../docs/evidence/qualification-2026-12-03/runs/93e4c37/pty-diagnostic/",
        "plain-cursor-response/output.bin"
    ));
    assert_eq!(raw.len(), 3210);
    let expected = ["1;1", "1;5", "5;1", "5;5", "10;1", "10;5"].map(|position| format!("\u{1b}[{position}R"));
    for width in [1, 2, 7, 31, 128, 1024, 3210] {
        let mut terminal = Terminal::new();
        let mut replies = Vec::new();
        for chunk in raw.chunks(width) {
            replies.extend(terminal.feed(std::str::from_utf8(chunk).map_err(|e| e.to_string())?, 0)?);
        }
        assert_eq!(replies, expected, "chunk width {width}");
    }
    Ok(())
}

#[test]
fn partial_queries_keep_each_querys_position_and_private_prefix() -> Result<(), String> {
    let text = "\u{1b}[6nQA> \u{1b}[?6n\r\nX\u{1b}[6n";
    for split in 0..=text.len() {
        let mut terminal = Terminal::new();
        let mut replies = terminal.feed(&text[..split], 0)?;
        replies.extend(terminal.feed(&text[split..], 0)?);
        assert_eq!(replies, ["\u{1b}[1;1R", "\u{1b}[?1;5R", "\u{1b}[2;2R"]);
    }
    Ok(())
}

#[test]
fn margins_wrap_only_on_the_next_printable_character() -> Result<(), String> {
    let mut terminal = Terminal::new();
    terminal.feed(&"x".repeat(100), 0)?;
    assert_eq!(
        terminal.feed("\u{1b}[6n\u{1b}[93m\u{1b}[?1h\u{1b}[6n", 0)?,
        ["\u{1b}[1;100R", "\u{1b}[1;100R"]
    );
    assert_eq!(
        terminal.feed("X\u{1b}[6n\r\n\u{1b}[6n", 0)?,
        ["\u{1b}[2;2R", "\u{1b}[3;1R"]
    );
    terminal.feed("\u{1b}[30;100H", 0)?;
    assert_eq!(terminal.feed("XY\u{1b}[6n", 0)?, ["\u{1b}[30;2R"]);
    Ok(())
}

#[test]
fn movements_tabs_save_restore_and_non_margin_erase_have_exact_positions() -> Result<(), String> {
    let mut terminal = Terminal::new();
    terminal.feed("\u{1b}[10;20H\u{1b}[2A\u{1b}[3D\u{1b}[4B\u{1b}[2C", 0)?;
    assert_eq!(terminal.feed("\u{1b}[6n", 0)?, ["\u{1b}[12;19R"]);
    terminal.feed("\u{1b}[2E\u{1b}[0F\u{1b}[0G\u{1b}[0d\t\u{8}", 0)?;
    assert_eq!(terminal.feed("\u{1b}[6n", 0)?, ["\u{1b}[1;8R"]);
    terminal.feed("\u{1b}[7`\u{1b}7\u{1b}[99;999f\u{1b}8\u{1b}[2J\u{1b}[K", 0)?;
    assert_eq!(terminal.feed("\u{1b}[6n", 0)?, ["\u{1b}[1;7R"]);
    terminal.feed("\u{1b}[999A\u{1b}[999D\u{1b}[999B\u{1b}[999C\u{1b}[H", 0)?;
    assert_eq!(terminal.feed("\u{1b}[6n", 0)?, ["\u{1b}[1;1R"]);
    Ok(())
}

#[test]
fn neutral_strings_swallow_queries_including_split_string_terminators() -> Result<(), String> {
    for code in ["0", "1", "2", "8"] {
        for end in ["\u{7}", "\u{1b}\\"] {
            let text = format!("A\u{1b}]{code};title\u{1b}[6n{end}B\u{1b}[6n");
            let mut terminal = Terminal::new();
            let mut replies = Vec::new();
            for byte in text.as_bytes() {
                replies.extend(terminal.feed(&char::from(*byte).to_string(), 0)?);
            }
            assert_eq!(replies, ["\u{1b}[1;3R"]);
        }
    }
    Ok(())
}

#[test]
fn unknown_strings_never_turn_payload_queries_into_requests() -> Result<(), String> {
    for intro in ["\u{1b}P", "\u{1b}X", "\u{1b}^", "\u{1b}_", "\u{1b}]99;"] {
        let mut terminal = Terminal::new();
        assert!(terminal.feed(&format!("{intro}\u{1b}[6n"), 0)?.is_empty());
        if !intro.starts_with("\u{1b}]") {
            assert!(terminal.feed("\u{7}\u{1b}[6n", 0)?.is_empty());
        }
        assert!(terminal.feed("\u{1b}\\", 0)?.is_empty());
        assert!(terminal.feed("\u{1b}[6n", 0).is_err());
    }
    let mut terminal = Terminal::new();
    assert!(terminal.feed("\u{1b}]99;\u{1b}[6n\u{7}", 0)?.is_empty());
    assert!(terminal.feed("\u{1b}[6n", 0).is_err());
    Ok(())
}

#[test]
fn unknown_width_controls_or_unsaved_restore_never_fabricate_coordinates() -> Result<(), String> {
    for text in [
        "é",
        "\u{1b}[?7l",
        "\u{1b}[1;20r",
        "\u{1b}8",
        "\u{1b}[s",
        "\u{1b}[u",
        "\u{1b}[?1;25h",
    ] {
        let mut terminal = Terminal::new();
        assert!(terminal.feed(text, 0)?.is_empty());
        assert!(terminal.feed("\u{1b}[1;1H\u{1b}[6n", 0).is_err());
    }
    for erase in ["\u{1b}[0K", "\u{1b}[2J"] {
        let mut terminal = Terminal::new();
        terminal.feed(&"X".repeat(100), 0)?;
        terminal.feed(erase, 0)?;
        assert!(terminal.feed("X\u{1b}[6n", 0).is_err());
    }
    Ok(())
}

#[test]
fn first_unsupported_csi_keeps_prompt_fail_closed_and_reports_only_csi_bytes() -> Result<(), String> {
    let mut terminal = Terminal::new();
    terminal.track_node_prompt();
    terminal.feed("text\u{1b}[?7", 0)?;
    terminal.feed("l\u{1b}[1;20r> ", 0)?;
    assert_eq!(
        terminal.node_prompt(0),
        Err("QA terminal cannot establish a rendered Node prompt: unsupported CSI (CSI hex 1b5b3f376c)".into())
    );
    Ok(())
}

#[test]
fn neutral_modes_and_del_preserve_position_but_unsupported_aliases_do_not() -> Result<(), String> {
    let mut terminal = Terminal::new();
    assert_eq!(
        terminal.feed("X\0\u{7}\u{7f}\u{1b}[?25l\u{1b}[?2004h\u{1b}=\u{1b}>\u{1b}[6n", 0)?,
        ["\u{1b}[1;2R"]
    );
    for control in ["\u{1b}[06n", "\u{1b}[?06n", "\u{1b}[9007199254740992C", "\u{1b}[+1G"] {
        let mut terminal = Terminal::new();
        assert!(terminal.feed(control, 0)?.is_empty());
        assert!(terminal.feed("\u{1b}[6n", 0).is_err());
    }
    Ok(())
}

#[test]
fn loss_without_a_later_query_is_an_immediate_failure_even_at_empty_eof() {
    for text in ["", "plain output"] {
        assert!(Terminal::new().feed(text, 1).is_err());
    }
}

#[test]
fn controls_have_bounded_prefixes_and_unknown_cannot_be_recovered_by_restore() -> Result<(), String> {
    for text in [
        format!("\u{1b}[{}m", "0".repeat(129)),
        format!("\u{1b}]{};x\u{7}", "0".repeat(129)),
    ] {
        let mut terminal = Terminal::new();
        terminal.feed(&text, 0)?;
        assert!(terminal.feed("\u{1b}[6n", 0).is_err());
    }
    let mut terminal = Terminal::new();
    terminal.feed("\u{1b}7é\u{1b}8", 0)?;
    assert!(terminal.feed("\u{1b}[6n", 0).is_err());
    Ok(())
}
