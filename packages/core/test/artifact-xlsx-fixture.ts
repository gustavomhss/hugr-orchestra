import assert from "node:assert/strict"
import { Workbook } from "exceljs"

// Use the same workbook library as the native sheet tests, with no user data.
export async function createArtifactWorkbook() {
  const workbook = new Workbook()
  const sheet = workbook.addWorksheet("Custody data")
  sheet.getCell("A1").value = "Selected label"
  sheet.getCell("A1").font = { bold: true, color: { argb: "FF123456" } }
  sheet.getCell("B2").value = "00123"
  sheet.getCell("B2").numFmt = "@"
  return new Uint8Array(await workbook.xlsx.writeBuffer())
}

export async function verifyArtifactWorkbook(data: Uint8Array) {
  const workbook = new Workbook()
  await workbook.xlsx.load(new Uint8Array(data).buffer)
  const sheet = workbook.getWorksheet("Custody data")
  assert.ok(sheet)
  assert.equal(sheet.getCell("A1").value, "Selected label")
  assert.equal(sheet.getCell("A1").font.bold, true)
  assert.equal(sheet.getCell("A1").font.color?.argb, "FF123456")
  assert.equal(sheet.getCell("B2").value, "00123")
  assert.equal(sheet.getCell("B2").numFmt, "@")
}
