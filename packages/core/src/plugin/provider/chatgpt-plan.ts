import { createPublicKey, randomUUID, verify } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
const issuer = "https://auth.openai.com"
export const resource = "https://api.openai.com/v1"
const registration = "dynamic_agent_client"
const grant = "chatgpt.tokens.use.direct"
const scope = "openid profile email offline_access resource.invoke " + grant
export const reconnect = "Reconnect OpenAI with Continue with ChatGPT and grant ChatGPT plan usage."

export async function hostID(directory: string) {
  const file = join(directory, "chatgpt-host-id")
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await writeFile(file, "urn:uuid:" + randomUUID(), { flag: "wx", mode: 0o600 }).catch((error) => {
    if (error.code !== "EEXIST") throw error
  })
  const id = await readFile(file, "utf8")
  if (!/^urn:uuid:[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid ChatGPT host identifier")
  return id
}

type Account = { clientID: string; subject: string }
type Tokens = { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string }
type Key = { kid: string; kty: string; n: string; e: string; alg?: string; use?: string }

export function authorization(redirect: string, state: string, nonce: string, challenge: string, host: string, saved?: Account) {
  return issuer + "/api/accounts/authorize?" + new URLSearchParams({
    response_type: "code",
    client_id: saved?.clientID ?? registration,
    ...(!saved && { agent_name_hint: "HuGR Orchestra" }),
    ext_agent_host_id: host,
    redirect_uri: redirect,
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource, scope, state, nonce,
  })
}

async function json<T>(url: string, signal: AbortSignal, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, signal, redirect: "error" })
  if (!response.ok) throw new Error("OpenAI authorization failed (HTTP " + response.status + "). " + reconnect)
  return response.json() as Promise<T>
}

function token(fields: Record<string, string>, signal: AbortSignal) {
  return json<Tokens>(issuer + "/api/accounts/oauth/token", signal, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...fields, resource }),
  })
}

async function identity(jwt: string, clientID: string, nonce: string | undefined, signal: AbortSignal) {
  const pieces = jwt.split(".")
  if (pieces.length !== 3) throw new Error("Missing OpenAI ID token")
  const [header, payload, signature] = pieces
  const info = JSON.parse(Buffer.from(header, "base64url").toString()) as { alg: string; kid: string }
  if (info.alg !== "RS256" || !info.kid) throw new Error("Unexpected OpenAI signature algorithm")
  const keys = await json<{ keys: Key[] }>(issuer + "/.well-known/jwks.json", signal)
  const key = keys.keys.find((entry) => entry.kid === info.kid && entry.kty === "RSA" &&
    (!entry.alg || entry.alg === info.alg) && (!entry.use || entry.use === "sig"))
  if (!key || !verify("RSA-SHA256", Buffer.from(header + "." + payload),
    createPublicKey({ key: { kty: "RSA", n: key.n, e: key.e }, format: "jwk" }), Buffer.from(signature, "base64url")))
    throw new Error("Invalid OpenAI ID signature")
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as Record<string, unknown>
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (claims.iss !== issuer || !aud.includes(clientID) || ((aud.length > 1 || claims.azp !== undefined) && claims.azp !== clientID) ||
    typeof claims.exp !== "number" || claims.exp <= Date.now() / 1000 || typeof claims.sub !== "string" || !claims.sub ||
    (nonce !== undefined && claims.nonce !== nonce)) throw new Error("Invalid OpenAI ID claims")
  return claims.sub
}

async function session(tokens: Tokens, account: Account, signal: AbortSignal, previous?: string) {
  const refresh = tokens.refresh_token ?? previous
  if (!tokens.access_token || !refresh || (!previous || tokens.scope !== undefined) &&
    !tokens.scope?.split(/\s+/).includes(grant)) throw new Error(reconnect)
  const ttl = tokens.expires_in ?? 3600
  if (!Number.isSafeInteger(ttl) || ttl <= 0) throw new Error("Invalid OpenAI token lifetime")
  const catalog = await json<{ models: { slug: string; visibility: string }[] }>(resource + "/models", signal, {
    headers: { Authorization: "Bearer " + tokens.access_token },
  })
  const models = catalog.models.filter((row) => row.visibility === "list" && typeof row.slug === "string").map((row) => row.slug)
  if (!models.length) throw new Error("No models available for the selected ChatGPT plan")
  return {
    access: tokens.access_token,
    refresh,
    expires: Date.now() + ttl * 1000,
    metadata: { ...account, grant, models },
  }
}

export function registered(metadata?: Readonly<Record<string, unknown>>): Account | undefined {
  if (metadata?.grant !== grant || typeof metadata.clientID !== "string" || !metadata.clientID ||
    metadata.clientID === registration || typeof metadata.subject !== "string" || !metadata.subject) return
  return { clientID: metadata.clientID, subject: metadata.subject }
}

export async function exchange(input: {
  code: string; clientID?: string; redirect: string; verifier: string; nonce: string; saved?: Account
}, signal: AbortSignal) {
  const clientID = input.clientID ?? input.saved?.clientID
  if (!clientID || clientID === registration || (input.saved && clientID !== input.saved.clientID))
    throw new Error("Invalid OpenAI registration")
  const tokens = await token({ grant_type: "authorization_code", client_id: clientID, code: input.code,
    redirect_uri: input.redirect, code_verifier: input.verifier }, signal)
  const subject = await identity(tokens.id_token ?? "", clientID, input.nonce, signal)
  if (input.saved && input.saved.subject !== subject) throw new Error("OpenAI account changed")
  return session(tokens, { clientID, subject }, signal)
}

export async function renew(value: { refresh: string; metadata?: Readonly<Record<string, unknown>> }, signal: AbortSignal) {
  const account = registered(value.metadata)
  if (!account) throw new Error(reconnect)
  const tokens = await token({ grant_type: "refresh_token", client_id: account.clientID, refresh_token: value.refresh }, signal)
  if (tokens.id_token && await identity(tokens.id_token, account.clientID, undefined, signal) !== account.subject)
    throw new Error("OpenAI account changed")
  return session(tokens, account, signal, value.refresh)
}
