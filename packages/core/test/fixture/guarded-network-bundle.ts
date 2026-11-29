import { Effect } from "effect"
import { HttpClientRequest } from "effect/unstable/http"
import { HttpGuardedClient } from "../../src/effect/http-guarded-client"

const client = HttpGuardedClient.makePinnedClient(() => "direct", async () => [{ address: "127.0.0.1", family: 4 }])
const response = await Effect.runPromise(client.execute(HttpClientRequest.get(process.argv[2]!)))
process.stdout.write(JSON.stringify({ status: response.status, body: await Effect.runPromise(response.text) }))
