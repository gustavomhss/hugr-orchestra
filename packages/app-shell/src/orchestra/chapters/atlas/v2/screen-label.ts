import type { useLanguage } from "@/context/language"
import { navigation } from "../../../navigation"

export function screenLabel(key: string, t: ReturnType<typeof useLanguage>["t"]) {
  const label =
    key === "actions"
      ? "orchestra.actions.title"
      : key === "providers"
        ? "orchestra.shell.crumb.providers"
        : key === "shortcuts"
          ? "orchestra.shell.crumb.shortcuts"
          : navigation.find((entry) => entry.id === key)?.label
  return label ? t(label) : key
}
