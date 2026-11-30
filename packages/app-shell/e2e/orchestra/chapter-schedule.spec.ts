import { expect, test, type Locator, type Page } from "@playwright/test"
import {
  createTask,
  DAY,
  directory,
  HOUR,
  NOTE,
  NOTE_DEVICE,
  openSchedule,
  otherDirectory,
  setup,
  SLOT,
} from "./chapter-schedule.fixture"
import { expandAdvanced } from "./compact-navigation.fixture"

// Dates render in the browser's timezone and locale: New York proves the page does not use the host zone.
test.use({
  viewport: { width: 1440, height: 900 },
  serviceWorkers: "block",
  timezoneId: "America/New_York",
  locale: "en-US",
})
test.setTimeout(180_000)

test("a pending schedule write blocks every dismiss path and preserves its draft after refusal", async ({ page }) => {
  const api = await setup(page)
  await openSchedule(page)
  const held = Promise.withResolvers<void>()
  const state = { calls: 0, fail: true }
  await page.route((url) => url.pathname === "/api/schedule", async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    state.calls++
    await held.promise
    if (state.fail) return route.fulfill({ status: 503, json: { message: "Schedule unavailable" } })
    return route.fallback()
  })
  await page.getByRole("button", { name: "Schedule task", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Schedule task", exact: true })
  await dialog.getByLabel("Name").fill("Preserved task")
  await dialog.getByLabel("What to run").fill("Inspect the release")
  await dialog.getByLabel("Cadence").selectOption("daily")
  await dialog.getByLabel("Next run").fill("2031-01-15T09:30")
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
  await expect.poll(() => state.calls).toBe(1)
  await expectPendingSchedule(page, dialog)
  expect(state.calls).toBe(1)
  held.resolve()
  await expect(dialog.getByRole("alert")).toBeVisible()
  await expect(dialog.getByLabel("Name")).toHaveValue("Preserved task")
  await expect(dialog.getByLabel("What to run")).toHaveValue("Inspect the release")
  await expect(dialog.getByLabel("Cadence")).toHaveValue("daily")
  state.fail = false
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(state.calls).toBe(2)
  expect(api.schedule.tasks.map((task) => task.name)).toEqual(["Preserved task"])
})

test("a pending schedule edit stays attached to its draft and retries the same changes after refusal", async ({ page }) => {
  const api = await setup(page)
  await openSchedule(page)
  await createTask(page, { name: "Original task", prompt: "Inspect the release" })
  const id = api.schedule.tasks[0]!.id
  const held = Promise.withResolvers<void>()
  const state = { calls: 0, fail: true, bodies: [] as unknown[] }
  await page.route((url) => url.pathname === `/api/schedule/${id}`, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback()
    state.calls++
    state.bodies.push(route.request().postDataJSON())
    await held.promise
    if (state.fail) return route.fulfill({ status: 503, json: { message: "Update unavailable" } })
    return route.fallback()
  })
  await page
    .getByRole("article", { name: "Original task" })
    .getByRole("button", { name: "Edit", exact: true })
    .click()
  const dialog = page.getByRole("dialog", { name: "Edit Original task", exact: true })
  await dialog.getByLabel("Name").fill("Retained revision")
  await dialog.getByLabel("What to run").fill("Inspect the release and report remaining risks")
  await dialog.getByLabel("Cadence").selectOption("weekly")
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
  await expect.poll(() => state.calls).toBe(1)
  await expectPendingSchedule(page, dialog)
  await expect(dialog.getByLabel("Name")).toBeDisabled()
  expect(state.calls).toBe(1)
  held.resolve()
  await expect(dialog.getByRole("alert")).toBeVisible()
  await expect(dialog.getByLabel("Name")).toHaveValue("Retained revision")
  await expect(dialog.getByLabel("What to run")).toHaveValue("Inspect the release and report remaining risks")
  await expect(dialog.getByLabel("Cadence")).toHaveValue("weekly")
  expect(api.schedule.tasks[0]).toMatchObject({
    name: "Original task",
    prompt: "Inspect the release",
    cadence: "once",
  })
  state.fail = false
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.getByRole("article", { name: "Retained revision" })).toBeVisible()
  expect(state.calls).toBe(2)
  expect(state.bodies[1]).toEqual(state.bodies[0])
  expect(api.schedule.tasks[0]).toMatchObject({
    name: "Retained revision",
    prompt: "Inspect the release and report remaining risks",
    cadence: "weekly",
  })
})

for (const failure of ["http", "network"] as const) {
  test(`audit: schedule delete ${failure} failure retains confirmation for retry`, async ({ page }) => {
    const api = await setup(page)
    await openSchedule(page)
    await createTask(page, { name: "Keep on failure", prompt: "Inspect the release" })
    const held = Promise.withResolvers<void>()
    const fault = { fail: true, deletes: 0 }
    await page.route((url) => url.pathname.startsWith("/api/schedule/"), async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback()
      fault.deletes++
      await held.promise
      if (!fault.fail) return route.fallback()
      if (failure === "network") return route.abort("failed")
      return route.fulfill({ status: 503, json: { message: "Delete denied" } })
    })
    await page
      .getByRole("article", { name: "Keep on failure" })
      .getByRole("button", { name: "Edit", exact: true })
      .click()
    await page.getByRole("dialog").getByRole("button", { name: "Remove task", exact: true }).click()
    const confirm = page.getByRole("dialog", { name: /^Remove .*\?$/ })
    await confirm.getByRole("button", { name: "Remove task", exact: true }).click()
    await expect.poll(() => fault.deletes).toBe(1)
    await expectPendingSchedule(page, confirm)
    expect(fault.deletes).toBe(1)
    held.resolve()
    await expect(confirm.getByRole("alert")).toContainText("Could not remove Keep on failure:")
    await expect(confirm.getByRole("button", { name: "Remove task", exact: true })).toBeEnabled()
    expect(api.schedule.tasks.map((task) => task.name)).toEqual(["Keep on failure"])
    fault.fail = false
    await confirm.getByRole("button", { name: "Remove task", exact: true }).click()
    await expect(confirm).toHaveCount(0)
    await expect(page.getByRole("article", { name: "Keep on failure" })).toHaveCount(0)
    expect(api.schedule.tasks).toEqual([])
    expect(fault.deletes).toBe(2)
  })
}

test("light pt-BR: narrow removal confirmation identifies long same-named tasks by project", async ({ page }) => {
  const api = await setup(page, { scheme: "light", locale: "br" })
  await page.setViewportSize({ width: 520, height: 900 })
  const name = "Revisão semanal de credenciais e permissões para os serviços e integrações do projeto"
  api.schedule.tasks.push(
    ...[directory, otherDirectory].map((scope, index) => ({
      id: `tsk_confirmation_${index}`,
      directory: scope,
      name,
      prompt: "Revisar permissões e registrar as alterações necessárias.",
      cadence: "weekly",
      timezone: "America/New_York",
      minute: 570,
      next: SLOT,
      enabled: true,
      runs: 0,
    })),
  )
  await openSchedule(page)
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "light")
  for (const profile of ["Schedule repository", "other"]) {
    await page
      .getByRole("article", { name, exact: true })
      .getByRole("button", { name: "Editar", exact: true })
      .click()
    await page.getByRole("dialog").getByRole("button", { name: "Remover tarefa", exact: true }).click()
    const confirm = page.getByRole("dialog", { name: /^Remover .*\?$/ })
    await expect(confirm.getByRole("heading")).toContainText(name)
    await expect(confirm).toContainText(`Isto remove a tarefa de ${profile}.`)
    await expect(confirm.getByRole("button", { name: "Cancelar", exact: true })).toBeFocused()
    await expect(confirm.getByRole("button", { name: "Remover tarefa", exact: true })).toHaveClass(/danger/)
    await expect(confirm.getByRole("button", { name: "Fechar diálogo", exact: true })).toBeInViewport()
    const bounds = await confirm.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.y).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(520)
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(900)
    expect(
      await confirm.getByRole("heading").evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBe(true)
    await page.screenshot({
      path: test.info().outputPath(`schedule-confirm-light-br-narrow-${profile === "other" ? "other" : "schedule"}.png`),
    })
    await confirm.getByRole("button", { name: "Cancelar", exact: true }).click()
    await expect(confirm).toHaveCount(0)
    if (profile === "Schedule repository") {
      await page.evaluate((scope) => sessionStorage.setItem("schedule-e2e-directory", scope), otherDirectory)
      await page.reload()
      await expect(page.locator(".mx-eyebrow")).toHaveText("other · Configuração")
    }
  }
  expect(api.schedule.calls.filter((call) => call.method === "DELETE")).toEqual([])
  expect(api.schedule.tasks).toHaveLength(2)
})

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: a task is saved on the server per profile with local dates and the page runs nothing`, async ({
    page,
  }) => {
    const api = await setup(page, { scheme })
    await page.goto("/", { waitUntil: "domcontentloaded" })
    await expandAdvanced(page)
    await page.locator(".orchestra-sidebar").getByRole("button", { name: "Schedule", exact: true }).click()
    await expect(page).toHaveURL(/\/orchestra\/schedule$/)
    const view = page.locator('[data-mx-page="orchestra-schedule"]')
    await expect(view.getByRole("heading", { level: 1 })).toHaveText("Schedule")
    await expect(view.locator(".mx-eyebrow")).toHaveText("Schedule repository · Configuration")
    await expect(view.locator(".mx-empty")).toHaveText("No scheduled tasks.Create a one-off or recurring task.")
    await expect(view.locator(".mx-note").last()).toHaveText(NOTE)
    await page.screenshot({ path: test.info().outputPath(`${scheme}-empty.png`) })

    await view.getByRole("button", { name: "Schedule task", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Schedule task" })
    await expect(dialog).toBeVisible()
    // Every scheduled run is a Maestro session, so the dialog offers no agent choice.
    await expect(dialog.locator("select")).toHaveCount(1)
    await expect(dialog.getByLabel("Agent", { exact: true })).toHaveCount(0)
    await expect(dialog.locator('select[name="cadence"] option')).toHaveText(["Once", "Every hour", "Daily", "Weekly"])
    await page.screenshot({ path: test.info().outputPath(`${scheme}-dialog.png`) })
    await dialog.getByLabel("Name").fill("Daily review")
    await dialog.getByLabel("Cadence").selectOption("daily")
    await dialog.getByLabel("Next run").fill("2031-01-15T09:30")
    await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
    await expect(dialog.getByRole("alert")).toHaveText("Describe the task.")
    await dialog.getByLabel("What to run").fill("Review the changes and summarize risks.")
    await dialog.getByLabel("Next run").fill("2020-01-01T09:00")
    await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
    await expect(dialog.getByRole("alert")).toHaveText("Choose a future time.")
    expect(api.schedule.calls.filter((call) => call.method !== "GET")).toEqual([])
    await dialog.getByLabel("Next run").fill("2031-01-15T09:30")
    await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
    await expect(dialog).toHaveCount(0)

    // The task's time of day is anchored to the zone it was entered in.
    expect(api.schedule.calls.filter((call) => call.method === "POST")).toEqual([
      {
        method: "POST",
        path: "/api/schedule",
        directory,
        body: {
          name: "Daily review",
          prompt: "Review the changes and summarize risks.",
          cadence: "daily",
          next: SLOT,
          timezone: "America/New_York",
        },
      },
    ])
    const card = view.getByRole("article", { name: "Daily review" })
    await expect(card.locator(".mx-badge")).toHaveText(["Daily", "Scheduled"])
    await expect(card.locator(".mx-badge.good")).toHaveText("Scheduled")
    await expect(card).toContainText("Review the changes and summarize risks.")
    await expect(card.locator("p").nth(1)).toHaveText(/^Next: Jan 15, 2031, 9:30\sAM\s*America\/New_York · 0 runs$/)
    await expect(card.getByRole("switch", { name: "Enable Daily review" })).toHaveAttribute("aria-checked", "true")
    await page.screenshot({ path: test.info().outputPath(`${scheme}-card.png`) })

    await view.getByRole("textbox", { name: "Search scheduled tasks" }).fill("nothing like it")
    await expect(view.locator(".mx-empty")).toHaveText("No scheduled tasks match your search.")
    // Search reads the prompt as well as the name, ignoring case.
    await view.getByRole("textbox", { name: "Search scheduled tasks" }).fill("SUMMARIZE")
    await expect(card).toBeVisible()

    await page.reload()
    await expect(view.getByRole("article", { name: "Daily review" })).toBeVisible()
    await page.evaluate((other) => sessionStorage.setItem("schedule-e2e-directory", other), otherDirectory)
    await page.reload()
    await expect(view.locator(".mx-eyebrow")).toHaveText("other · Configuration")
    await expect(view.locator(".mx-empty")).toHaveText("No scheduled tasks.Create a one-off or recurring task.")
    await page.evaluate(() => sessionStorage.removeItem("schedule-e2e-directory"))
    await page.reload()
    await expect(view.getByRole("article", { name: "Daily review" })).toBeVisible()
    expect(api.attempts).toBe(0)
    expect(api.prompts).toEqual([])
  })
}

test("Run now asks the server to run the task, opens its session and shows the recorded run", async ({ page }) => {
  const api = await setup(page)
  await openSchedule(page)
  await createTask(page, { name: "Release notes", prompt: "Draft the release notes." })
  const card = page.getByRole("article", { name: "Release notes" })
  await card.getByRole("button", { name: "Run now", exact: true }).click()

  await expect(page).toHaveURL(/\/session\/ses_schedule_run_1$/)
  const id = api.schedule.tasks[0]!.id
  expect(api.schedule.calls.filter((call) => call.path.endsWith("/run"))).toEqual([
    { method: "POST", path: `/api/schedule/${id}/run`, directory },
  ])
  // The server admits the prompt; the page creates no session and sends no prompt itself.
  expect(api.attempts).toBe(0)
  expect(api.prompts).toEqual([])

  await openSchedule(page)
  const recorded = page.getByRole("article", { name: "Release notes" })
  // A one-off task pauses after it runs and keeps its time.
  await expect(recorded.locator(".mx-badge")).toHaveText(["Once", "Paused"])
  await expect(recorded.getByRole("switch")).toHaveAttribute("aria-checked", "false")
  await expect(recorded.locator("p").nth(1)).toHaveText(/^Next: Jan 15, 2031, 9:30\sAM\s*America\/New_York · 1 run$/)
  await expect(recorded.locator(".mx-note")).toHaveText(
    /^Last: \d{1,2}\/\d{1,2}\/\d{4}, \d{1,2}:\d{2}:\d{2}\s[AP]M · Open session$/,
  )
  await page.screenshot({ path: test.info().outputPath("dark-after-run.png") })
  await recorded.getByRole("button", { name: "Open session", exact: true }).click()
  await expect(page).toHaveURL(/\/session\/ses_schedule_run_1$/)
})

test("a rejected Run now shows the server's reason, records nothing and can be retried", async ({ page }) => {
  const api = await setup(page)
  await openSchedule(page)
  await createTask(page, { name: "Release notes", prompt: "Draft the release notes." })
  const card = page.getByRole("article", { name: "Release notes" })
  api.schedule.runError = "Session store is unavailable"
  await card.getByRole("button", { name: "Run now", exact: true }).click()
  await expect(page.locator('[data-mx-page="orchestra-schedule"] > .mx-inner > .mx-error')).toHaveText(
    "Could not run Release notes: Session store is unavailable",
  )
  await expect(page).toHaveURL(/\/orchestra\/schedule$/)
  await expect(card.locator("p").nth(1)).toContainText("0 runs")
  await expect(card.locator(".mx-badge")).toHaveText(["Once", "Scheduled"])
  await expect(card.locator(".mx-note")).toHaveCount(0)

  api.schedule.runError = undefined
  await card.getByRole("button", { name: "Run now", exact: true }).click()
  await expect(page).toHaveURL(/\/session\/ses_schedule_run_1$/)
  expect(api.schedule.calls.filter((call) => call.path.endsWith("/run"))).toHaveLength(2)
  expect(api.attempts).toBe(0)
})

test("the server runs due tasks while the page is open; the page shows what it recorded and runs nothing", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2031-01-15T09:00:00-05:00") })
  const api = await setup(page)
  await openSchedule(page)
  await createTask(page, { name: "Hourly check", prompt: "Check the build.", cadence: "hourly" })
  await createTask(page, { name: "Weekly sweep", prompt: "Sweep stale branches.", cadence: "weekly" })
  const hourly = page.getByRole("article", { name: "Hourly check" })
  const weekly = page.getByRole("article", { name: "Weekly sweep" })

  // Past the slot with the page open: the page starts nothing itself and still shows the last server record.
  await page.clock.fastForward("31:00")
  await page.clock.runFor(15_000)
  expect(api.attempts).toBe(0)
  expect(api.prompts).toEqual([])
  await expect(hourly.locator("p").nth(1)).toHaveText(/^Next: Jan 15, 2031, 9:30\sAM\s*America\/New_York · 0 runs$/)

  // What the server's scheduler records: one run admitted, one run that failed, and an overtaken slot.
  api.sessions.push({
    id: "ses_scheduled_run",
    directory,
    agent: "maestro",
    title: "Hourly check",
    time: { created: 1, updated: 1 },
  })
  Object.assign(api.schedule.tasks[0]!, {
    runs: 1,
    next: SLOT + HOUR,
    last: { outcome: "started", time: SLOT + 1_000, slot: SLOT, sessionID: "ses_scheduled_run" },
  })
  Object.assign(api.schedule.tasks[1]!, {
    next: SLOT + 7 * DAY,
    missed: SLOT - 7 * DAY,
    last: { outcome: "failed", time: SLOT + 1_000, slot: SLOT, error: "Session store is unavailable" },
  })
  await page.clock.runFor(15_000)
  await expect(hourly.locator("p").nth(1)).toHaveText(/^Next: Jan 15, 2031, 10:30\sAM\s*America\/New_York · 1 run$/)
  await expect(hourly.locator(".mx-note")).toHaveText(/^Last: 1\/15\/2031, 9:30:01\sAM · Open session$/)
  await expect(weekly.locator("p").nth(1)).toHaveText(/^Next: Jan 22, 2031, 9:30\sAM\s*America\/New_York · 0 runs$/)
  await expect(weekly.locator(".schedule-missed")).toHaveText(/^Missed: Jan 8, 2031, 9:30\sAM$/)
  await expect(weekly.locator(".mx-error p")).toHaveText(
    /^The last run failed on 1\/15\/2031, 9:30:01\sAM\. Run it again, or edit the task if it keeps failing\.$/,
  )
  await expect(weekly.locator(".mx-error pre")).toHaveText("Session store is unavailable")
  await expect(weekly.getByRole("button", { name: "Open session", exact: true })).toHaveCount(0)
  await expect(page.locator(".mx-note").last()).toHaveText(NOTE)
  await page.screenshot({ path: test.info().outputPath("dark-server-runs.png") })

  await hourly.getByRole("button", { name: "Open session", exact: true }).click()
  await expect(page).toHaveURL(/\/session\/ses_scheduled_run$/)
  expect(api.attempts).toBe(0)
})

test("pausing, resuming a one-off with a new time, and removing are saved on the server", async ({ page }) => {
  await page.clock.install({ time: new Date("2031-01-15T09:00:00-05:00") })
  const api = await setup(page)
  await openSchedule(page)
  await createTask(page, { name: "Later once", prompt: "Tag the release.", date: "2031-01-15T09:45" })
  const id = `/api/schedule/${api.schedule.tasks[0]!.id}`
  const once = page.getByRole("article", { name: "Later once" })
  await once.getByRole("switch", { name: "Enable Later once" }).click()
  await expect(once.locator(".mx-badge")).toHaveText(["Once", "Paused"])

  // Past its time while paused: resuming a one-off asks for a new time instead of running it.
  await page.clock.fastForward("50:00")
  await once.getByRole("switch", { name: "Enable Later once" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit Later once" })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel("Next run").fill("2031-01-15T10:00")
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(once.locator(".mx-badge")).toHaveText(["Once", "Scheduled"])
  await expect(once.locator("p").nth(1)).toHaveText(/^Next: Jan 15, 2031, 10:00\sAM\s*America\/New_York · 0 runs$/)

  await once.getByRole("button", { name: "Edit", exact: true }).click()
  await page.getByRole("dialog", { name: "Edit Later once" }).getByRole("button", { name: "Remove task" }).click()
  await page.getByRole("dialog", { name: /^Remove .*\?$/ }).getByRole("button", { name: "Remove task" }).click()
  await expect(page.locator(".mx-empty")).toHaveText("No scheduled tasks.Create a one-off or recurring task.")

  expect(api.schedule.calls.filter((call) => call.method === "PATCH" || call.method === "DELETE")).toEqual([
    { method: "PATCH", path: id, directory, body: { enabled: false } },
    {
      method: "PATCH",
      path: id,
      directory,
      body: {
        name: "Later once",
        prompt: "Tag the release.",
        cadence: "once",
        next: Date.parse("2031-01-15T10:00:00-05:00"),
        timezone: "America/New_York",
        enabled: true,
      },
    },
    { method: "DELETE", path: id, directory },
  ])
  expect(api.attempts).toBe(0)
})

test("tasks saved on this device move to the server once, with their history", async ({ page }) => {
  await page.clock.install({ time: new Date("2031-01-15T09:00:00-05:00") })
  const api = await setup(page, { legacy: true })
  await openSchedule(page)
  await createTask(page, { name: "Hourly check", prompt: "Check the build.", cadence: "hourly" })
  await createTask(page, { name: "Later once", prompt: "Tag the release.", date: "2031-01-15T09:45" })
  await expect(page.locator(".mx-note").last()).toHaveText(NOTE_DEVICE)
  // A run from the device gives the task history to carry over.
  await page
    .getByRole("article", { name: "Hourly check" })
    .getByRole("button", { name: "Run now", exact: true })
    .click()
  await expect(page).toHaveURL(/\/session\/ses_schedule_1$/)

  // The server now supports scheduled tasks; two windows of the profile open at once.
  api.schedule.supported = true
  const other = await page.context().newPage()
  await setup(other, {}, api)
  await Promise.all([openSchedule(page), openSchedule(other)])
  for (const view of [page, other]) {
    await expect(view.locator("article")).toHaveText([/^Hourly check/, /^Later once/])
    await expect(view.locator(".mx-note").last()).toHaveText(NOTE)
  }
  // Both windows may send a task; reusing its device ID adopts the one the server already has.
  expect(api.schedule.tasks.map((task) => task.name)).toEqual(["Hourly check", "Later once"])
  const creates = api.schedule.calls.filter((call) => call.method === "POST" && call.path === "/api/schedule")
  expect(new Set(creates.map((call) => call.body?.id))).toEqual(new Set(api.schedule.tasks.map((task) => task.id)))
  expect(creates.find((call) => call.body?.name === "Hourly check")?.body).toEqual({
    id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    name: "Hourly check",
    prompt: "Check the build.",
    cadence: "hourly",
    next: SLOT,
    timezone: "America/New_York",
    minute: 570,
    enabled: true,
    history: { runs: 1, last: { time: expect.any(Number), sessionID: "ses_schedule_1" } },
  })
  expect(creates.find((call) => call.body?.name === "Later once")?.body).toMatchObject({
    minute: 585,
    history: { runs: 0 },
  })
  const hourly = page.getByRole("article", { name: "Hourly check" })
  await expect(hourly.locator("p").nth(1)).toContainText("1 run")
  await expect(hourly.locator(".mx-note")).toHaveText(/^Last: .* · Open session$/)

  // The device list is empty now: reopening sends nothing more to move, and the page runs nothing itself.
  const sent = creates.length
  await other.close()
  await openSchedule(page)
  await expect(page.locator("article")).toHaveText([/^Hourly check/, /^Later once/])
  await page.clock.fastForward("50:00")
  await page.clock.runFor(15_000)
  expect(api.schedule.calls.filter((call) => call.method === "POST" && call.path === "/api/schedule")).toHaveLength(
    sent,
  )
  expect(api.attempts).toBe(1)
})

test("edit keeps the task, dialogs dismiss without saving, and remove asks first", async ({ page }) => {
  const api = await setup(page)
  await openSchedule(page)
  await createTask(page, { name: "Weekly sweep", prompt: "Sweep stale branches.", cadence: "weekly" })
  const card = page.getByRole("article", { name: "Weekly sweep" })
  const edit = page.getByRole("dialog", { name: "Edit Weekly sweep" })

  // A dialog opened before the previous one's close event lands must still open and stay open.
  await page.getByRole("button", { name: "Schedule task", exact: true }).click()
  const add = page.getByRole("dialog", { name: "Schedule task" })
  await add.getByLabel("Name").fill("Second sweep")
  await add.getByLabel("What to run").fill("Sweep again.")
  await add.getByLabel("Next run").fill("2031-01-16T09:30")
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('dialog[open] button[type="submit"]')?.click()
    const article = [...document.querySelectorAll("article")].find((item) => item.textContent?.includes("Weekly sweep"))
    ;[...(article?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Edit")?.click()
  })
  await expect(edit).toBeVisible()
  await expect(page.getByRole("article", { name: "Second sweep" })).toBeVisible()
  await expect(page.locator("dialog")).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(edit).toHaveCount(0)

  await card.getByRole("button", { name: "Edit", exact: true }).click()
  await expect(edit.getByLabel("Name")).toHaveValue("Weekly sweep")
  await expect(edit.getByLabel("What to run")).toHaveValue("Sweep stale branches.")
  await expect(edit.getByLabel("Cadence")).toHaveValue("weekly")
  await expect(edit.getByLabel("Agent", { exact: true })).toHaveCount(0)
  await expect(edit.getByLabel("Next run")).toHaveValue("2031-01-15T09:30")
  await edit.getByLabel("Name").fill("Discarded name")
  await page.keyboard.press("Escape")
  await expect(edit).toHaveCount(0)
  await card.getByRole("button", { name: "Edit", exact: true }).click()
  await edit.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(edit).toHaveCount(0)
  await card.getByRole("button", { name: "Edit", exact: true }).click()
  await edit.getByRole("button", { name: "Close dialog", exact: true }).click()
  await expect(edit).toHaveCount(0)
  await expect(page.getByRole("article", { name: "Discarded name" })).toHaveCount(0)
  expect(api.schedule.calls.filter((call) => call.method === "PATCH")).toEqual([])

  await card.getByRole("button", { name: "Edit", exact: true }).click()
  await edit.getByLabel("Cadence").selectOption("hourly")
  await edit.getByRole("button", { name: "Schedule", exact: true }).click()
  await expect(edit).toHaveCount(0)
  await expect(card.locator(".mx-badge")).toHaveText(["Every hour", "Scheduled"])
  expect(api.schedule.calls.filter((call) => call.method === "PATCH").map((call) => call.body)).toEqual([
    {
      name: "Weekly sweep",
      prompt: "Sweep stale branches.",
      cadence: "hourly",
      next: SLOT,
      timezone: "America/New_York",
    },
  ])

  await card.getByRole("button", { name: "Edit", exact: true }).click()
  await edit.getByRole("button", { name: "Remove task", exact: true }).click()
  const confirm = page.getByRole("dialog", { name: /^Remove .*\?$/ })
  await expect(confirm.getByRole("heading")).toContainText("Weekly sweep")
  await expect(confirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused()
  await expect(confirm.getByRole("button", { name: "Remove task", exact: true })).toHaveClass(/danger/)
  await expect(confirm).toContainText("Its configuration is removed from this project.")
  await expect(confirm).toContainText("This removes the task from Schedule repository.")
  await page.screenshot({ path: test.info().outputPath("dark-confirm.png") })
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(card).toBeVisible()
  await card.getByRole("button", { name: "Edit", exact: true }).click()
  await edit.getByRole("button", { name: "Remove task", exact: true }).click()
  await confirm.getByRole("button", { name: "Remove task", exact: true }).click()
  await expect(confirm).toHaveCount(0)
  await expect(card).toHaveCount(0)
  await expect(page.locator("article")).toHaveText([/^Second sweep/])
  await page.reload()
  await expect(page.locator("article")).toHaveText([/^Second sweep/])
  const second = page.getByRole("article", { name: "Second sweep" })
  await second.getByRole("button", { name: "Edit", exact: true }).click()
  await page.getByRole("dialog", { name: "Edit Second sweep" }).getByRole("button", { name: "Remove task" }).click()
  await page.getByRole("dialog", { name: /^Remove .*\?$/ }).getByRole("button", { name: "Remove task" }).click()
  await expect(page.locator(".mx-empty")).toHaveText("No scheduled tasks.Create a one-off or recurring task.")
  await page.reload()
  await expect(page.locator(".mx-empty")).toHaveText("No scheduled tasks.Create a one-off or recurring task.")
  expect(api.schedule.calls.filter((call) => call.method === "DELETE")).toHaveLength(2)
  expect(api.attempts).toBe(0)
})

test("an unreachable schedule API says so and runs nothing from the page", async ({ page }) => {
  const api = await setup(page)
  api.schedule.unavailable = true
  await openSchedule(page)
  await expect(page.locator(".mx-empty")).toHaveText("Could not load scheduled tasks from the server. Retry")
  await expect(page.locator(".mx-note")).toHaveCount(0)
  api.schedule.unavailable = false
  await page.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(page.locator(".mx-empty")).toHaveText("No scheduled tasks.Create a one-off or recurring task.")
  expect(api.attempts).toBe(0)
})

test("a failed poll keeps the loaded tasks under a banner with Retry", async ({ page }) => {
  await page.clock.install({ time: new Date("2031-01-15T09:00:00-05:00") })
  const api = await setup(page)
  await openSchedule(page)
  await createTask(page, { name: "Later once", prompt: "Tag the release.", date: "2031-01-15T09:45" })
  const task = page.getByRole("article", { name: "Later once" })
  await expect(task).toBeVisible()

  api.schedule.unavailable = true
  await page.clock.runFor(15_000)
  const banner = page.getByRole("alert").filter({ hasText: "The list below may be out of date." })
  await expect(banner).toBeVisible()
  await expect(task).toBeVisible()

  api.schedule.unavailable = false
  await banner.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(banner).toHaveCount(0)
  await expect(task).toBeVisible()
})

async function expectPendingSchedule(page: Page, dialog: Locator) {
  await expect(dialog.getByRole("button", { name: "Applying…", exact: true })).toBeDisabled()
  await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeDisabled()
  await expect(dialog.getByRole("button", { name: "Close dialog", exact: true })).toBeDisabled()
  await expect(dialog.locator("form")).toHaveAttribute("aria-busy", "true")
  await page.keyboard.press("Escape")
  await dialog.dispatchEvent("cancel", { cancelable: true })
  await page.mouse.click(2, 2)
  await dialog.locator("form").dispatchEvent("submit", { cancelable: true })
  await expect(dialog).toBeVisible()
}
