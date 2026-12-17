// This client is itself launched by the trusted host. Stdout belongs to the
// channel. Diagnostics are written only to stderr.
import { connectChild } from "hugr-fabric";

const [operation, origin, key, connection] = process.argv.slice(2);
if (operation !== "status" && operation !== "stop") throw new Error("Expected status or stop");
const client = await connectChild({ origin, key, connection: BigInt(connection) });
try {
  const reply = await client[operation]();
  console.error(JSON.stringify(reply, (_, value) => typeof value === "bigint" ? value.toString() : value));
} finally {
  await client.close();
}
