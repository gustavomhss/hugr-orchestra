import { expect, test } from "@playwright/test"
import type {ServerBoardNativeInsightsOutput} from "@orchestra/client"
import { setupCompactNavigation } from "./compact-navigation.fixture"

test("native Workroom reads actual qualified historical plan and drops stale card response",async({page,request})=>{
  test.skip(process.env.BOARD_NATIVE_EXPECT_TASK_TURN==="1","Historical plan fixture only")
  if(!process.env.BOARD_NATIVE_STAGE_UI)throw Error("Requires actual persisted native plan fixture")
  const fixture=JSON.parse(process.env.BOARD_NATIVE_STAGE_UI) as {coreID:string;boardID:string;issueID:string;planRef:string;through:number;port:number}
  await setupCompactNavigation(page,{selected:true})
  const cors={"access-control-allow-origin":"*","content-type":"application/json"}
  const auth="Basic "+Buffer.from("orchestra:secret").toString("base64")
  const project={id:fixture.coreID,name:"Native runner",worktree:"/work/compact-navigation",vcs:"git",time:{created:1,updated:1},sandboxes:[]}
  await page.route(u=>u.pathname==="/api/project"||u.pathname==="/project",route=>route.fulfill({status:200,headers:cors,json:[project]}))
  await page.route(u=>u.pathname==="/api/location"||u.pathname==="/project/current",route=>route.fulfill({status:200,headers:cors,json:new URL(route.request().url()).pathname==="/api/location"?{directory:project.worktree,project:{id:project.id,directory:project.worktree}}:project}))
  const errors:string[]=[],seen:string[]=[],actual:unknown[]=[]
  let releaseResponse:()=>void=()=>{}
  const delayed=new Promise<void>(resolve=>{releaseResponse=resolve})
  let delayFirst=false,firstReceived=false
  page.on("pageerror",e=>errors.push(e.message))
  await page.route("**/api/board/native/**",async route=>{
    const u=new URL(route.request().url())
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers:{...cors,"access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"*"}})
    expect(route.request().method()).toBe("GET")
    expect(u.pathname.startsWith("/api/board/native/project/"+fixture.coreID)).toBe(true)
    const delay=delayFirst&&u.pathname.endsWith("/plan")
    if(delay)delayFirst=false
    const response=await route.fetch({url:"http://127.0.0.1:"+fixture.port+u.pathname+u.search,headers:{...route.request().headers(),authorization:auth}})
    if(u.pathname.endsWith("/plan")){
      expect(response.status()).toBe(200);expect(u.searchParams.get("through")).toBe(String(fixture.through));seen.push(u.pathname+u.search)
      actual.push(await response.json())
      if(delay){firstReceived=true;await delayed}
    }
    await route.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":"*"}}).catch(error=>{
      if(u.pathname.endsWith("/plan")&&firstReceived)return
      throw error
    })
  })
  await page.setViewportSize({width:1280,height:800});await page.goto("/")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button",{name:"Project Board",exact:true}).click()
  const panel=page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  await expect(panel.getByRole("heading",{name:"Native runner",exact:true})).toBeVisible()
  const overview=panel.locator(".native-overview-workbench")
  const reader=overview.locator(".native-workbench-reader")
  await expect(reader).toBeVisible()
  await overview.locator('[data-native-card-id="'+fixture.issueID+'"]').click()
  await expect(reader.getByRole("heading",{name:"CSV plan",exact:true})).toBeVisible()
  const previewTasks=reader.locator(".native-workbench-preview-tasks")
  await expect(previewTasks.getByText("Specify CSV schema",{exact:true})).toBeVisible()
  await expect(previewTasks.getByText("Implement CSV export",{exact:true})).toBeVisible()
  await expect(reader.getByRole("button",{name:"Open workroom",exact:true})).toHaveAttribute("data-native-open-workroom",fixture.issueID)
  await overview.locator("[data-native-card-id]").filter({hasText:"Blocked plan"}).click()
  await expect(reader.getByRole("heading",{name:"Blocked plan",exact:true})).toBeVisible()
  await expect(previewTasks).toHaveCount(0)
  await panel.locator(".native-view-tabs").getByRole("button",{name:"Execution",exact:true}).click()
  delayFirst=true
  const planCard=panel.locator('[data-native-lane="planning"] [data-native-card-id][data-native-column="lucy-plan"]').filter({hasText:"CSV plan"})
  const openPlan=()=>planCard.click()
  await openPlan();await expect.poll(()=>firstReceived).toBe(true)
  await panel.getByRole("button",{name:"Back to the board"}).click()
  const blocked=panel.locator('[data-native-lane="planning"] [data-native-card-id][data-native-column="archie-plan"]').filter({hasText:"Blocked plan"})
  await expect(blocked).toHaveAttribute("data-native-column","archie-plan")
  await expect(blocked.locator('[data-native-substatus="archie-plan"]')).toHaveCount(0)
  await expect(panel.locator('[data-native-lane="planning"] .board-col-head b')).toHaveText("Planning")
  await expect(planCard.locator('[data-native-substatus="lucy-plan"]')).toHaveText("Plan review")
  await blocked.click()
  releaseResponse()
  await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Blocked plan")
  await expect(panel.locator(".native-plan-proof")).toHaveCount(0)
  await expect(panel.locator("[data-native-task-id]")).toHaveCount(0)
  await panel.getByRole("button",{name:"Back to the board"}).click()
  await openPlan()
  const proof=panel.locator(".native-plan-proof")
  await expect(proof).toBeVisible()
  await expect(proof.getByText("Review blocked · no verdict",{exact:true})).toBeVisible()
  await expect(proof.getByText("CSV export",{exact:true})).toBeVisible()
  for(const title of ["Completeness Criteria","Definition of Done","Invariants","Quality Standards","Success Criteria"]){
    await expect(proof.locator("summary").getByText(title,{exact:true})).toBeVisible()
  }
  await proof.locator("summary").getByText("Success Criteria",{exact:true}).click()
  await expect(proof.getByText("CSV matches accepted columns.",{exact:true})).toBeVisible()
  await proof.locator("summary").getByText("Plan readiness checks · 6",{exact:true}).click()
  await expect(proof.getByText("These checks establish plan readiness, not implementation acceptance.",{exact:true})).toBeVisible()
  await expect(proof.getByText("contract-sections · PASS",{exact:true})).toBeVisible()
  await expect(proof.getByText("task-contracts · PASS",{exact:true})).toBeVisible()
  const tasks=panel.locator("[data-native-task-id]")
  await expect(tasks).toHaveCount(2)
  const exportTask=tasks.filter({hasText:"Implement CSV export"})
  await exportTask.locator("summary").first().click()
  await expect(exportTask.getByText("Export using accepted schema",{exact:true})).toBeVisible()
  await expect(exportTask.getByText("Specify CSV schema",{exact:true})).toBeVisible()
  await expect(exportTask.getByText("Proposed",{exact:true})).toBeVisible()
  await expect(exportTask.getByText(process.env.BOARD_NATIVE_EXPECT_TASK_GRAPH==="1"?"Awaiting plan review":"Graph not qualified",{exact:true})).toBeVisible()
  for(const title of ["Completeness Criteria","Definition of Done","Invariants","Quality Standards","Success Criteria"]){await expect(exportTask.locator("summary").getByText(title,{exact:true})).toBeVisible()}
  await exportTask.locator("summary").getByText("Definition of Done",{exact:true}).click()
  await expect(exportTask.getByText("Export tests pass.",{exact:true})).toBeVisible()

  expect(actual.length).toBeGreaterThanOrEqual(2)
  expect(actual[0]).toMatchObject({kind:"verified",projectID:fixture.boardID,issueID:fixture.issueID,planRef:fixture.planRef,through:fixture.through,review:{status:"blocked",receiptID:null}})
  expect(JSON.stringify(actual[0])).not.toContain("Board-host assigned planning context")
  const actualTasks=(actual[0] as {tasks:Array<{id:string;key:string;dependsOn:string[];definitionStatus:string}>}).tasks
  expect(await tasks.evaluateAll(elements=>elements.map(e=>e.getAttribute("data-native-task-id")))).toEqual(actualTasks.map(t=>t.id))
  expect(actualTasks[1].dependsOn).toEqual([actualTasks[0].id])
  expect(actualTasks.every(t=>t.definitionStatus==="proposed")).toBe(true)

  expect(seen.every(p=>p.includes(fixture.issueID))).toBe(true)
  expect(errors).toEqual([])
})

test("native Insights measures actual persisted step facts and does not charge shared campaign references",async({page})=>{
  test.skip(process.env.BOARD_NATIVE_EXPECT_TASK_TURN==="1","Historical insights fixture only")
  if(!process.env.BOARD_NATIVE_STAGE_UI)throw Error("Requires actual persisted native insights fixture")
  const fixture=JSON.parse(process.env.BOARD_NATIVE_STAGE_UI) as {coreID:string;boardID:string;issueID:string;port:number}
  await setupCompactNavigation(page,{selected:true})
  const cors={"access-control-allow-origin":"*","content-type":"application/json"}
  const auth="Basic "+Buffer.from("orchestra:secret").toString("base64")
  const project={id:fixture.coreID,name:"Native runner",worktree:"/work/compact-navigation",vcs:"git",time:{created:1,updated:1},sandboxes:[]}
  await page.route(u=>u.pathname==="/api/project"||u.pathname==="/project",route=>route.fulfill({status:200,headers:cors,json:[project]}))
  await page.route(u=>u.pathname==="/api/location"||u.pathname==="/project/current",route=>route.fulfill({status:200,headers:cors,json:new URL(route.request().url()).pathname==="/api/location"?{directory:project.worktree,project:{id:project.id,directory:project.worktree}}:project}))
  const errors:string[]=[], requests:Array<{query:URLSearchParams;read:Extract<ServerBoardNativeInsightsOutput,{kind:"bound"}>}>=[]
  page.on("pageerror",e=>errors.push(e.message))
  await page.route("**/api/board/native/**",async route=>{
    const u=new URL(route.request().url())
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers:{...cors,"access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"*"}})
    expect(route.request().method()).toBe("GET")
    expect(u.pathname.startsWith("/api/board/native/project/"+fixture.coreID)).toBe(true)
    const response=await route.fetch({url:"http://127.0.0.1:"+fixture.port+u.pathname+u.search,headers:{...route.request().headers(),authorization:auth}})
    if(u.pathname.endsWith("/insights")){
      expect(response.status()).toBe(200);requests.push({query:u.searchParams,read:await response.json()})
    }
    await route.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":"*"}})
  })
  await page.setViewportSize({width:1280,height:800});await page.goto("/")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button",{name:"Project Board",exact:true}).click()
  const panel=page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  const nav=panel.locator(".native-view-tabs")
  const view=(name:string)=>nav.getByRole("button",{name,exact:true}).click()
  await expect(panel.getByRole("heading",{name:"Native runner",exact:true})).toBeVisible()
  expect(requests).toHaveLength(0)
  await view("Insights")
  const insights=panel.locator(".native-insights"), grid=insights.locator(".native-metric-grid")
  await expect(grid).toBeVisible()
  expect(requests.at(-1)?.query.get("scope")).toBe("project")
  expect(requests.at(-1)?.query.get("period")).toBe("month")
  expect(requests.at(-1)?.query.get("timezone")).toBe("UTC")
  expect(requests.at(-1)?.read).toMatchObject({kind:"bound",projectID:fixture.boardID,totals:{started:7,settled:7,errors:1,usd:null,unknownCost:7},coverage:{budgetEnforcement:"unqualified"}})
  await expect(grid.locator("article").filter({hasText:"Reported provider USD"}).locator("b")).toHaveText("—")
  await expect(grid.locator("article").filter({hasText:"Recorded tokens"}).locator("b")).toHaveText("—")
  await expect(insights.getByText("Step errors:",{exact:false}).first()).toBeVisible()
  await expect(insights.getByRole("heading",{name:"By seat and exact model"})).toBeVisible()
  await expect(insights.getByText("maestro",{exact:true})).toBeVisible()
  await expect(insights.getByText("archie",{exact:true})).toBeVisible()
  await expect(insights.getByText("Missing measurement is not zero.",{exact:false})).toBeVisible()
  await page.screenshot({path:"/tmp/hugr-native-insights-desktop.png"})
  await insights.getByLabel("Period").selectOption("custom")
  await insights.getByLabel("From date").fill("2020-01-01")
  await insights.getByLabel("Through date").fill("2020-01-01")
  await insights.getByRole("button",{name:"Apply",exact:true}).click()
  await expect.poll(()=>requests.at(-1)?.query.get("fromDate")).toBe("2020-01-01")
  await expect(grid).toBeVisible()
  expect(requests.at(-1)?.read.totals).toMatchObject({started:0,settled:0,usd:null,tokens:null})
  await insights.getByLabel("Period").selectOption("month");await insights.getByLabel("Reporting timezone").fill("America/Sao_Paulo")
  await insights.getByRole("button",{name:"Apply",exact:true}).click()
  await expect.poll(()=>requests.at(-1)?.query.get("timezone")).toBe("America/Sao_Paulo")
  await expect(grid).toBeVisible()
  const csv=insights.locator('[data-native-card-id="'+fixture.issueID+'"]')
  await csv.click();await expect(panel.locator("[data-native-workroom-title]")).toHaveText("CSV plan")
  await panel.getByRole("button",{name:"Back to the board"}).click()
  await expect(grid).toBeVisible()
  await expect(insights.getByLabel("Reporting timezone")).toHaveValue("America/Sao_Paulo")
  await view("Overview");await panel.locator(".native-scope-disclosure > summary").click()
  await panel.locator(".native-scope-row").filter({hasText:"FIFO campaign"}).click()
  await expect(panel.locator(".native-scope-disclosure > summary")).toContainText("FIFO campaign")
  await view("Insights");await expect(grid).toBeVisible()
  expect(requests.at(-1)?.read).toMatchObject({scope:"campaign",memberCount:2,sharedWPCount:1,totals:{started:0,usd:null},unallocatedRootActivity:null})
  await expect(insights.getByText("2 references · 1 shared; only acquired WPs contribute metrics.",{exact:true})).toBeVisible()
  await expect(insights.locator("[data-native-card-id]")).toHaveCount(1)
  await expect(insights.locator('[data-native-card-id="'+fixture.issueID+'"]')).toHaveCount(0)
  await page.setViewportSize({width:390,height:844})
  await expect(grid).toBeVisible()
  expect(await insights.evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true)
  await page.screenshot({path:"/tmp/hugr-native-insights-mobile.png"})
  expect(errors).toEqual([])
})


test("native Workroom shows exact recorded Task response without implying acceptance",async({page})=>{
  test.skip(process.env.BOARD_NATIVE_EXPECT_TASK_TURN!=="1","Requires actual sealed Task turn fixture")
  const fixture=JSON.parse(process.env.BOARD_NATIVE_STAGE_UI!) as {coreID:string;boardID:string;issueID:string;port:number}
  await setupCompactNavigation(page,{selected:true})
  const cors={"access-control-allow-origin":"*","content-type":"application/json"}
  const auth="Basic "+Buffer.from("orchestra:secret").toString("base64")
  const project={id:fixture.coreID,name:"Native formal plan",worktree:"/work/compact-navigation",vcs:"git",time:{created:1,updated:1},sandboxes:[]}
  await page.route(u=>u.pathname==="/api/project"||u.pathname==="/project",route=>route.fulfill({status:200,headers:cors,json:[project]}))
  await page.route(u=>u.pathname==="/api/location"||u.pathname==="/project/current",route=>route.fulfill({status:200,headers:cors,json:new URL(route.request().url()).pathname==="/api/location"?{directory:project.worktree,project:{id:project.id,directory:project.worktree}}:project}))
  const errors:string[]=[];let responsePlan:Extract<import("@orchestra/client").ServerBoardNativePlanOutput,{kind:"verified"}>|undefined
  page.on("pageerror",e=>errors.push(e.message))
  await page.route("**/api/board/native/**",async route=>{
    const u=new URL(route.request().url())
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers:{...cors,"access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"*"}})
    expect(route.request().method()).toBe("GET")
    const response=await route.fetch({url:"http://127.0.0.1:"+fixture.port+u.pathname+u.search,headers:{...route.request().headers(),authorization:auth}})
    if(u.pathname.endsWith("/plan")){expect(response.status()).toBe(200);responsePlan=await response.json()}
    await route.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":"*"}})
  })
  await page.setViewportSize({width:1280,height:800});await page.goto("/")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button",{name:"Project Board",exact:true}).click()
  const panel=page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  await expect(panel.getByRole("heading",{name:"Native formal plan",exact:true})).toBeVisible()
  await panel.locator(".native-view-tabs").getByRole("button",{name:"Execution",exact:true}).click()
  const wpClosed=process.env.BOARD_NATIVE_EXPECT_WP_CLOSURE==="1",wpAssessment=process.env.BOARD_NATIVE_EXPECT_WP_ASSESSMENT==="1"||wpClosed,wpGeneral=process.env.BOARD_NATIVE_EXPECT_WP_GENERAL==="1"||wpAssessment,wpChain=process.env.BOARD_NATIVE_EXPECT_WP_CHAIN==="1"||wpGeneral,bothAccepted=process.env.BOARD_NATIVE_EXPECT_BOTH_TASKS==="1"||wpChain
  const card=panel.locator('[data-native-lane] [data-native-card-id="'+fixture.issueID+'"]')
  const proof=panel.locator(".native-plan-proof")
  if(wpChain&&!wpClosed)await expect(panel.locator('[data-native-lane="done"] [data-native-card-id="'+fixture.issueID+'"]')).toHaveCount(0)
  if(bothAccepted){
    const stage=wpClosed?"done":wpChain?"integration":"execution"
    const nativeColumn=wpClosed?"finished":wpChain?"integration":"backend"
    await expect(panel.locator('[data-native-lane="'+stage+'"] [data-native-card-id="'+fixture.issueID+'"][data-native-column="'+nativeColumn+'"]')).toHaveCount(1)
    if(wpClosed)await expect(card).toContainText("Officially closed")
    else {
      await expect(card).toHaveAttribute("data-native-column",nativeColumn)
      await expect(card.locator('[data-native-substatus="'+nativeColumn+'"]')).toHaveCount(0)
      await expect(panel.locator('[data-native-lane="'+stage+'"] .board-col-head b')).toHaveText(wpChain?"Integration":"Execution")
    }
    const range=panel.locator(".native-flow-range"),flow=panel.locator(".native-flow-scroll")
    const jump=panel.getByRole("combobox",{name:"Go to stage",exact:true})
    await page.setViewportSize({width:390,height:844})
    await jump.selectOption(stage)
    const selectedRange="Stage "+(wpClosed?5:wpChain?4:3)+" of 5"
    await expect(range).toHaveText(selectedRange)
    await expect(card).toBeInViewport()
    const scroll=await flow.evaluate(element=>element.scrollLeft)
    await card.click();await expect(proof).toBeVisible()
    await panel.getByRole("button",{name:"Back to the board"}).click()
    await expect(card).toBeFocused()
    await expect(range).toHaveText(selectedRange)
    await expect(jump).toHaveValue(stage)
    await expect.poll(()=>flow.evaluate(element=>Math.abs(element.scrollLeft-scroll)<=2)).toBe(true)
    await expect(card).toBeInViewport()
    await page.setViewportSize({width:1280,height:800})
    await expect(range).toHaveText("Stages 1–5 of 5")
  }
  await card.click()
  await expect(proof).toBeVisible()
  const policyPinned=process.env.BOARD_NATIVE_EXPECT_WP_POLICY_PIN==="1"
  if(policyPinned){
    const pin=responsePlan?.wpAcceptancePin;expect(pin?.policy.requiredCases).toHaveLength(2)
    if(wpClosed)expect(responsePlan?.wpClosure?.proof.policyHash).toBe(pin!.policyHash)
    else{
      const policy=proof.locator("[data-native-wp-policy]");await expect(policy.locator("summary")).toHaveText("Acceptance policy · 2")
      await policy.locator("summary").click()
      for(const c of pin!.policy.requiredCases){const row=policy.locator(".native-journal-row").filter({hasText:c.name});await expect(row.getByText(c.name,{exact:true})).toBeVisible();await expect(row.getByText(c.file+" · Assertions required: "+c.minAssertions,{exact:true})).toBeVisible()}
      await expect(policy.getByText(pin!.policy.policyRef,{exact:true})).toBeVisible();await expect(policy.getByText(pin!.policyHash,{exact:true})).toBeVisible()
      await policy.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-wp-policy-desktop.png",fullPage:true})
      await page.setViewportSize({width:390,height:844});await policy.scrollIntoViewIfNeeded();expect(await policy.evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);await page.screenshot({path:"test-results/native-wp-policy-mobile.png",fullPage:true})
      await page.setViewportSize({width:1280,height:800});await policy.locator("summary").click()
    }
  }else expect(responsePlan?.wpAcceptancePin).toBeUndefined()
  if(wpAssessment){
    const assessment=proof.locator(".native-wp-assessment");await expect(assessment.getByRole("heading",{name:"Integration assessment",exact:true})).toBeVisible()
    await expect(assessment.getByText("Advisory: ready",{exact:true})).toBeVisible()
    await expect(assessment.getByText("Assessment only. Declared controls recorded; named test coverage not verified. Not official acceptance.",{exact:true})).toBeVisible()
    expect(responsePlan?.wpAssessment).toMatchObject({coverage:"declared-controls-only",report:{verdict:"ready"}})
    for(const name of ["Completeness Criteria","Success Criteria","Invariants","Quality Standards","Definition of Done"])await expect(assessment.getByText(name+" · Criterion satisfied",{exact:true})).toBeVisible()
    await assessment.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-wp-assessment-desktop.png",fullPage:true})
    await page.setViewportSize({width:390,height:844});await assessment.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-wp-assessment-mobile.png",fullPage:true})
    await page.setViewportSize({width:1280,height:800})
  }

  if(wpClosed){
    const closed=proof.locator("[data-native-wp-closure]");await expect(closed.getByRole("heading",{name:"Official WP closure",exact:true})).toBeVisible()
    await expect(closed.getByText("Closed by Maestro",{exact:true})).toBeVisible()
    await expect(closed.getByText("2 required named cases satisfied under the recorded policy.",{exact:true})).toBeVisible()
    const close=responsePlan?.wpClosure
    expect(close?.proof.policy.requiredCases).toHaveLength(2)
    await expect(closed.locator("code").filter({hasText:close!.proof.commitSHA.slice(0,12)}).first()).toHaveAttribute("title",close!.proof.commitSHA)
    await closed.getByText("Required cases · 2",{exact:true}).click()
    for(const c of close!.proof.policy.requiredCases){
      const row=closed.locator(".native-journal-row").filter({hasText:c.name})
      await expect(row.getByText(c.name,{exact:true})).toBeVisible()
      await expect(row.getByText(c.file+" · Assertions required: "+c.minAssertions,{exact:true})).toBeVisible()
    }
    await closed.getByText("Required cases · 2",{exact:true}).click()
    await closed.locator("details").last().locator("summary").click()
    if(policyPinned)await expect(closed.getByText(responsePlan!.wpAcceptancePin!.policyHash,{exact:true})).toBeVisible()
    for(const ref of [close!.receiptRef,close!.proof.commitSHA,close!.proof.acceptedRef,close!.proof.policy.policyRef,close!.proof.packageObservationID])
      await expect(closed.getByText(ref,{exact:true})).toBeVisible()
    await closed.locator("details").last().locator("summary").click()
    await closed.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-wp-closure-desktop.png",fullPage:true})
    await page.setViewportSize({width:390,height:844});await closed.scrollIntoViewIfNeeded();expect(await closed.evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);await page.screenshot({path:"test-results/native-wp-closure-mobile.png",fullPage:true});await page.setViewportSize({width:1280,height:800})
  }else await expect(proof.locator("[data-native-wp-closure]")).toHaveCount(0)
  const root=responsePlan?.tasks?.find(t=>t.title==="Specify CSV schema"),exported=responsePlan?.tasks?.find(t=>t.title==="Implement CSV export")
  expect(root?.id).toBeDefined();expect(exported?.id).toBeDefined()
  const task=panel.locator('[data-native-task-id="'+root!.id+'"]');if(wpClosed)await expect(task.locator("summary").first()).toHaveText("Specify CSV schema · Accepted");await task.locator("summary").first().click()
  const dependentQueued=process.env.BOARD_NATIVE_EXPECT_TASK_DEPENDENT==="1",accepted=process.env.BOARD_NATIVE_EXPECT_TASK_ACCEPTANCE==="1"||dependentQueued||bothAccepted,graded=process.env.BOARD_NATIVE_EXPECT_TASK_GRADE==="1"||accepted,reviewed=process.env.BOARD_NATIVE_EXPECT_TASK_REVIEW==="1"||graded
  await expect(task.getByText(accepted?"Accepted":graded?"Verification passed; official acceptance pending":reviewed?"Review approved; verification pending":"Response recorded; evaluation pending",{exact:true})).toBeVisible()
  if(accepted)await expect(task.locator("summary").first().locator(".native-task-summary-status")).toHaveAttribute("data-tone","accepted")
  await expect(task.getByText("Sibling dependencies satisfied",{exact:true})).toBeVisible()
  await expect(task.locator(".native-task-evidence")).not.toHaveAttribute("open","")
  await task.locator(".native-task-evidence summary").click()
  await expect(task.getByText(/Execution receipt · step/)).toBeVisible()
  const dependent=panel.locator('[data-native-task-id="'+exported!.id+'"]');await dependent.locator("summary").first().click()
  await expect(dependent.getByText(accepted?"Sibling dependencies satisfied":"Awaits official sibling closure",{exact:true})).toBeVisible()
  const record=responsePlan?.tasks?.find(t=>t.taskMandateStatus===(accepted?"accepted":graded?"grade-recorded":reviewed?"review-recorded":"turn-recorded"))
  expect(record?.taskTurn).toBeDefined()
  await expect(task.getByText(record!.taskTurn!.receipt.stepEndedEventID,{exact:false})).toBeVisible()
  if(reviewed){
    expect(record?.taskReviewResult?.verdict).toBe("APPROVE")
    expect(record?.taskReviewResult?.receipt.successEventID).toBeDefined()
    await expect(task.getByText(record!.taskReviewResult!.reviewReceiptID,{exact:false})).toBeVisible()
    await expect(task.getByText(record!.taskReviewResult!.receipt.successEventID,{exact:false})).toBeVisible()
  }
  if(graded){
    expect(record?.taskGradeResult?.proof.evaluation.outcome).toBe("complete")
    expect(record?.taskGradeResult?.proof.checklist).toHaveLength(3)
    await expect(task.getByText(record!.taskGradeResult!.proof.anchor,{exact:false})).toBeVisible()
    await expect(task.getByText(record!.taskGradeResult!.proof.checklist[0]!.oracle,{exact:false})).toBeVisible()
  }
  if(accepted){
    expect(record?.taskAcceptance?.proof.commitSHA).toBeDefined()
    await expect(task.getByText(record!.taskAcceptance!.proof.commitSHA,{exact:false})).toBeVisible()
    await expect(task.getByText(record!.taskAcceptance!.proof.acceptedRef,{exact:false})).toBeVisible()
  }
  if(dependentQueued||bothAccepted){
    expect(exported?.taskMandateStatus).toBe(bothAccepted?"accepted":"queued")
    expect(exported?.taskDependencyBasis?.commitSHA).toBe(record!.taskAcceptance!.proof.commitSHA)
    expect(exported?.taskDependencyBasis?.acceptanceEventID).toBe(record!.taskAcceptance!.eventID)
    await expect(dependent.getByText(bothAccepted?"Accepted":"Input queued",{exact:true})).toBeVisible()
    await dependent.locator(".native-task-evidence summary").click()
    await expect(dependent.getByText(exported!.taskDependencyBasis!.commitSHA,{exact:false})).toBeVisible()
    await expect(dependent.getByText(exported!.taskDependencyBasis!.acceptanceEventID,{exact:false})).toBeVisible()
    if(bothAccepted){
      expect(exported?.taskAcceptance?.proof.baseSHA).toBe(record!.taskAcceptance!.proof.commitSHA)
      expect(exported?.taskAcceptance?.proof.commitSHA).toBeDefined()
      expect(exported?.taskAcceptance?.proof.commitSHA).not.toBe(record!.taskAcceptance!.proof.commitSHA)
      await expect(dependent.getByText(exported!.taskAcceptance!.proof.commitSHA,{exact:false})).toBeVisible()
      await expect(dependent.getByText(exported!.taskAcceptance!.proof.acceptedRef,{exact:false})).toBeVisible()
    }
    await dependent.locator(".native-task-evidence summary").click()
  }
  expect(responsePlan?.review.status).toBe("recorded-approval")
  expect(JSON.stringify(responsePlan)).not.toContain("Controlled isolated Task reply")
  await task.locator(".native-task-evidence summary").click()
  await task.scrollIntoViewIfNeeded()
  await page.screenshot({path:wpGeneral?"test-results/native-wp-general-desktop.png":wpChain?"test-results/native-wp-chain-desktop.png":bothAccepted?"test-results/native-task-both-accepted-desktop.png":dependentQueued?"test-results/native-task-dependent-desktop.png":accepted?"test-results/native-task-accepted-desktop.png":graded?"test-results/native-task-grade-desktop.png":reviewed?"test-results/native-task-review-desktop.png":"test-results/native-task-turn-desktop.png",fullPage:true})
  await page.setViewportSize({width:390,height:844})
  expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
  await page.screenshot({path:wpGeneral?"test-results/native-wp-general-mobile.png":wpChain?"test-results/native-wp-chain-mobile.png":bothAccepted?"test-results/native-task-both-accepted-mobile.png":dependentQueued?"test-results/native-task-dependent-mobile.png":accepted?"test-results/native-task-accepted-mobile.png":graded?"test-results/native-task-grade-mobile.png":reviewed?"test-results/native-task-review-mobile.png":"test-results/native-task-turn-mobile.png",fullPage:true})
  if(wpChain){
    await panel.getByRole("tab",{name:"History",exact:true}).click()
    const chain=panel.locator(".native-journal-row").filter({hasText:"Task chain ready for integration"})
    await expect(chain).toHaveCount(1)
    await expect(chain.getByText(exported!.taskAcceptance!.proof.commitSHA,{exact:false})).toBeVisible()
    await expect(chain.getByText(/wp-chain-[a-f0-9]{64}/)).toBeVisible()
    await expect(panel.locator(".native-journal-row").filter({hasText:"Officially closed"})).toHaveCount(0)
    if(wpAssessment){
      const assessment=panel.locator(".native-journal-row").filter({hasText:"Integration assessment recorded"})
      await expect(assessment).toHaveCount(1)
      await expect(assessment.getByText("Advisory: ready; official closure pending",{exact:true})).toBeVisible()
      await expect(assessment.getByText(responsePlan!.wpAssessment!.replyID,{exact:false})).toBeVisible()
      await expect(assessment.getByText(responsePlan!.wpAssessment!.report.candidateRef,{exact:false})).toBeVisible()
    }
    if(wpClosed){
      const closure=panel.locator(".native-journal-row").filter({hasText:"Official WP closure"})
      await expect(closure).toHaveCount(1)
      await expect(closure.getByText(responsePlan!.wpClosure!.receiptRef,{exact:false})).toBeVisible()
      await expect(closure.getByText(responsePlan!.wpAssessment!.report.candidateRef,{exact:false})).toBeVisible()
      await closure.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-wp-closure-history-mobile.png",fullPage:true})
      await page.setViewportSize({width:1280,height:800});await closure.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-wp-closure-history-desktop.png",fullPage:true})
    }
    if(wpGeneral){
      const bound=panel.locator(".native-journal-row").filter({hasText:"Integrator bound to Task chain"}),queued=panel.locator(".native-journal-row").filter({hasText:"Integration input queued"})
      await expect(bound).toHaveCount(1);await expect(queued).toHaveCount(1)
      await expect(bound.getByText(/ses_board_wp_integrate_[a-f0-9]{64}/)).toBeVisible()
      await expect(queued.getByText(/msg_[a-f0-9]{64}/)).toBeVisible()
      await queued.scrollIntoViewIfNeeded()
      await page.screenshot({path:"test-results/native-wp-general-history-mobile.png",fullPage:true})
      await page.setViewportSize({width:1280,height:800});await queued.scrollIntoViewIfNeeded()
      await page.screenshot({path:"test-results/native-wp-general-history-desktop.png",fullPage:true})
    }

  }
  expect(errors).toEqual([])
})
