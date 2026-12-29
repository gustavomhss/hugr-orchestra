import { describe, expect, test } from "bun:test"
import { createComponent, render } from "solid-js/web"
import type { ProtectedContextSnapshot } from "@orchestra/session-ui/transcript-model"
import { solidDom } from "./solid-dom"

const { MessageDivider }: typeof import("../../session-ui/src/components/message-divider") = await import(
  solidDom("../../session-ui/src/components/message-divider", import.meta.dir),
)
const quote = "🧪 Keep <img src=x onerror=alert(1)> & café local."
const expected: ProtectedContextSnapshot = {
  ownerKind: "human",
  items: [
    { id: "m1", section: "rules", quote },
    { id: "m2", section: "decisions", by: "user", quote },
    { id: "m3", section: "decisions", by: "agreed", quote },
  ],
}

describe("existing Chat marker historical disclosure (actual Solid DOM)", () => {
  test("collapsed by default, bounded pagination, owner roles, literal escaped quote and historical label", () => {
    const items: ProtectedContextSnapshot["items"] = [
      ...expected.items, ...Array.from({ length: 9 }, (_, i) => ({ id: "m" + (i + 6), section: "rules" as const, quote: "exact " + i })),
    ]
    const mount = document.createElement("div")
    document.body.append(mount)
    const dispose = render(() => createComponent(MessageDivider, { label: "Session compacted", snapshot: { ...expected, items } }), mount)
    try {
      const disclosure = mount.querySelector("details")!
      expect(disclosure.open).toBe(false)
      expect(disclosure.querySelector("summary")!.textContent).toBe("Protected context at checkpoint (12)")
      expect(mount.querySelectorAll("blockquote")).toHaveLength(0)
      disclosure.open = true
      disclosure.dispatchEvent(new Event("toggle"))
      expect(mount.textContent).toContain("Historical snapshot, not the current rule list.")
      expect(mount.textContent).toContain("Owner: user")
      expect(mount.textContent).toContain("m1 · Rule")
      expect(mount.textContent).toContain("m2 · Owner decision")
      expect(mount.textContent).toContain("m3 · Agreed decision")
      expect(mount.querySelector("blockquote")!.textContent).toBe(quote)
      expect(mount.querySelector("img,script")).toBeNull()
      expect(mount.querySelectorAll("blockquote")).toHaveLength(8)
      expect(mount.textContent).toContain("1–8 of 12")
      const [back, next] = [...mount.querySelectorAll("button")]
      expect(back!.disabled).toBe(true)
      expect(next!.disabled).toBe(false)
      next!.click()
      expect(mount.querySelectorAll("blockquote")).toHaveLength(4)
      expect(mount.textContent).toContain("9–12 of 12")
      expect(next!.disabled).toBe(true)
      expect(back!.disabled).toBe(false)
      back!.click()
      expect(mount.querySelectorAll("blockquote")).toHaveLength(8)
      disclosure.open = false
      disclosure.dispatchEvent(new Event("toggle"))
      expect(mount.querySelectorAll("blockquote")).toHaveLength(0)
    } finally { dispose(); mount.remove() }
  })

  test("legacy divider unchanged, valid empty checkpoint is explicit and delegator labelled", () => {
    const mount = document.createElement("div")
    const dispose = render(() => [createComponent(MessageDivider, { label: "Legacy" }),
      createComponent(MessageDivider, { label: "Typed", snapshot: { ownerKind: "delegator", items: [] } })], mount)
    try {
      expect(mount.querySelectorAll("details")).toHaveLength(1)
      expect(mount.querySelector("summary")!.textContent).toBe("Protected context at checkpoint (0)")
      const disclosure = mount.querySelector("details")!
      disclosure.open = true
      disclosure.dispatchEvent(new Event("toggle"))
      expect(mount.textContent).toContain("Owner: delegator")
      expect(mount.textContent).toContain("No protected rules or decisions in this checkpoint.")
      expect(mount.querySelectorAll("button,blockquote")).toHaveLength(0)
    } finally { dispose() }
  })

  test("real app language provider supplies the Brazilian Portuguese snapshot copy and preserves the quote", async () => {
    const { PlatformProvider }: typeof import("@/context/platform") = await import(solidDom("@/context/platform", import.meta.dir))
    const { LanguageProvider, useLanguage, loadLocaleDict }: typeof import("@/context/language") = await import(
      solidDom("@/context/language", import.meta.dir),
    )
    const { I18nProvider }: typeof import("@orchestra/ui/context/i18n") = await import(solidDom("@orchestra/ui/context/i18n", import.meta.dir))
    await loadLocaleDict("br")
    const mount = document.createElement("div")
    document.body.append(mount)
    const dispose = render(() => createComponent(PlatformProvider, {
      value: { platform: "web", openExternal() {}, async restart() {}, async notify() {} },
      get children() { return createComponent(LanguageProvider, {
        locale: "br",
        get children() {
          const language = useLanguage()
          language.setLocale("br")
          return createComponent(I18nProvider, {
            value: { locale: language.intl, layoutLocale: language.layoutLocale, t: language.t, plural: language.plural },
            get children() { return createComponent(MessageDivider, { label: "Sessão compactada", snapshot: expected }) },
          })
        },
      }) },
    }), mount)
    try {
      expect(mount.querySelector("summary")!.textContent).toBe("Contexto protegido no checkpoint (3)")
      const disclosure = mount.querySelector("details")!
      disclosure.open = true
      disclosure.dispatchEvent(new Event("toggle"))
      expect(mount.textContent).toContain("Registro histórico, não é a lista de regras atual.")
      expect(mount.textContent).toContain("Responsável: usuário")
      expect(mount.textContent).toContain("m1 · Regra")
      expect(mount.querySelector("blockquote")!.textContent).toBe(quote)
    } finally { dispose(); mount.remove() }
  })
})
