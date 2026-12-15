// A new caller per observation includes module load and initial supervisor startup.
import { backend, cli, describe, tasks } from "./workload.mjs";
const result = await cli(backend(process.argv[2]), tasks[2]);
process.stdout.write(JSON.stringify(describe(result)));
