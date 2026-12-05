#!/usr/bin/env python3
"""Build the self-contained Atlas UX report from the current Markdown and original PNGs.

No third-party package, network request, product runtime or browser is used.
Run: python build_report.py
"""
from __future__ import annotations

import base64
import hashlib
import html
import json
import re
import struct
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "Atlas-UX-Estudo-2026-12-05.html"
MANIFEST = ROOT / "report-evidence.json"
SOURCE_COMMIT = "4f7a4c07d5d1f70f40fd925efd6bda706ee41b29"
DOCUMENTS = [("estudo", "Estudo de navegação", "UX-NAVIGATION-STUDY.md"), ("plano", "Plano de implementação", "UX-NAVIGATION-PLAN.md")]

# IDs are stable across report builds; filenames resolve only inside fresh CI results.
EVIDENCE = [
    ("E01", "fresh", "atlas-v2-synthetic-first-use-entry-1440-light.png", "Home — entrada escolhida", "Entrada explícita na Visão geral do cenário sintético. Não representa o destino automático de todo acesso ao Atlas."),
    ("E02", "fresh", "atlas-v2-map-native-initial-1440-light.png", "Mapa — leitura nativa inicial", "Registro inicial do Mapa sobre corpus isolado derivado de fontes e indexado pelo produto. Não utiliza o armazenamento de produção do usuário."),
    ("E03", "observed", "atlas-ux-study-01-map-entry-1024.png", "Entrada no Mapa · 1024 px", "Entrada instrumentada no Mapa do cenário sintético. O manifesto complementar registra a geometria e declara que a captura não ajustou a câmera."),
    ("E04", "observed", "atlas-ux-study-05-object-inspection-1024.png", "Inspeção do objeto · 1024 px", "Estado após abrir a inspeção do objeto no percurso complementar; a geometria do painel e da câmera foi registrada."),
    ("E05", "observed", "atlas-ux-study-01-map-entry-390.png", "Entrada no Mapa · 390 px", "Entrada instrumentada em largura estreita. O manifesto registra escala 0,65 neste estado; não é teste de zoom real do navegador."),
    ("E06", "observed", "atlas-ux-study-06-reverse-tab-from-inspector-390.png", "Foco reverso com leitor aberto", "Estado após Shift+Tab a partir do fechamento do inspetor em 390 px. O percurso registra foco no controle do mapa encoberto pelo painel."),
    ("E07", "fresh", "atlas-v2-map-refinement-after-selection-1440-light.png", "Mapa após seleção do objeto", "Objeto e relações destacados sem abertura do resumo. É um estado posterior à seleção, não uma entrada inicial."),
    ("E08", "observed", "atlas-ux-study-07-same-object-list-click-1024.png", "Mesmo objeto na Lista", "Estado após ativar o mesmo objeto na apresentação Lista, dentro do percurso complementar."),
    ("E09", "observed", "atlas-ux-study-03-search-no-match-1024.png", "Busca sem correspondências · 1024 px", "Consulta deliberadamente sem correspondência no escopo atlas. Mostra a explicação da busca e o estado vazio sem ação local de ampliação."),
    ("E10", "observed", "atlas-ux-study-03-search-no-match-390.png", "Busca sem correspondências · 390 px", "A mesma classe de estado sem correspondências em largura estreita. Não representa falha de carregamento."),
    ("E11", "fresh", "atlas-v2-synthetic-first-use-confidence-1440-light.png", "Afirmação e dimensões de evidência", "Leitor de afirmação no cenário sintético, com autoridade, autoria, atualização da fonte e prova apresentadas separadamente."),
    ("E12", "fresh", "atlas-v2-synthetic-source-code-first-initial-1440-light.png", "Referência e arquivo atual", "Leitor após abrir conteúdo atual sintético. A mensagem distingue esse conteúdo da revisão registrada; o nome do arquivo de captura não implica primeira chegada ao Atlas."),
    ("E13", "fresh", "atlas-v2-synthetic-ownership-1440-light.png", "Responsabilidades do objeto", "Página de responsabilidades no cenário sintético, com documento, responsável declarado e ações de preparação/implementação da interface."),
    ("E14", "observed", "atlas-ux-study-10-new-target-B-existing-draft-A-1024.png", "Novo alvo B com prévia A preservada", "O alvo atlas.tsx aparece junto de Reabrir prévia depois da preparação de atlas-route.ts. A identidade da prévia permanece preservada."),
    ("E15", "observed", "atlas-ux-study-11-reopened-original-draft-A-1024.png", "Prévia A reaberta", "A prévia de atlas-route.ts é reaberta enquanto o cabeçalho continua mostrando atlas.tsx como alvo. O achado é de clareza da ação, não de corrupção da prévia."),
    ("E16", "observed", "atlas-ux-study-14-palette-map-and-list-options-1024.png", "Opções de Mapa e Lista nos comandos", "Busca de comandos com as opções de explorar Mapa e Lista antes da escolha do destino."),
    ("E17", "observed", "atlas-ux-study-15-palette-list-destination-1024.png", "Destino após comando de Lista", "Estado observado após escolher o comando de Lista a partir do Mapa; a apresentação visível permanece Mapa."),
    ("E18", "observed", "atlas-ux-study-16-palette-map-from-library-destination-1024.png", "Destino após comando de Mapa", "Estado observado após escolher Mapa a partir da Biblioteca; a superfície visível permanece Biblioteca."),
    ("E19", "observed", "atlas-ux-study-12-library-unavailable-1024.png", "Biblioteca indisponível", "Falha sintética de leitura da Biblioteca com ação Tentar novamente. É um estado de erro, separado do vazio seguinte."),
    ("E20", "observed", "atlas-ux-study-13-library-empty-after-retry-1024.png", "Biblioteca vazia após nova tentativa", "Leitura sintética recuperada sem conteúdo após Tentar novamente. Não deve ser confundida com a indisponibilidade anterior."),
    ("E21", "fresh", "atlas-v2-map-refinement-object-first-reading-1440-dark.png", "Leitura do objeto · tema escuro · 1440 px", "Estado do teste de refinamento com leitura de atlas-route.ts no tema escuro. A imagem mostra 74% de zoom; o manifesto não fornece uma medição individual de câmera para este PNG."),
    ("E22", "fresh", "atlas-v2-map-refinement-object-first-reading-390-dark.png", "Leitura do objeto · tema escuro · 390 px", "Leitura de atlas-route.ts cobrindo grande parte da área do mapa no tema escuro. A câmera não está visível; não se transfere a escala do suplemento claro para esta imagem."),
    ("E23", "observed", "atlas-ux-study-08-preview-pending-1024.png", "Preparação em andamento", "Estado de preparação pendente registrado no cenário sintético complementar, antes da prévia disponível."),
    ("E24", "observed", "atlas-ux-study-09-preview-object-A-1024.png", "Prévia do objeto A", "Prévia de atlas-route.ts disponível antes da mudança de alvo para atlas.tsx. Nenhuma entrega real foi executada no percurso complementar."),
]


def esc(value):
    return html.escape(str(value), quote=True)


def sha256(value):
    return hashlib.sha256(value).hexdigest()


def png_dimensions(data):
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        raise ValueError("Expected original PNG bytes")
    return struct.unpack(">II", data[16:24])


def dictionaries(value):
    if isinstance(value, dict):
        yield value
        for item in value.values():
            yield from dictionaries(item)
    elif isinstance(value, list):
        for item in value:
            yield from dictionaries(item)


def capture_metadata(path):
    paths = list(path.parent.glob("*.json")) + list((path.parent / "attachments").glob("*.json"))
    candidates = []
    for candidate in paths:
        try:
            data = json.loads(candidate.read_text())
        except (ValueError, OSError):
            continue
        if not isinstance(data, dict) or "provenance" not in data:
            continue
        matched = next((entry for entry in dictionaries(data) if entry.get("file") == path.name), None)
        candidates.append((matched is not None, "manifest" in candidate.name, candidate, data, matched))
    if not candidates:
        raise ValueError(f"No provenance document beside {path}")
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    _, _, source, data, record = candidates[0]
    return source, data, record or {}


def build_evidence():
    result = []
    for identifier, group, filename, title, note in EVIDENCE:
        paths = [p for p in (ROOT / group / "packages/app-shell/e2e/test-results").rglob(filename) if "attachments" not in p.parts]
        if len(paths) != 1:
            raise ValueError(f"{identifier}: expected one original PNG, found {len(paths)}")
        path = paths[0]
        raw = path.read_bytes()
        width, height = png_dimensions(raw)
        digest = sha256(raw)
        receipt = json.loads((ROOT / group / "receipt.json").read_text())
        metadata_path, data, record = capture_metadata(path)
        declared_hash = record.get("sha256")
        if declared_hash and declared_hash != digest:
            raise ValueError(f"{identifier}: PNG differs from capture manifest")
        provenance = data["provenance"]
        theme = "dark" if "-dark.png" in filename else "light"
        result.append({
            "id": identifier, "title": title, "path": str(path), "relative_path": str(path.relative_to(ROOT)),
            "filename": filename, "sha256": digest, "bytes": len(raw),
            "dimensions": {"width": width, "height": height}, "theme": theme,
            "run": receipt["run"], "run_url": f"https://github.com/gustavomhss/hugr-orchestra/actions/runs/{receipt['run']}",
            "product_source": receipt["source"], "capture_snapshot": receipt["snapshot"],
            "fixture": provenance.get("kind", "unknown"), "fixture_provenance": provenance,
            "capture_manifest_path": str(metadata_path), "capture_record_present": bool(record),
            "capture_hash_match": True if declared_hash else None,
            "camera_adjusted_by_capture": record.get("cameraAdjustedByCapture"),
            "captured_url": record.get("url"), "note": note,
            "aceite": {"study": "Evidência integrante do estudo concluído", "implementation": "Proposta; não implementada nesta rodada", "visual_owner_approval": "Não concedido por esta captura ou pelo relatório"},
            "data_url": "data:image/png;base64," + base64.b64encode(raw).decode("ascii"),
        })
    return result


def slug(value):
    clean = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", clean).strip("-")


def inline(value):
    # Preserve code and URLs before evidence-linking plain text. Raw HTML is escaped.
    token = re.compile(r"`([^`]+)`|\[([^\]]+)\]\(([^\s)]+)\)|\*\*(.+?)\*\*|(?<!\*)\*([^*]+)\*(?!\*)")

    def plain(text):
        escaped = esc(text)
        return re.sub(r"\b(E\d{2})\b", lambda m: f'<a class="evidence-link" href="#{m[1]}" data-evidence-link="{m[1]}">{m[1]}</a>', escaped)

    parts, end = [], 0
    for match in token.finditer(value):
        parts.append(plain(value[end:match.start()]))
        code, label, url, bold, emphasis = match.groups()
        if code is not None:
            parts.append(f"<code>{esc(code)}</code>")
        elif label is not None:
            if url in ("UX-NAVIGATION-STUDY.md", "UX-NAVIGATION-PLAN.md"):
                url = "#estudo" if "STUDY" in url else "#plano"
            if not (url.startswith(("https://", "http://", "#"))):
                raise ValueError(f"Unsupported Markdown destination: {url}")
            external = ' target="_blank" rel="noopener noreferrer"' if url.startswith("http") else ""
            parts.append(f'<a href="{esc(url)}"{external}>{esc(label)}</a>')
        elif bold is not None:
            parts.append(f"<strong>{inline(bold)}</strong>")
        else:
            parts.append(f"<em>{inline(emphasis)}</em>")
        end = match.end()
    parts.append(plain(value[end:]))
    return "".join(parts)


def table_cells(line):
    return [cell.strip().replace(r"\|", "|") for cell in re.split(r"(?<!\\)\|", line.strip().strip("|"))]


class MarkdownReport:
    """Small renderer for the explicit GFM subset used by the two source documents."""
    def __init__(self, scope):
        self.scope = scope
        self.headings = []
        self.counts = {"headings": 0, "tables": 0, "paragraphs": 0, "list_items": 0}
        self.used_ids = set()

    def render(self, text):
        lines = text.splitlines()
        output, i, section_open = [], 0, False
        latest_heading = "Conteúdo do relatório"
        while i < len(lines):
            line = lines[i]
            if not line.strip():
                i += 1
                continue
            heading = re.match(r"^(#{1,6})\s+(.+)$", line)
            if heading:
                level, title = len(heading[1]), heading[2]
                if section_open and level <= (3 if self.scope == "estudo" else 2):
                    output.append("</section>")
                    section_open = False
                if (self.scope == "estudo" and level == 3 and re.match(r"UX-\d+", title)) or (self.scope == "plano" and level == 2 and re.match(r"[A-F]\. ", title)):
                    output.append('<section class="finding">' if self.scope == "estudo" else '<section class="increment">')
                    section_open = True
                identifier = self.scope + "-" + slug(title)
                if identifier in self.used_ids:
                    identifier += "-" + str(self.counts["headings"])
                self.used_ids.add(identifier)
                self.headings.append({"level": level, "title": title, "id": identifier})
                self.counts["headings"] += 1
                tag = min(level + 1, 6)
                output.append(f'<h{tag} id="{identifier}" tabindex="-1">{inline(title)}</h{tag}>')
                latest_heading = title
                i += 1
                continue
            if line.startswith("```"):
                i += 1
                code = []
                while i < len(lines) and not lines[i].startswith("```"):
                    code.append(lines[i]); i += 1
                if i == len(lines):
                    raise ValueError("Unclosed code fence")
                output.append("<pre><code>" + esc("\n".join(code)) + "</code></pre>")
                i += 1
                continue
            if line.lstrip().startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|[\s|:\-]+\|\s*$", lines[i+1]):
                headers = table_cells(line)
                align = table_cells(lines[i+1])
                columns = len(headers)
                caption = f"Tabela — {latest_heading}"
                output.append(f'<div class="table-region" role="region" aria-label="{esc(caption)}" tabindex="0"><table data-columns="{columns}"><caption class="sr-only">{esc(caption)}</caption><thead><tr>')
                for j, cell in enumerate(headers):
                    numeric = ' class="numeric"' if align[j].endswith(":") else ""
                    output.append(f'<th scope="col"{numeric}>{inline(cell)}</th>')
                output.append("</tr></thead><tbody>")
                i += 2
                while i < len(lines) and lines[i].lstrip().startswith("|"):
                    cells = table_cells(lines[i])
                    if len(cells) != columns:
                        raise ValueError(f"Table row width mismatch in {self.scope}: {lines[i]}")
                    output.append("<tr>")
                    for j, cell in enumerate(cells):
                        numeric = ' class="numeric"' if align[j].endswith(":") else ""
                        tag = "th" if j == 0 else "td"
                        scope = ' scope="row"' if j == 0 else ""
                        output.append(f'<{tag}{scope}{numeric}>{inline(cell)}</{tag}>')
                    output.append("</tr>"); i += 1
                output.append('</tbody></table></div><p class="table-hint">Em telas estreitas, a tabela pode ser percorrida horizontalmente.</p>')
                self.counts["tables"] += 1
                continue
            match = re.match(r"^\s*(?:([-*+])|(\d+)\.)\s+(.+)$", line)
            if match:
                ordered = match[2] is not None
                tag = "ol" if ordered else "ul"
                start = f' start="{match[2]}"' if ordered and match[2] != "1" else ""
                output.append(f"<{tag}{start}>")
                while i < len(lines):
                    item = re.match(r"^\s*(?:([-*+])|(\d+)\.)\s+(.+)$", lines[i])
                    if not item or (item[2] is not None) != ordered:
                        break
                    output.append(f"<li>{inline(item[3])}</li>")
                    self.counts["list_items"] += 1
                    i += 1
                output.append(f"</{tag}>")
                continue
            if line.startswith("> "):
                quotes = []
                while i < len(lines) and lines[i].startswith("> "):
                    quotes.append(lines[i][2:]); i += 1
                output.append("<blockquote>" + inline(" ".join(quotes)) + "</blockquote>")
                continue
            paragraph = [line.strip()]
            i += 1
            while i < len(lines) and lines[i].strip() and not re.match(r"^(?:#{1,6}\s|```|\||> |\s*[-*+]\s|\s*\d+\.\s)", lines[i]):
                paragraph.append(lines[i].strip()); i += 1
            value = " ".join(paragraph)
            kind = "acceptance" if value.startswith("**Aceitação:") else "decision" if value.startswith(("**Correção:", "**Contrato proposto:", "**Resultado:")) else "priority" if value.startswith("**Prioridade ") else ""
            attr = f' class="{kind}"' if kind else ""
            output.append(f"<p{attr}>{inline(value)}</p>")
            self.counts["paragraphs"] += 1
        if section_open:
            output.append("</section>")
        return "\n".join(output)


CSS = r"""
:root { color-scheme:light; --bg:#f2f1ee; --paper:#fff; --ink:#1f292e; --muted:#59666b; --line:#d7dcd9; --soft:#f5f7f5; --accent:#24584e; --accent-soft:#edf4ef; --link:#175d76; --shadow:0 5px 20px #1b2e2310; --radius:10px; }
html[data-theme="dark"] {color-scheme:dark; --bg:#151b1e; --paper:#1c2428; --ink:#e7edeb; --muted:#acbbb8; --line:#3b484c; --soft:#242e32; --accent:#a6ccbd; --accent-soft:#253c35; --link:#a6d0e0; --shadow:0 5px 20px #0003; }
* {box-sizing:border-box} html{scroll-behavior:smooth;scroll-padding-top:100px} body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:break-word} a{color:var(--link);text-underline-offset:3px} a:hover{text-decoration-thickness:2px} button,select,input{font:inherit;color:inherit} button,select{border:1px solid var(--line);background:var(--paper);border-radius:7px;min-height:40px;padding:7px 12px} button{cursor:pointer} button:hover,select:hover{background:var(--soft)} button:disabled{opacity:.5;cursor:default} :focus-visible{outline:3px solid var(--link);outline-offset:3px} .sr-only{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0} .skip-link{position:fixed;top:8px;left:12px;z-index:20;padding:10px 16px;background:var(--paper);transform:translateY(-160%)}.skip-link:focus{transform:none}
.topbar{position:sticky;top:0;z-index:8;background:var(--paper);border-bottom:1px solid var(--line)}.topbar-inner{max-width:1540px;margin:auto;padding:12px 28px;display:flex;align-items:center;gap:16px}.brand{font-size:16px;font-weight:750;letter-spacing:.02em;color:var(--ink);text-decoration:none}.brand span{font-weight:450;color:var(--muted);margin-left:10px}.top-actions{margin-left:auto;display:flex;gap:8px;align-items:center}.top-actions label{font-size:13px;color:var(--muted)}.top-actions select{font-size:14px;min-height:36px;padding:5px 9px}.report-shell{max-width:1540px;margin:auto;padding:28px;display:grid;grid-template-columns:236px minmax(0,1fr);gap:30px}.sidebar{position:sticky;top:84px;align-self:start;max-height:calc(100vh - 108px);overflow:auto;padding:4px 8px 20px 0}.sidebar-title{font-size:12px;font-weight:750;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:0 0 12px}.sidebar nav a{display:block;padding:6px 8px;border-radius:6px;text-decoration:none;color:var(--muted);font-size:13px;line-height:1.45}.sidebar nav a:hover,.sidebar nav a[aria-current]{background:var(--accent-soft);color:var(--accent)}.sidebar nav a.nav-major{font-size:14px;font-weight:700;color:var(--ink);padding-top:12px}.sidebar nav a.nav-sub{padding-left:16px}.sidebar details{border:0;margin:4px 0}.sidebar summary{cursor:pointer;font-size:13px;padding:6px 8px;color:var(--muted)}.sidebar .side-note{font-size:12px;line-height:1.6;color:var(--muted);border-top:1px solid var(--line);margin-top:20px;padding:14px 8px 0}
main{min-width:0}.report-header,.document,.gallery-section,.report-footer{background:var(--paper);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow)}.report-header{padding:28px 34px;margin-bottom:24px;border-top:4px solid var(--accent)}.eyebrow{font-size:12px;font-weight:750;letter-spacing:.09em;text-transform:uppercase;color:var(--accent);margin:0 0 9px}.report-header h1{font-size:clamp(25px,2.5vw,36px);line-height:1.2;letter-spacing:-.025em;margin:0 0 14px;max-width:28ch}.report-header p{margin:0;max-width:80ch;color:var(--muted)}.status-row{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0}.status-pill{font-size:12px;line-height:1.4;padding:5px 9px;border:1px solid var(--line);border-radius:30px;background:var(--soft)}.status-pill:first-child{color:var(--accent);border-color:var(--accent)}.jump-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}.jump-row a{font-size:14px;padding:6px 10px;border:1px solid var(--line);border-radius:6px;text-decoration:none}.document{padding:30px 34px;margin:0 0 24px}.document > h2:first-of-type{margin-top:4px}.document h2{font-size:27px;line-height:1.3;letter-spacing:-.02em;margin:8px 0 18px}.document h3{font-size:23px;line-height:1.35;margin:48px 0 20px;letter-spacing:-.015em}.document h4{font-size:19px;line-height:1.45;margin:28px 0 16px}.document p{margin:0 0 18px;max-width:88ch}.document ul,.document ol{padding-left:25px;margin:0 0 22px;max-width:88ch}.document li{padding-left:4px;margin:7px 0}.document code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:.84em;background:var(--soft);border-radius:4px;padding:2px 4px;overflow-wrap:anywhere}.document pre{overflow:auto;background:var(--soft);padding:16px;border:1px solid var(--line);border-radius:6px}.document pre code{padding:0}.finding,.increment{border-top:1px solid var(--line);margin-top:30px;padding-top:3px}.finding .priority{font-size:14px;color:var(--muted)}.decision{border-left:3px solid var(--accent);padding:12px 15px;background:var(--accent-soft)}.acceptance{padding:12px 15px;border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:4px;background:var(--soft)}.evidence-link{display:inline-block;font-family:ui-monospace,Consolas,monospace;font-size:.86em;font-weight:700;text-decoration:none;background:var(--accent-soft);border:1px solid var(--line);border-radius:4px;padding:0 5px;line-height:1.6;white-space:nowrap}.table-region{overflow:auto;margin:22px 0 6px;border:1px solid var(--line);border-radius:7px;overscroll-behavior-inline:contain;max-width:100%}table{border-collapse:separate;border-spacing:0;width:100%;font-size:14px;line-height:1.6}th,td{vertical-align:top;text-align:left;padding:12px 14px;border-bottom:1px solid var(--line);border-right:1px solid var(--line)}thead th{font-weight:700;background:var(--soft)}tbody th{font-weight:600;width:22%;background:var(--paper)}tr:last-child>*{border-bottom:0}tr>*:last-child{border-right:0}td{min-width:120px}table[data-columns="4"],table[data-columns="6"]{min-width:740px}table[data-columns="3"]{min-width:560px}table[data-columns="6"]{font-size:13px}table[data-columns="6"] td{min-width:105px}table[data-columns="6"] th:first-child{min-width:160px}.numeric{text-align:right;font-variant-numeric:tabular-nums}.table-hint{font-size:12px;color:var(--muted);margin-bottom:25px!important}.document-tools{display:flex;justify-content:flex-end;margin:0 0 18px}.document-tools button{font-size:13px}.document-title-label{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;margin:0 0 8px}
.gallery-section{padding:30px 34px;margin-bottom:24px}.gallery-section h2{margin:0 0 12px;font-size:27px}.gallery-intro{max-width:80ch;color:var(--muted);margin:0 0 20px}.gallery-controls{display:flex;flex-wrap:wrap;gap:12px;align-items:end;background:var(--soft);border:1px solid var(--line);border-radius:7px;padding:14px;margin:20px 0}.control-field{display:grid;gap:5px;font-size:13px;min-width:140px}.control-field select{font-size:14px}.gallery-count{font-size:13px;color:var(--muted);margin:0 0 16px}.gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}.evidence-card{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--paper);scroll-margin-top:92px;min-width:0}.evidence-card:target{outline:3px solid var(--accent);outline-offset:3px}.evidence-card[hidden]{display:none}.evidence-thumb{width:100%;display:flex;align-items:center;justify-content:center;min-height:180px;padding:10px;border:0;border-radius:0;background:var(--soft)}.evidence-thumb img{display:block;width:auto;height:auto;max-width:100%;max-height:360px;object-fit:contain}.evidence-thumb:hover{background:var(--accent-soft)}.evidence-body{padding:17px 18px}.evidence-kicker{font-size:12px;color:var(--muted);margin:0 0 5px;font-variant-numeric:tabular-nums}.evidence-kicker strong{color:var(--accent)}.evidence-card h3{font-size:17px;line-height:1.4;margin:0 0 9px}.evidence-note{font-size:14px;line-height:1.65;margin:0 0 14px}.evidence-actions{display:flex;flex-wrap:wrap;gap:8px}.evidence-actions button{font-size:13px}.evidence-card details{font-size:12px;line-height:1.65;margin-top:14px;border-top:1px solid var(--line);padding-top:12px}.evidence-card summary{cursor:pointer;color:var(--muted)}.evidence-card dl{display:grid;grid-template-columns:65px minmax(0,1fr);gap:7px 9px;margin:12px 0 0}.evidence-card dt{font-weight:650}.evidence-card dd{margin:0;overflow-wrap:anywhere}.evidence-card code{font-size:11px}.empty-gallery{padding:28px;border:1px dashed var(--line);border-radius:8px;color:var(--muted)}.report-footer{padding:24px 30px;font-size:14px;color:var(--muted)}.report-footer strong{color:var(--ink)}.report-footer p{margin:0 0 8px}.report-footer p:last-child{margin-bottom:0}
.image-dialog{width:96vw;max-width:1700px;height:94vh;max-height:94vh;margin:auto;padding:0;border:1px solid var(--line);border-radius:10px;color:var(--ink);background:var(--paper);box-shadow:0 20px 90px #0006;overflow:hidden}.image-dialog::backdrop{background:#0d151bcc}.image-dialog[open]{display:flex;flex-direction:column}.viewer-head{display:flex;gap:16px;padding:14px 18px;border-bottom:1px solid var(--line);align-items:center;flex-shrink:0}.viewer-title{min-width:0;flex:1}.viewer-title h2{font-size:17px;line-height:1.4;margin:0}.viewer-title p{font-size:12px;color:var(--muted);margin:4px 0 0}.viewer-buttons{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}.viewer-buttons button,.viewer-buttons a{font-size:13px}.viewer-body{overflow:auto;min-height:0;flex:1;background:var(--soft);padding:16px;overscroll-behavior:contain}.viewer-body img{display:block;max-width:none;max-height:none;margin:0}.viewer-body[data-fit="true"]{display:flex;align-items:flex-start;justify-content:center}.viewer-body[data-fit="true"] img{max-width:100%;height:auto!important;width:auto!important;max-height:100%;object-fit:contain}.viewer-footer{flex-shrink:0;margin:0;padding:9px 18px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
@media(max-width:1150px){.report-shell{grid-template-columns:195px minmax(0,1fr);gap:20px;padding:22px}.document,.gallery-section{padding:26px}.report-header{padding:25px}.topbar-inner{padding-inline:22px}.gallery{grid-template-columns:1fr}.evidence-thumb img{max-height:420px}}
@media(max-width:820px){html{scroll-padding-top:80px}.report-shell{display:block;padding:14px}.sidebar{position:static;max-height:none;margin-bottom:16px;background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:12px 14px}.sidebar>.sidebar-title,.sidebar .side-note{display:none}.sidebar nav{display:flex;flex-wrap:wrap;gap:6px}.sidebar nav>a:not(.nav-major),.sidebar details{display:none}.sidebar nav a.nav-major{padding:7px 10px;font-size:13px}.brand span{display:none}.topbar-inner{padding:10px 14px;gap:8px}.top-actions label{display:none}.top-actions button{font-size:13px;min-height:36px;padding:5px 9px}.document,.gallery-section{padding:22px 20px}.report-header{padding:22px 20px}.document h3{font-size:21px}.document h4{font-size:18px}.document p,.document li{font-size:15px}.report-header h1{font-size:28px}.viewer-head{align-items:flex-start;flex-wrap:wrap}.viewer-title{min-width:160px}.viewer-body{padding:8px}.image-dialog{width:98vw;height:96vh;max-height:96vh}.viewer-buttons{gap:6px}.control-field{min-width:130px;flex:1}.gallery-controls{padding:12px}.table-region{margin-inline:0}.evidence-thumb img{max-height:380px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}
@media print{body{background:white;color:#111;font-size:11pt}.topbar,.sidebar,.document-tools,.gallery-controls,.gallery-count,.evidence-actions,.table-hint,.jump-row{display:none!important}.report-shell{display:block;max-width:none;padding:0}.document,.report-header,.gallery-section,.report-footer{border:0;box-shadow:none;padding:0;margin:0 0 22px}.document h3{break-before:auto;margin-top:24px}.finding,.increment{break-inside:avoid-page}.table-region{overflow:visible;border-radius:0}table{font-size:9pt!important;min-width:0!important}.gallery{display:block}.evidence-card{break-inside:avoid;page-break-inside:avoid;margin-bottom:20px}.evidence-thumb img{max-height:70vh}.evidence-link{border:0;padding:0;background:none}.evidence-card[hidden]{display:block}.document a{color:#111;text-decoration:underline}.status-pill{border:1px solid #aaa}.image-dialog{display:none!important}}
"""


JS = r"""
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const reportData = JSON.parse($('report-data').textContent);
  const evidence = new Map(reportData.evidence.map(item => [item.id, item]));
  const theme = $('report-theme');
  function applyTheme(value) {
    const dark = value === 'dark' || (value === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  try { theme.value = localStorage.getItem('atlas-ux-report-theme') || 'system'; } catch (_) {}
  applyTheme(theme.value);
  theme.addEventListener('change', () => {
    applyTheme(theme.value);
    try { localStorage.setItem('atlas-ux-report-theme', theme.value); } catch (_) {}
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (theme.value === 'system') applyTheme('system'); });
  $('print-report').addEventListener('click', () => window.print());

  function downloadText(filename, text, type = 'text/plain;charset=utf-8') {
    const url = URL.createObjectURL(new Blob([text], {type}));
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  document.querySelectorAll('[data-download-document]').forEach(button => button.addEventListener('click', () => {
    const doc = reportData.documents.find(item => item.id === button.dataset.downloadDocument);
    downloadText(doc.filename, doc.markdown, 'text/markdown;charset=utf-8');
  }));
  $('download-manifest').addEventListener('click', () => downloadText('report-evidence.json', JSON.stringify(reportData.manifest, null, 2) + '\n', 'application/json;charset=utf-8'));

  const cards = [...document.querySelectorAll('.evidence-card')];
  const widthFilter = $('filter-width'), themeFilter = $('filter-theme');
  function filterGallery() {
    let count = 0;
    cards.forEach(card => {
      const visible = (!widthFilter.value || card.dataset.width === widthFilter.value) && (!themeFilter.value || card.dataset.theme === themeFilter.value);
      card.hidden = !visible; if (visible) count++;
    });
    $('gallery-count').textContent = `${count} de ${cards.length} evidências exibidas. As imagens originais permanecem incorporadas.`;
    $('gallery-empty').hidden = count !== 0;
  }
  widthFilter.addEventListener('change', filterGallery); themeFilter.addEventListener('change', filterGallery);
  $('clear-filters').addEventListener('click', () => {widthFilter.value = ''; themeFilter.value = ''; filterGallery();});
  function revealEvidence(id, focus) {
    const card = $(id); if (!card || !evidence.has(id)) return;
    if (card.hidden) {widthFilter.value = ''; themeFilter.value = ''; filterGallery();}
    if (focus) {card.scrollIntoView({block:'start'}); card.querySelector('h3').focus({preventScroll:true});}
  }
  $('evidence-jump').addEventListener('change', event => {
    if (!event.target.value) return;
    const id = event.target.value; revealEvidence(id, true); history.replaceState(null, '', '#' + id);
  });
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-evidence-link]');
    if (link) revealEvidence(link.dataset.evidenceLink, false);
  });
  window.addEventListener('hashchange', () => revealEvidence(location.hash.slice(1), false));
  revealEvidence(location.hash.slice(1), false);

  const dialog = $('image-viewer'), viewerImage = $('viewer-image'), viewerBody = $('viewer-body');
  let lastTrigger = null, current = null;
  function setFit(fit) {
    viewerBody.dataset.fit = fit ? 'true' : 'false';
    $('viewer-fit').setAttribute('aria-pressed', String(fit));
    $('viewer-natural').setAttribute('aria-pressed', String(!fit));
    $('viewer-mode').textContent = fit ? 'Imagem inteira ajustada à área disponível; arquivo original sem alteração.' : 'Tamanho original: 1 pixel da imagem = 1 CSS px. Use a rolagem para percorrer a captura inteira.';
  }
  document.querySelectorAll('[data-open-evidence]').forEach(button => button.addEventListener('click', () => {
    current = evidence.get(button.dataset.openEvidence); lastTrigger = button;
    const thumbnail = $('image-' + current.id);
    viewerImage.src = thumbnail.src; viewerImage.alt = current.id + ' — ' + current.title;
    viewerImage.style.width = current.dimensions.width + 'px'; viewerImage.style.height = current.dimensions.height + 'px';
    viewerImage.width = current.dimensions.width; viewerImage.height = current.dimensions.height;
    $('viewer-title').textContent = current.id + ' · ' + current.title;
    $('viewer-meta').textContent = `${current.dimensions.width} × ${current.dimensions.height} px · ${current.theme === 'dark' ? 'Tema escuro' : 'Tema claro'} · PNG original`;
    setFit(false); dialog.showModal(); viewerBody.scrollTop = 0; viewerBody.scrollLeft = 0;
    $('viewer-close').focus({preventScroll:true});
  }));
  $('viewer-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {event.preventDefault(); dialog.close();});
  dialog.addEventListener('close', () => {if (lastTrigger?.isConnected) lastTrigger.focus({preventScroll:true}); viewerImage.removeAttribute('src');});
  $('viewer-fit').addEventListener('click', () => setFit(true));
  $('viewer-natural').addEventListener('click', () => setFit(false));
  $('viewer-download').addEventListener('click', () => {
    if (!current) return;
    const a = document.createElement('a'); a.href = $('image-' + current.id).src; a.download = current.filename; a.click();
  });
  if ('IntersectionObserver' in window) {
    const navLinks = [...document.querySelectorAll('.sidebar a[href^="#"]')];
    const watch = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a,b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      navLinks.forEach(link => { if (link.hash === '#' + visible[0].target.id) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current'); });
    }, {rootMargin:'-90px 0px -65% 0px'});
    document.querySelectorAll('.document h3[id], #evidencias').forEach(element => watch.observe(element));
  }
})();
"""


def render_gallery(evidence):
    cards = []
    for item in evidence:
        identity, width, height = item["id"], item["dimensions"]["width"], item["dimensions"]["height"]
        theme = "Escuro" if item["theme"] == "dark" else "Claro"
        fixture = "Corpus isolado indexado pelo produto" if item["fixture"].startswith("native") else "Cenário sintético declarado"
        checked = "Confere com o manifesto da captura" if item["capture_hash_match"] else "Calculado sobre o PNG original; manifesto sem hash individual"
        cards.append(f'''<article class="evidence-card" id="{identity}" data-width="{width}" data-theme="{item['theme']}">
<button class="evidence-thumb" type="button" data-open-evidence="{identity}" aria-label="Abrir {identity} em tamanho original: {esc(item['title'])}"><img id="image-{identity}" src="{item['data_url']}" alt="{esc(identity + ' — ' + item['title'])}" width="{width}" height="{height}" loading="lazy" decoding="async"></button>
<div class="evidence-body"><p class="evidence-kicker"><strong>{identity}</strong> · {width} × {height} px · {theme}</p><h3 tabindex="-1">{esc(item['title'])}</h3><p class="evidence-note">{esc(item['note'])}</p>
<div class="evidence-actions"><button type="button" data-open-evidence="{identity}">Abrir original 1:1</button></div>
<details><summary>Origem e integridade</summary><dl><dt>Coleta</dt><dd><a href="{item['run_url']}" target="_blank" rel="noopener noreferrer">GitHub Actions · {item['run']}</a></dd><dt>Cenário</dt><dd>{fixture}</dd><dt>Arquivo</dt><dd>{esc(item['filename'])}</dd><dt>SHA-256</dt><dd><code>{item['sha256']}</code><br>{checked}.</dd><dt>Fonte</dt><dd><code>{SOURCE_COMMIT}</code></dd><dt>Aceite</dt><dd>Estudo concluído; captura não concede aceite visual nem comprova implementação da proposta.</dd></dl></details></div></article>''')
    options = "".join(f'<option value="{item["id"]}">{item["id"]} · {esc(item["title"])}</option>' for item in evidence)
    return f'''<section class="gallery-section" id="evidencias" aria-labelledby="gallery-title"><p class="eyebrow">Originais da rodada atual</p><h2 id="gallery-title">Galeria de evidências</h2>
<p class="gallery-intro">Os 24 PNGs estão incorporados neste arquivo, sem recorte, anotação ou alteração dos bytes. As miniaturas mostram a imagem inteira em escala reduzida. “Abrir original 1:1” permite percorrer a captura no tamanho original; Escape ou Fechar devolvem o foco à imagem de origem.</p>
<div class="gallery-controls"><label class="control-field" for="evidence-jump">Ir para evidência<select id="evidence-jump"><option value="">Escolher ID…</option>{options}</select></label><label class="control-field" for="filter-width">Largura da captura<select id="filter-width"><option value="">Todas as larguras</option><option value="1440">1440 px</option><option value="1024">1024 px</option><option value="390">390 px</option></select></label><label class="control-field" for="filter-theme">Tema da captura<select id="filter-theme"><option value="">Todos os temas</option><option value="light">Claro</option><option value="dark">Escuro</option></select></label><button type="button" id="clear-filters">Limpar filtros</button><button type="button" id="download-manifest">Baixar índice JSON</button></div>
<p class="gallery-count" id="gallery-count" role="status" aria-live="polite">24 de 24 evidências exibidas. As imagens originais permanecem incorporadas.</p><p class="empty-gallery" id="gallery-empty" hidden>Nenhuma captura combina com estes filtros. Use “Limpar filtros” para ver todas.</p><div class="gallery">{''.join(cards)}</div></section>'''


class StaticAudit(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.fragments, self.images, self.remote_assets = [], [], [], []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if attrs.get("href", "").startswith("#"):
            self.fragments.append(attrs["href"][1:])
        if tag == "img" and attrs.get("id", "").startswith("image-E"):
            self.images.append(attrs)
        if tag in ("img", "script", "iframe", "source") and attrs.get("src", "").startswith(("http://", "https://")):
            self.remote_assets.append(attrs["src"])
        if tag == "link" and attrs.get("rel") == "stylesheet" and attrs.get("href", "").startswith("http"):
            self.remote_assets.append(attrs["href"])


def main():
    evidence = build_evidence()
    documents, rendered, toc = [], [], []
    for identity, label, filename in DOCUMENTS:
        raw = (ROOT / filename).read_bytes()
        text = raw.decode("utf-8")
        renderer = MarkdownReport(identity)
        content = renderer.render(text)
        document = {"id": identity, "label": label, "filename": filename, "sha256": sha256(raw), "bytes": len(raw), "markdown": text, "counts": renderer.counts}
        documents.append(document)
        rendered.append(f'<section class="document" id="{identity}" aria-label="{esc(label)}"><p class="document-title-label">Documento integral</p><div class="document-tools"><button type="button" data-download-document="{identity}">Baixar Markdown original</button></div>{content}</section>')
        toc.append(f'<a class="nav-major" href="#{identity}">{label}</a>')
        for heading in renderer.headings:
            if heading["level"] == 2:
                toc.append(f'<a class="nav-sub" href="#{heading["id"]}">{esc(heading["title"])}</a>')
            elif heading["level"] == 3 and heading["title"].startswith("UX-"):
                if not toc[-1].startswith('<details') and heading["title"].startswith("UX-01"):
                    toc.append('<details><summary>Doze achados</summary>')
                toc.append(f'<a class="nav-sub" href="#{heading["id"]}">{esc(heading["title"])}</a>')
                if heading["title"].startswith("UX-12"):
                    toc.append('</details>')
    clean_evidence = [{key: value for key, value in item.items() if key != "data_url"} for item in evidence]
    manifest = {"schema_version": 1, "report": OUTPUT.name, "product_source": SOURCE_COMMIT,
                "study_status": "Concluído", "implementation_status": "A–F propostos; não implementados nesta rodada",
                "review_method": "Cinco agentes distintos; sem testes humanos e sem nova medição de tempo de tarefa",
                "image_policy": "PNGs originais incorporados sem alteração de bytes; miniaturas apenas escaladas pelo CSS",
                "documents": [{key: value for key, value in doc.items() if key != "markdown"} for doc in documents],
                "evidence": clean_evidence}
    data = {"documents": documents, "evidence": clean_evidence, "manifest": manifest}
    data_json = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    nav = ''.join(toc) + '<a class="nav-major" href="#evidencias">Evidências · E01–E24</a><a class="nav-major" href="#estado-final">Estado da entrega</a>'
    report = f'''<!doctype html><html lang="pt-BR" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="description" content="Estudo integral de navegação do Atlas, plano proposto de implementação e 24 evidências originais. Relatório offline."><title>Atlas — estudo de navegação · 5 dez 2026</title><style>{CSS}</style></head><body>
<a class="skip-link" href="#conteudo">Pular para o conteúdo</a><header class="topbar"><div class="topbar-inner"><a class="brand" href="#inicio">ATLAS <span>Estudo de navegação</span></a><div class="top-actions"><label for="report-theme">Tema do relatório</label><select id="report-theme" aria-label="Tema do relatório"><option value="system">Sistema</option><option value="light">Claro</option><option value="dark">Escuro</option></select><button type="button" id="print-report">Imprimir</button></div></div></header>
<div class="report-shell"><aside class="sidebar" aria-label="Navegação do relatório"><p class="sidebar-title">Neste relatório</p><nav>{nav}</nav><p class="side-note">Fonte de produto<br><code>{SOURCE_COMMIT[:12]}</code><br>5 de dezembro de 2026<br>Leitura completa e imagens disponíveis offline.</p></aside><main id="conteudo"><header class="report-header" id="inicio"><p class="eyebrow">Experiência, navegação e qualidade de leitura</p><h1>Atlas — estudo de navegação e experiência</h1><p>Texto integral do estudo e do plano, com evidências rastreáveis. A direção preserva a Home e os contratos de leitura existentes, e propõe corrigir destino, legibilidade, continuidade e identidade das ações.</p><div class="status-row"><span class="status-pill">Estudo concluído</span><span class="status-pill">Implementação A–F proposta</span><span class="status-pill">5 pareceres de agentes</span><span class="status-pill">24 capturas originais</span></div><div class="jump-row"><a href="#estudo">Ler o estudo</a><a href="#plano">Ler o plano</a><a href="#evidencias">Conferir evidências</a></div></header>
{''.join(rendered)}{render_gallery(evidence)}
<footer class="report-footer" id="estado-final"><p><strong>Estudo e especificação concluídos. Implementação A–F proposta.</strong> Este relatório não altera o produto e não antecipa o aceite visual do responsável.</p><p>Cinco pareceres de agentes distintos; sem entrevistas ou testes humanos, sem nova medição cronometrada de tarefas e sem declaração de conformidade global. As capturas são cenários declarados e corpus isolado, sem dados de produção do usuário.</p><p>Documento integral e PNGs preservados. Fonte examinada: <code>{SOURCE_COMMIT}</code>.</p></footer></main></div>
<dialog class="image-dialog" id="image-viewer" aria-labelledby="viewer-title" aria-describedby="viewer-mode"><header class="viewer-head"><div class="viewer-title"><h2 id="viewer-title">Evidência original</h2><p id="viewer-meta"></p></div><div class="viewer-buttons"><button type="button" id="viewer-natural" aria-pressed="true">Original 1:1</button><button type="button" id="viewer-fit" aria-pressed="false">Ajustar à janela</button><button type="button" id="viewer-download">Baixar PNG</button><button type="button" id="viewer-close" autofocus>Fechar · Esc</button></div></header><div class="viewer-body" id="viewer-body" data-fit="false" tabindex="0" role="region" aria-label="Captura original; use as setas e a rolagem para percorrer a imagem"><img id="viewer-image" alt="Evidência original"></div><p class="viewer-footer" id="viewer-mode">Tamanho original, com rolagem quando necessário.</p></dialog>
<script type="application/json" id="report-data">{data_json}</script><script>{JS}</script></body></html>'''
    audit = StaticAudit(); audit.feed(report)
    if len(audit.ids) != len(set(audit.ids)):
        raise ValueError("Duplicate HTML IDs")
    missing = sorted(set(audit.fragments) - set(audit.ids))
    if missing:
        raise ValueError(f"Missing internal destinations: {missing}")
    if audit.remote_assets or len(audit.images) != len(evidence):
        raise ValueError("Offline image inventory did not validate")
    for image, item in zip(audit.images, evidence):
        decoded = base64.b64decode(image["src"].split(",", 1)[1])
        if sha256(decoded) != item["sha256"] or png_dimensions(decoded) != (item["dimensions"]["width"], item["dimensions"]["height"]):
            raise ValueError(f"Embedded PNG integrity error: {item['id']}")
    for doc in documents:
        if doc["counts"]["headings"] != len(re.findall(r"^#{1,6} ", doc["markdown"], re.M)):
            raise ValueError(f"Heading count mismatch: {doc['filename']}")
    manifest["static_validation"] = {"unique_ids": len(audit.ids), "internal_links_valid": True, "remote_assets": 0, "embedded_pngs_hash_verified": len(audit.images), "original_markdown_embedded": True, "browser_runtime_validation": "Não executada; validação estática apenas"}
    # Keep the downloadable in-page manifest identical to the companion JSON.
    final_data_json = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    report = report.replace(data_json, final_data_json, 1)
    OUTPUT.write_text(report, encoding="utf-8")
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"html": str(OUTPUT), "bytes": OUTPUT.stat().st_size, "manifest": str(MANIFEST), "images": len(evidence), "document_stats": [d["counts"] for d in documents], "validation": manifest["static_validation"]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
