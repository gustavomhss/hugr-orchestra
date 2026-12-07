import type { Runtime, RuntimeId } from "../manifest"
import go from "@orchestra/core/toolkit/runtimes/go"
import java from "./java"
import node from "@orchestra/core/toolkit/runtimes/node"
import python from "./python"
import rust from "./rust"

export const RUNTIMES: Readonly<Record<RuntimeId, Runtime>> = { node, java, python, go, rust }
