import { expect, test } from "bun:test"
import { configureUpdater, createUpdaterBackendLoader } from "./updater-backend"

test("the first operation shares one load and configures the actual updater policy once", async () => {
  const backend = {
    logger: null,
    channel: "beta",
    allowPrerelease: true,
    allowDowngrade: true,
    autoDownload: true,
    autoInstallOnAppQuit: true,
  }
  const loading = Promise.withResolvers<typeof backend>()
  const calls = { load: 0, configure: 0 }
  const get = createUpdaterBackendLoader(() => {
    calls.load++
    return loading.promise
  }, (value) => {
    calls.configure++
    configureUpdater(value, null)
  })

  expect(calls).toEqual({ load: 0, configure: 0 })
  const first = get()
  const second = get()
  expect(calls.load).toBe(1)
  loading.resolve(backend)
  expect(await first).toBe(backend)
  expect(await second).toBe(backend)
  expect(await get()).toBe(backend)
  expect(calls).toEqual({ load: 1, configure: 1 })
  expect(backend).toEqual({
    logger: null,
    channel: "latest",
    allowPrerelease: false,
    allowDowngrade: false,
    autoDownload: false,
    autoInstallOnAppQuit: false,
  })
})

test("a failed load is reported to every waiter and the next operation retries", async () => {
  const failure = new Error("backend unavailable")
  const loading = Promise.withResolvers<object>()
  const backend = {}
  const calls = { load: 0, configure: 0 }
  const get = createUpdaterBackendLoader(() => {
    calls.load++
    return calls.load === 1 ? loading.promise : Promise.resolve(backend)
  }, () => { calls.configure++ })
  const first = get()
  const second = get()
  loading.reject(failure)
  expect(await Promise.allSettled([first, second])).toEqual([
    { status: "rejected", reason: failure },
    { status: "rejected", reason: failure },
  ])
  expect(await get()).toBe(backend)
  expect(await get()).toBe(backend)
  expect(calls).toEqual({ load: 2, configure: 1 })
})
