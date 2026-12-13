import { expect } from "bun:test"

// Observe the actual compiled server. A missing packaged tree can otherwise leave a healthy server without its roster.
export async function expectNativeRoster(address: string, password: string, home: string) {
  const agents = await fetch(new URL(`/api/agent?location[directory]=${encodeURIComponent(home)}`, address), {
    headers: { authorization: `Basic ${Buffer.from(`orchestra:${password}`).toString("base64")}` },
    signal: AbortSignal.timeout(30_000),
  })
  expect(agents.status).toBe(200)
  const roles = {
    backend: "backend-implement",
    archie: "archie-plan",
    jimmy: "jimmy-calibration",
    lucy: "lucy-review",
    patty: "patty-interface",
    rosie: "rosie-document",
    billy: "billy-controls",
    frankie: "frankie-evidence",
  }
  expect(await agents.json()).toMatchObject({
    data: expect.arrayContaining(Object.entries(roles).map(([id, name]) => expect.objectContaining({
      id,
      native: true,
      mode: "subagent",
      skills: expect.arrayContaining([expect.objectContaining({ name })]),
    }))),
  })
}
