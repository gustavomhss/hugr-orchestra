import { appendFile, copyFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import type { BrowserWindow } from "electron"

type Stage = {
  label: string
  title: string
  detail: string
  facts?: readonly { label: string; value: string }[]
}

export function activityDemoPage(title: string) {
  const text = title.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text} · Activity Monitor</title>
<style>
  :root { color-scheme: dark; font: 16px system-ui, sans-serif; color: #eff6ff; background: #101824 }
  * { box-sizing: border-box }
  body { margin: 0 }
  header { display: flex; justify-content: space-between; align-items: center; gap: 1rem;
    padding: 20px 32px; border-bottom: 1px solid #314054; background: #151f2d }
  header strong { font-size: 20px }
  header span { color: #b2c1d2; font-size: 14px }
  main { padding: 38px 32px; max-width: 940px; margin: 0 auto }
  #stage { color: #8de3ca; font-weight: 650 }
  h1 { font-size: clamp(30px, 4vw, 54px); line-height: 1.05; margin: 12px 0 18px; letter-spacing: -.035em }
  #detail { max-width: 67ch; font-size: 18px; line-height: 1.5; color: #c2cfde }
  dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 26px }
  dl div { padding: 13px 16px; border: 1px solid #34445b; border-radius: 9px; background: #182333; min-width: 0 }
  dt { color: #b2c1d2; font-size: 13px }
  dd { margin: 6px 0 0; font-weight: 650; color: #f2f7ff; overflow-wrap: anywhere }
</style>
</head>
<body>
<header><strong>Orchestra · Activity Monitor</strong><span>Interface de demonstração · Desktop Linux</span></header>
<main aria-live="polite">
  <div id="stage">${text}</div>
  <h1 id="title">${text}</h1>
  <p id="detail"></p>
  <dl id="facts"></dl>
</main>
</body>
</html>`
}

export async function showActivityDemoStage(window: BrowserWindow, sessionDirectory: string, marker: string, stage: Stage) {
  if (process.env.ACTIVITY_DESKTOP_DEMO !== "1") return
  await window.webContents.executeJavaScript(`((input) => {
    document.getElementById("stage").textContent = input.label;
    document.getElementById("title").textContent = input.title;
    document.getElementById("detail").textContent = input.detail;
    const facts = document.getElementById("facts");
    facts.replaceChildren();
    for (const item of input.facts ?? []) {
      const row = document.createElement("div");
      const label = document.createElement("dt");
      label.textContent = item.label;
      const value = document.createElement("dd");
      value.textContent = item.value;
      row.append(label, value);
      facts.append(row);
    }
  })(${JSON.stringify(stage)})`)
  await appendFile(join(sessionDirectory, "activity-demo-events.jsonl"), JSON.stringify({ marker, at: Date.now() }) + "\n", { mode: 0o600 })
  console.log(`Activity demo scene: ${marker}`)
  await delay(2_000)
}

export async function saveActivityDemoEvents(sessionDirectory: string, capture: "stop" | "custody") {
  if (process.env.ACTIVITY_DESKTOP_DEMO !== "1") return
  const destination = process.env.ACTIVITY_DEMO_DIR
  if (!destination) throw new Error("Activity demo capture directory is missing")
  await copyFile(join(sessionDirectory, "activity-demo-events.jsonl"), join(destination, `${capture}.jsonl`))
}
