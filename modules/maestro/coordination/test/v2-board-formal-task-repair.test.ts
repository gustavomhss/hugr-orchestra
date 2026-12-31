import {afterAll,test} from 'bun:test'
import {Effect} from 'effect'
import {cleanup} from '@orchestra/relay/test/arm-harness'
import {expectSpawn} from "@orchestra/core/test/fixture/omni-expect"
import {runPhase} from './v2-board-formal-outer'
afterAll(cleanup)
test('tasks-v3 FIX_FIRST consumes same signed Relay arm retry, repairs exact candidate, and requires fresh Lucy approval',()=>{
 expectSpawn(import.meta.path)
 return Effect.runPromise(Effect.scoped(runPhase(true,true,true,false,false,false,undefined,false,'task-repair-proof','initial-approved')))
},600000)
