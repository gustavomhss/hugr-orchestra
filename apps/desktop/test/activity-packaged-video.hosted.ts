import assert from "node:assert/strict"
import { lstat, rm } from "node:fs/promises"

const startupTimeout = 8_000
const completionTimeout = 12_000

export async function startActivityVideo(window: string, output: string): Promise<{ finish(): Promise<void>; discard(): Promise<void> }> {
  const display = process.env.DISPLAY
  const authority = process.env.XAUTHORITY
  const path = process.env.PATH
  assert.ok(display && authority && path, "hosted X11 recording credentials are unavailable")
  assert.match(window, /^(?:[0-9]+|0x[0-9a-f]+)$/i, "Weston window XID is invalid")
  assert.ok(Bun.which("ffmpeg") && Bun.which("ffprobe") && Bun.which("xdotool"), "hosted video tools are unavailable")
  assert.ok(output.toLowerCase().endsWith(".mp4"), "activity demo output must be MP4")
  const authorityFile = await lstat(authority)
  assert.ok(authorityFile.isFile() && authorityFile.uid === 0 && (authorityFile.mode & 0o077) === 0,
    "outer X11 authority must be a private root-owned file")
  assert.equal(await Bun.file(output).exists(), false, "activity demo video output already exists")

  const env = { PATH: path, DISPLAY: display, XAUTHORITY: authority }
  const geometry = Bun.spawn(["xdotool", "getwindowgeometry", "--shell", window], { stdout: "pipe", stderr: "ignore", env })
  const [geometryText, geometryExit] = await within(Promise.all([
    new Response(geometry.stdout).text(), within(geometry.exited, 3_000),
  ]), 3_500).catch(async () => {
    geometry.kill("SIGKILL")
    await within(geometry.exited, 1_000).catch(() => undefined)
    throw new Error("could not inspect the Weston capture window in time")
  })
  assert.equal(geometryExit, 0, "could not inspect the Weston capture window")
  const width = Number(geometryText.match(/^WIDTH=(\d+)$/m)?.[1])
  const height = Number(geometryText.match(/^HEIGHT=(\d+)$/m)?.[1])
  assert.ok(Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0,
    "Weston capture window has invalid dimensions")

  const recorder = Bun.spawn([
    "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin",
    "-f", "x11grab", "-framerate", "12", "-window_id", window, "-i", display,
    "-an", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "2", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    "-progress", "pipe:1", "-stats_period", "0.1", output,
  ], { stdin: "pipe", stdout: "pipe", stderr: "ignore", env })
  const reader = recorder.stdout.getReader()
  let markFirstFrame!: () => void
  let failFirstFrame!: (error: Error) => void
  const firstFrame = new Promise<void>((resolve, reject) => {
    markFirstFrame = resolve
    failFirstFrame = reject
  })
  let observedFirstFrame = false
  void (async () => {
    const decoder = new TextDecoder()
    let pending = ""
    while (true) {
      const next = await reader.read()
      if (next.done) throw new Error("capture ended before its first frame")
      pending += decoder.decode(next.value, { stream: true })
      const lines = pending.split("\n")
      pending = lines.pop() ?? ""
      if (!observedFirstFrame && lines.some((line) => /^frame=\s*[1-9][0-9]*\s*$/.test(line))) {
        observedFirstFrame = true
        markFirstFrame()
      }
    }
  })().catch(() => failFirstFrame(new Error("activity video recorder failed before its first frame")))
  try {
    await within(Promise.race([
      firstFrame,
      recorder.exited.then(() => { throw new Error("activity video recorder exited before its first frame") }),
    ]), startupTimeout).catch(() => {
      throw new Error("activity video recorder did not produce its first frame in time")
    })
  } catch (error) {
    recorder.kill("SIGINT")
    try {
      await within(recorder.exited, completionTimeout)
    } catch {
      recorder.kill("SIGKILL")
      await within(recorder.exited, 3_000).catch(() => undefined)
    }
    await rm(output, { force: true })
    throw error
  }

  let completion: Promise<void> | undefined
  let discarded = false
  return {
    finish() {
      if (discarded) return Promise.reject(new Error("activity video was discarded"))
      completion ??= (async () => {
        assert.equal(recorder.exitCode, null, "activity recording must remain live through all four flows")
        assert.equal(recorder.signalCode, null, "activity recording must remain live through all four flows")
        recorder.kill("SIGINT")
        try {
          await within(recorder.exited, completionTimeout)
        } catch (error) {
          recorder.kill("SIGKILL")
          await within(recorder.exited, 3_000).catch(() => undefined)
          throw error
        }
        const probe = Bun.spawn([
          "ffprobe", "-v", "error", "-select_streams", "v:0",
          "-show_entries", "stream=codec_name,pix_fmt,width,height:format=duration", "-of", "json", output,
        ], { stdout: "pipe", stderr: "ignore", env: { PATH: path } })
        const [report, probeExit] = await within(Promise.all([
          new Response(probe.stdout).text(), within(probe.exited, 5_000),
        ]), 5_500).catch(async (error: unknown) => {
          probe.kill("SIGKILL")
          await within(probe.exited, 1_000).catch(() => undefined)
          throw error
        })
        assert.equal(probeExit, 0, "ffprobe could not validate the activity demo video")
        const metadata = JSON.parse(report) as {
          streams?: { codec_name?: string; pix_fmt?: string; width?: number; height?: number }[]
          format?: { duration?: string }
        }
        const stream = metadata.streams?.[0]
        assert.equal(stream?.codec_name, "h264", "activity demo video must use H.264")
        assert.equal(stream?.pix_fmt, "yuv420p", "activity demo video must use yuv420p")
        assert.equal(stream?.width, width, "activity demo video width must match the Weston window")
        assert.equal(stream?.height, height, "activity demo video height must match the Weston window")
        assert.ok(Number(metadata.format?.duration) >= 15, "activity demo video duration is too short to review")
      })().catch(async (error: unknown) => {
        await rm(output, { force: true })
        throw error
      })
      return completion
    },
    async discard() {
      discarded = true
      if (!completion) {
        recorder.kill("SIGINT")
        try {
          await within(recorder.exited, completionTimeout)
        } catch {
          recorder.kill("SIGKILL")
          await within(recorder.exited, 3_000).catch(() => undefined)
        }
      }
      await completion?.catch(() => undefined)
      await rm(output, { force: true })
    },
  }
}

async function within<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("hosted video process did not finish in time")), milliseconds)
    promise.then((value) => {
      clearTimeout(timer)
      resolve(value)
    }, (error: unknown) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}
