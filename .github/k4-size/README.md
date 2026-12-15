# ARM64 Rust offline forecast

Prospective analysis of the three inconclusive technical Rust cells in 49464405182, attempt 1.
No workload execution, gate decision, data substitution or change to the approved 25 sizes.
Only the original post-isolation records for that cell are used. Verify the pinned audit,
the run, hashes of config and raw records, idle record, wire protocol, point decisions,
all 22 intervals and measured negative replay. The original audit retains responsibility for
execution identity and empty stderr. Two traces check the native helper against precision.mjs
on the observed series and one resampled series per target.

Take all m measured pairs in order. Exclude the protocol's 30 warmups and one delay pair
from inference, keeping the measured delay. For each feasible grid value N >= m and each
outer block length B in 10,20,50, simulate 512 standard-vs-standard experiments, drawing
aligned contiguous paired blocks with replacement and randomly exchanging arms per block.
Draw one code per block from [0,2m/B) with xorshift32 seeded by 0x91b752e3 XOR B XOR N.
Use its low bit for exchange and the remaining bits for the source block. All columns
share the same draw. Check the same ranks on a separate B=50 trace seeded by 0x38cf410b.

Within each synthetic experiment apply the entire v4 interval decision. Use the original
4,096 draws and seeds for each of the three inner block lengths, preserving orientation.
Keep all 22 point and upper bounds <= 0 in excess units. The negative adds the recorded
delay to the total and PID[4] of the probe, translating their ranks exactly. Require all
four shifted lower bounds > 0. Other columns are unchanged. Stop evaluating a synthetic
experiment on its first failure. Preserve every candidate count, including failures.

Report the first feasible grid value with >=95% joint simulated success (487/512) for
each outer length, or null if none. This is an exploratory planning target only. Report
Wilson 95% intervals for Monte Carlo variation only. Resampling one VM cannot establish
performance on another VM or preserve long drift across blocks. Include descriptive
quarter and first-arm splits without filtering. No inference for the missing Node data.

For each original run A is setup and Btime is finish minus before.time. Reserve 15 min
locally plus ceil(1.3 * (max(A,5 min) + Btime * (N+30)/(m+30))) in milliseconds, capped
at 360 min. Require ceil(1.3 * Btime * (N+30)/(m+30)) <= 338 min. Keep preparation and
audit on their separate Linux jobs (5 and 10 min). No claim of future runtime guarantees.
