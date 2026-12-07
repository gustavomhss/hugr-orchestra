import { request } from "node:http"
import { Option } from "effect"
import { ActivityStopBootstrap } from "@orchestra/core/activity-stop-bootstrap"
import { ActivityStopLocalTrust } from "@orchestra/core/activity-stop-local-trust"
import type { ActivityStopQueryAuthority } from "@orchestra/core/activity-stop-query-authority"
import { ActivityArm } from "@orchestra/schema/activity-arm"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { ActivityStop } from "@orchestra/schema/activity-stop"
import { ActivityStopQuery } from "@orchestra/schema/activity-stop-query"
import { ActivityEmpty } from "@orchestra/schema/activity-empty"
import { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import { ActivityApply } from "@orchestra/schema/activity-apply"
import { ActivityMove } from "@orchestra/schema/activity-move"
import { ActivityRestore } from "@orchestra/schema/activity-restore"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import type { ActivityApplyClient, ActivityArmClient, ActivityEmptyClient, ActivityFreezeClient, ActivityRestoreClient, ActivityMoveClient, ActivityStopClient } from "./activity-arm-ipc"
import type { ActivityAttestationClient } from "./activity-attestation-ipc"
import type { ActivityStopQueryConfirmationSession } from "./activity-stop-query-confirmation"
import type { ActivityCustody } from "./activity-custody"

// The supervisor owns these live references. Clients capture and recheck only the authority their regime permits.
export function createOwnedActivity(input: {
  state: {
    readonly child: object | undefined
    readonly generation: AbortController | undefined
    readonly activity: Promise<ActivityCustody["signer"] | undefined> | undefined
    readonly activitySession: { readonly id: string } | undefined
    readonly stopCredential: Promise<{ pid: number; startTicks: string; socketIdentity: string } | undefined> | undefined
    readonly stopReady: boolean
    readonly stopping: boolean
  }
  options: {
    custody?: ActivityCustody
    custodyRequired?: boolean
    privateActivityHumanID?: string
    privateActivityOwnerID?: string
    activityStopQueryHarness?: boolean
  }
  hostname: string
  port: number
  url: string
  env: Record<string, string | undefined>
}) {
  const state = input.state
  const options = input.options
  const HOSTNAME = input.hostname
  const port = input.port
  const url = input.url
  const env = input.env

  const issueStopCredential = async (input: { sidecarSessionID: string; pid: number; startTicks: string; previewDigest: string; expiresAt: number }, socketIdentity: string, current: () => boolean, signal: AbortSignal) => {
    const custody = options.custody
    if (!custody || !current() || await ActivityStopLocalTrust.socketIdentity(custody.socketPath) !== socketIdentity ||
      await ActivityStopLocalTrust.processBirth(input.pid) !== input.startTicks || !current()) return undefined
    const body = JSON.stringify(input)
    const endpoint = ActivityPrivateChannel.stopCredentialIssuePath
    const nonce = ActivityPrivateChannel.applyNonce()
    const mac = await custody.signer.signArm("arm-request", endpoint, nonce, body)
    if (!current()) return undefined
    return (async () => {
      const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
        const req = request({ socketPath: custody.socketPath, path: endpoint, method: "POST", agent: false,
          signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]), headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac } }, (response) => {
          if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
          const chunks: Buffer[] = []
          let size = 0
          response.on("data", (chunk: Buffer) => {
            size += chunk.length
            if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
            chunks.push(chunk)
          })
          response.on("error", reject)
          response.on("end", () => {
            try { resolve({ body: new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
              mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined }) } catch (error) { reject(error) }
          })
        })
        req.on("error", reject)
        req.end(body)
      })
      if (!current() || !await custody.signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) ||
        await ActivityStopLocalTrust.socketIdentity(custody.socketPath) !== socketIdentity ||
        await ActivityStopLocalTrust.processBirth(input.pid) !== input.startTicks || !current() || input.expiresAt <= Date.now()) return undefined
      const value: unknown = JSON.parse(reply.body)
      return value && typeof value === "object" && "token" in value && typeof value.token === "string" && value.token.length > 0 ? value.token : undefined
    })().catch(() => undefined)
  }

  const probeActivityApproval = async (signal?: AbortSignal) => {
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return false
    const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(3000)])
    const current = () => state.child === child && state.activity === activity && !state.stopping && !deadline.aborted
    return (async () => {
      const signer = await activity
      if (!signer || !current()) return false
      const nonce = ActivityPrivateChannel.nonce()
      const mac = await signer.sign("probe-request", nonce)
      if (!current()) return false
      const response = await fetch(new URL(ActivityPrivateChannel.path, url), {
        method: "POST",
        headers: {
          [ActivityPrivateChannel.nonceHeader]: nonce,
          [ActivityPrivateChannel.macHeader]: mac,
        },
        redirect: "error",
        signal: deadline,
      })
      if (!current() || response.status !== 204) return false
      const valid = await signer.verify("probe-response", nonce, response.headers.get(ActivityPrivateChannel.macHeader))
      return current() && valid
    })().catch(() => false)
  }

  const openCustodyActivity = (kind: "arm" | "apply" | "restore" | "empty" | "move") => {
    const session = state.activitySession
    const activity = state.activity
    const custody = options.custody
    if ((kind === "restore" || kind === "empty" || kind === "move") && !custody) return undefined
    if (!session || state.stopping || (!custody && (options.custodyRequired || !activity))) return undefined
    const current = () => state.activitySession === session && !state.stopping
    const address = custody ? { socketPath: custody.socketPath } : { hostname: HOSTNAME, port }
    const post = (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([
        ...(signal ? [signal] : []),
        AbortSignal.timeout(endpoint === ActivityPrivateChannel.inspectArmPath ? 25_000 : 12_000),
      ])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = custody ? custody.signer : await activity
        const length = Buffer.byteLength(body)
        if (!signer || !valid() || length > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = kind === "arm" ? ActivityPrivateChannel.nonce() : ActivityPrivateChannel.applyNonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        let removeAbort: (() => void) | undefined
        const reply = await new Promise<{ body: string; mac: string | string[] | undefined }>((resolve, reject) => {
          const aborted = () => reject(deadline.reason)
          deadline.addEventListener("abort", aborted, { once: true })
          removeAbort = () => deadline.removeEventListener("abort", aborted)
          if (deadline.aborted) return aborted()
          const req = request({
            ...address,
            path: endpoint,
            method: "POST",
            agent: false,
            signal: deadline,
            headers: {
              "content-type": "application/json",
              "content-length": length,
              [ActivityPrivateChannel.nonceHeader]: nonce,
              [ActivityPrivateChannel.macHeader]: mac,
            },
          }, (response) => {
            if (response.statusCode !== 200) {
              response.destroy()
              reject(new Error("Invalid response"))
              return
            }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) {
                response.destroy(new Error("Response too large"))
                return
              }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({
                  body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)),
                  mac: response.headers[ActivityPrivateChannel.macHeader],
                })
              } catch (error) {
                reject(error)
              }
            })
          })
          req.on("error", reject)
          req.end(body)
        }).finally(() => removeAbort?.())
        if (!valid() || typeof reply.mac !== "string" ||
          !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return { current, post }
  }

  const openActivityArm = (): ActivityArmClient | undefined => {
    const client = openCustodyActivity("arm")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async inspect(signal) {
        const result = ActivityArm.decodePlanSnapshot(await client.post(ActivityPrivateChannel.inspectArmPath, "{}", signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityArm.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityArm.decodePreview(await client.post(ActivityPrivateChannel.previewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityArm.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityArm.decodeReceipt(await client.post(ActivityPrivateChannel.confirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityApply = (): ActivityApplyClient | undefined => {
    const client = openCustodyActivity("apply")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async read(signal) {
        const result = ActivityApply.decodeState(await client.post(ActivityPrivateChannel.applyStatePath, "{}", signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityApply.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityApply.decodePreview(await client.post(ActivityPrivateChannel.applyPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityApply.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityApply.decodeReceipt(await client.post(ActivityPrivateChannel.applyConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityMove = (): ActivityMoveClient | undefined => {
    const client = openCustodyActivity("move")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async read(request, signal) {
        const result = ActivityMove.decodeSnapshot(await client.post(ActivityPrivateChannel.moveStatePath, JSON.stringify(request), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityMove.decodePreviewRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityMove.decodePreview(await client.post(ActivityPrivateChannel.movePreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityMove.decodeConfirmRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityMove.decodeReceipt(await client.post(ActivityPrivateChannel.moveConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityRestore = (): ActivityRestoreClient | undefined => {
    const client = openCustodyActivity("restore")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async read(request, signal) {
        const result = ActivityRestore.decodeState(await client.post(ActivityPrivateChannel.restoreStatePath, JSON.stringify(request ?? {}), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityRestore.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityRestore.decodePreview(await client.post(ActivityPrivateChannel.restorePreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityRestore.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityRestore.decodeReceipt(await client.post(ActivityPrivateChannel.restoreConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityAttestation = (): ActivityAttestationClient | undefined => {
    const custody = options.custody
    if (!custody) return undefined
    const client = openCustodyActivity("arm")
    if (!client) return undefined
    return {
      isCurrent: client.current,
      async pairs(signal) {
        const result = ActivityAttestation.decodeCheckoutPairs(await client.post(ActivityPrivateChannel.attestPairsPath, "{}", signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async bind(claim, signal) {
        const decoded = ActivityAttestation.decodeCheckoutClaim(claim)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityAttestation.decodeCheckoutBinding(await client.post(ActivityPrivateChannel.attestBindPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() && result.value.targetID === `landed-checkout-pair:${claim.pairID}` &&
          JSON.stringify(result.value.commitSHAs) === JSON.stringify(claim.commitSHAs) ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityAttestation.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityAttestation.decodePreview(await client.post(ActivityPrivateChannel.attestPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
      async authorize(preview) {
        if (!client.current()) return undefined
        return { previewID: preview.previewID, signature: await custody.signer.signAttestation(preview) }
      },
      async approve(previewID, authorization, signal) {
        const decoded = ActivityAttestation.decodeApprovalRequest(authorization)
        if (Option.isNone(decoded) || decoded.value.previewID !== previewID) return undefined
        return client.post(ActivityPrivateChannel.attestApprovePath, JSON.stringify(decoded.value), signal)
      },
      async confirm(confirmation, signal) {
        const decoded = ActivityAttestation.decodeApprovalRequest(confirmation)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityAttestation.decodeReceipt(await client.post(ActivityPrivateChannel.attestConfirmPath,
          JSON.stringify({ previewID: decoded.value.previewID }), signal))
        return Option.isSome(result) && client.current() ? result.value : undefined
      },
    }
  }

  const openActivityStop = (): ActivityStopClient | undefined => {
    if (process.platform !== "win32" &&
      !(process.platform === "linux" && Boolean(env.ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES?.trim()))) return undefined
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return undefined
    const current = () => state.child === child && state.activity === activity && !state.stopping
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(3000)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)), mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      async preview(input, signal) {
        const decoded = ActivityStop.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStop.decodePreview(await post(ActivityPrivateChannel.stopPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityStop.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStop.decodeReceipt(await post(ActivityPrivateChannel.stopConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
    }
  }

  // Main-only seam. Keep it out of IPC/preload until a sidecar adapter can authenticate this proof domain.
  const openActivityStopQueryConfirmation = (): ActivityStopQueryConfirmationSession | undefined => {
    const child = state.child
    const generation = state.generation
    const activity = state.activity
    const session = state.activitySession
    const credential = state.stopCredential
    const harness = options.activityStopQueryHarness === true && !options.custody && !options.custodyRequired
    if (!child || !generation || !activity || !session || (!harness && (!credential || !state.stopReady)) || !options.privateActivityHumanID || !options.privateActivityOwnerID || state.stopping) return undefined
    const current = () => state.child === child && state.generation === generation && !generation.signal.aborted &&
      state.activity === activity && state.activitySession === session && (harness || state.stopReady) && !state.stopping
    const trusted = async () => {
      if (harness) return current()
      const binding = await credential
      return Boolean(binding && options.custody && current() &&
        await ActivityStopLocalTrust.socketIdentity(options.custody.socketPath) === binding.socketIdentity &&
        await ActivityStopLocalTrust.processBirth(binding.pid) === binding.startTicks && current())
    }
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([generation.signal, ...(signal ? [signal] : []), AbortSignal.timeout(3000)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || !await trusted() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.applyNonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)),
                  mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid() || !await trusted()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      isCurrent: current,
      isAvailable: trusted,
      humanID: options.privateActivityHumanID,
      ownerID: options.privateActivityOwnerID,
      sidecarSessionID: session.id,
      async preview(input, signal) {
        const decoded = ActivityStopQuery.decodePreviewRequest({ ownerID: input.ownerID, instanceID: session.id, query: input.query })
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStopQuery.decodePreview(await post(ActivityPrivateChannel.stopQueryPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityStopQuery.decodeConfirmation(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityStopQuery.decodeResult(await post(ActivityPrivateChannel.stopQueryConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async verifyProof(input, endpoint) {
        if (!current()) return false
        const signer = await activity
        if (!signer || !current()) return false
        return signer.verifyArm("arm-request", endpoint, input.nonce, input.mac, input.body)
      },
      async affirm(input: { readonly preview: ActivityStopQueryAuthority.Preview; readonly humanID: string }) {
        if (!current() || input.humanID !== options.privateActivityHumanID || !validHumanID(input.humanID) || !Number.isSafeInteger(input.preview.expiresAt) ||
          input.preview.expiresAt <= Date.now() || input.preview.expiresAt > Date.now() + 60_000) return undefined
        const signer = await activity
        const binding = await credential
        if (!signer || (!harness && !binding) || !current() || input.preview.expiresAt <= Date.now()) return undefined
        const token = binding ? await issueStopCredential({ sidecarSessionID: session.id, pid: binding.pid, startTicks: binding.startTicks,
          previewDigest: ActivityStopBootstrap.approvalDigest({ sidecarSessionID: session.id, humanID: input.humanID, preview: input.preview }),
          expiresAt: input.preview.expiresAt }, binding.socketIdentity, current, generation.signal) : undefined
        if ((!harness && !token) || !current() || input.preview.expiresAt <= Date.now()) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const body = JSON.stringify({
          version: "orchestra.activity.stop-query-human.v1",
          sidecarSessionID: session.id,
          decision: "affirmative",
          humanID: input.humanID,
          preview: structuredClone(input.preview),
        })
        if (Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const mac = await signer.signArm("arm-request", ActivityPrivateChannel.stopQueryHumanPath, nonce, body)
        if (!current() || input.preview.expiresAt <= Date.now()) return undefined
        return {
          token: input.preview.token,
          humanID: input.humanID,
          proof: { version: "orchestra.activity.stop-query-human.v1", sidecarSessionID: session.id, nonce, body, mac, ...(token ? { credential: token } : {}) },
          selected: structuredClone(input.preview.selected),
          kept: structuredClone(input.preview.kept),
        }
      },
    }
  }

  const openActivityEmpty = (): ActivityEmptyClient | undefined => {
    if (process.platform === "linux") {
      const client = openCustodyActivity("empty")
      if (!client) return undefined
      return {
        isCurrent: client.current,
        async read(input, signal) {
          const decoded = ActivityEmpty.decodeRequest(input)
          if (Option.isNone(decoded)) return undefined
          const result = ActivityEmpty.decodeSnapshot(await client.post(ActivityPrivateChannel.emptyStatePath, JSON.stringify(decoded.value), signal))
          return Option.isSome(result) && client.current() ? result.value : undefined
        },
        async preview(input, signal) {
          const decoded = ActivityEmpty.decodeRequest(input)
          if (Option.isNone(decoded)) return undefined
          const result = ActivityEmpty.decodePreview(await client.post(ActivityPrivateChannel.emptyPreviewPath, JSON.stringify(decoded.value), signal))
          return Option.isSome(result) && client.current() ? result.value : undefined
        },
        async confirm(input, signal) {
          const decoded = ActivityEmpty.decodeConfirm(input)
          if (Option.isNone(decoded)) return undefined
          const result = ActivityEmpty.decodeReceipt(await client.post(ActivityPrivateChannel.emptyConfirmPath, JSON.stringify(decoded.value), signal))
          return Option.isSome(result) && client.current() ? result.value : undefined
        },
      }
    }
    if (process.platform !== "win32") return undefined
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return undefined
    const current = () => state.child === child && state.activity === activity && !state.stopping
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(3000)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)), mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      isCurrent: current,
      async read(input, signal) {
        const decoded = ActivityEmpty.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const reply = await post(ActivityPrivateChannel.emptyStatePath, JSON.stringify(decoded.value), signal)
        const result = ActivityEmpty.decodeSnapshot(reply)
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityEmpty.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityEmpty.decodePreview(await post(ActivityPrivateChannel.emptyPreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityEmpty.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityEmpty.decodeReceipt(await post(ActivityPrivateChannel.emptyConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
    }
  }

  const openActivityFreeze = (): ActivityFreezeClient | undefined => {
    if (process.platform !== "linux") return undefined
    const child = state.child
    const activity = state.activity
    if (!child || !activity || state.stopping) return undefined
    const current = () => state.child === child && state.activity === activity && !state.stopping
    const post = async (endpoint: ActivityPrivateChannel.ArmPath, body: string, signal?: AbortSignal) => {
      // Confirmation can make three Omni requests, each with a 10-second reply deadline.
      const timeout = endpoint === ActivityPrivateChannel.freezeConfirmPath ? 35_000 : 12_000
      const deadline = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(timeout)])
      const valid = () => current() && !deadline.aborted
      return (async () => {
        const signer = await activity
        if (!signer || !valid() || Buffer.byteLength(body) > ActivityPrivateChannel.maxBodyBytes) return undefined
        const nonce = ActivityPrivateChannel.nonce()
        const mac = await signer.signArm("arm-request", endpoint, nonce, body)
        if (!valid()) return undefined
        const reply = await new Promise<{ body: string; mac: string | undefined }>((resolve, reject) => {
          const req = request({ hostname: HOSTNAME, port, path: endpoint, method: "POST", agent: false, signal: deadline, headers: {
            "content-type": "application/json", "content-length": Buffer.byteLength(body),
            [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
          } }, (response) => {
            if (response.statusCode !== 200) { response.destroy(); reject(new Error("Invalid response")); return }
            const chunks: Buffer[] = []
            let size = 0
            response.on("data", (chunk: Buffer) => {
              size += chunk.length
              if (size > ActivityPrivateChannel.maxBodyBytes) { response.destroy(new Error("Response too large")); return }
              chunks.push(chunk)
            })
            response.on("error", reject)
            response.on("end", () => {
              try {
                resolve({ body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks)), mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined })
              } catch (error) { reject(error) }
            })
          })
          req.on("error", reject)
          req.end(body)
        })
        if (!valid() || !await signer.verifyArm("arm-response", endpoint, nonce, reply.mac ?? null, reply.body) || !valid()) return undefined
        return JSON.parse(reply.body) as unknown
      })().catch(() => undefined)
    }
    return {
      isCurrent: current,
      async read(input, signal) {
        const decoded = ActivityFreeze.decodeRead(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityFreeze.decodeState(await post(ActivityPrivateChannel.freezeStatePath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async preview(input, signal) {
        const decoded = ActivityFreeze.decodeRequest(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityFreeze.decodePreview(await post(ActivityPrivateChannel.freezePreviewPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
      async confirm(input, signal) {
        const decoded = ActivityFreeze.decodeConfirm(input)
        if (Option.isNone(decoded)) return undefined
        const result = ActivityFreeze.decodeReceipt(await post(ActivityPrivateChannel.freezeConfirmPath, JSON.stringify(decoded.value), signal))
        return Option.isSome(result) && current() ? result.value : undefined
      },
    }
  }

  return {
    issueStopCredential,
    probeActivityApproval,
    openActivityArm,
    openActivityStop,
    openActivityStopQueryConfirmation,
    openActivityEmpty,
    openActivityFreeze,
    openActivityApply,
    openActivityRestore,
    openActivityMove,
    openActivityAttestation,
  }
}

function validHumanID(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value
}

