/** Invalid or out-of-range host timestamps remain unknown instead of taking down the reader. */
export function formatRecordTime(time: number | undefined, locale: string) {
  if (time === undefined || !Number.isFinite(time)) return
  const date = new Date(time)
  if (!Number.isFinite(date.getTime())) return
  return {
    label: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date),
    iso: date.toISOString(),
  }
}
