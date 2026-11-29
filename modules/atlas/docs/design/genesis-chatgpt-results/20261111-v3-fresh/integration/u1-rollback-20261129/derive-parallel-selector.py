from hashlib import sha256
from pathlib import Path

base = Path('/private/tmp/orchestra-s5-runtime-prepare/modules/atlas/scripts/genesis-root-isolated.ts')
expected_hash = 'd79423f9d57531f2e0bf61f0c98420fe7dba02a1ed1b5b3ac0b7d9216c411e95'
source = base.read_text()
assert sha256(source.encode()).hexdigest() == expected_hash
source = 'import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"\n' + source
source = source.replace(
    'const [mode, path, mountsFile, value, optionalKey] = process.argv.slice(2)',
    '''type DonorJob = { args: string[]; check: "index" | "carrier"; selection: Selection; index: number }
const job = workerData as DonorJob | undefined
const [mode, path, mountsFile, value, optionalKey] = job?.args ?? process.argv.slice(2)''')
left, rest = source.split('function checkAvailable(selection: Selection) {\n  return selection.domains.map((domain,index) => {\n', 1)
a, rest = rest.split('\n  })\n}\n', 1)
left2, rest = rest.split('function checkPublishedCarriers(selection: Selection) {\n  return selection.domains.map((domain,index) => {\n', 1)
b, right = rest.split('\n  })\n}\n', 1)
for check in (a, b):
    assert '\n    return {scope:' in check or '\n    return { scope:' in check
source = left + '''function availableDonor(domain: Domain, index: number) {
''' + '\n'.join(line[2:] for line in a.splitlines()) + '\n}\n' + left2 + '''function publishedDonor(domain: Domain, index: number) {
''' + '\n'.join(line[2:] for line in b.splitlines()) + '\n}\n' + '''
type DonorResult = ReturnType<typeof availableDonor> | ReturnType<typeof publishedDonor>

function verifyDonor(selection: Selection, index: number, check: DonorJob["check"]): Promise<DonorResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(import.meta.path, {workerData: {args: process.argv.slice(2), selection, index, check} satisfies DonorJob})
    worker.once("message", value => {
      resolve(value as DonorResult)
      void worker.terminate()
    })
    worker.once("error", reject)
    worker.once("exit", code => reject(new Error("root donor worker exited before validation: " + code)))
  })
}

async function verifyFive(selection: Selection, check: DonorJob["check"]) {
  const inflight = new Map<number, DonorResult>()
  await Promise.all([[0], [4, 3], [1, 2]].map(async lane => {
    for (const index of lane) {
      const observed = await verifyDonor(selection, index, check)
      inflight.set(index, observed)
      console.error(JSON.stringify({check, scope: observed.scope, manifest: observed.manifest}))
    }
  }))
  if (inflight.size !== scopeIds.length) throw new Error("five domain validations required")
  return scopeIds.map((_, index) => inflight.get(index)!)
}

if (!isMainThread && job && parentPort) {
  const domain = job.selection.domains[job.index]
  if (!domain) throw new Error("root donor worker requires a known scope")
  parentPort.postMessage(job.check === "index" ? availableDonor(domain, job.index) : publishedDonor(domain, job.index))
  process.exit(0)
}
''' + right
source = source.replace('const scopes = checkAvailable(selection)\n  const generation', 'const scopes = await verifyFive(selection, "index")\n  if (selection.parent !== carrier().generation) throw new Error("root generation predecessor mismatch")\n  const generation')
source = source.replace('scopes:checkPublishedCarriers(selection)', 'scopes:await verifyFive(selection, "carrier")')
source = source.replace('const scopes = checkPublishedCarriers(selection)\n    const axes', 'const scopes = await verifyFive(selection, "carrier")\n    if (carrier().generation !== current) throw new Error("root generation predecessor mismatch")\n    const axes')
source = source.replace('scopes:checkAvailable(selection)', 'scopes:await verifyFive(selection, "index")')
assert 'checkAvailable(selection)' not in source and 'checkPublishedCarriers(selection)' not in source
assert source.count('await verifyFive(') == 4
assert source.count('runtime.handler.handle("atlas-emit",{node:fact,at})') == 1
output = base.with_name('genesis-root-isolated-parallel.ts')
output.write_text(source)
print(sha256(source.encode()).hexdigest(), output)
