type Channel = "dev" | "beta" | "prod"
const raw = import.meta.env.ORCHESTRA_CHANNEL
export const CHANNEL: Channel = raw === "dev" || raw === "beta" || raw === "prod" ? raw : "dev"
