import type { ServerConnection } from "@/context/server"

export function nativeActivityURL(server: ServerConnection.Any) {
  return server.type === "sidecar" && server.variant === "base" ? server.http.url : undefined
}
