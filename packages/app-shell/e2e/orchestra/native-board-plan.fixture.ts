import { expect, test } from "@playwright/test"
import type {ServerBoardNativeInsightsOutput} from "@orchestra/client"
import { setupCompactNavigation } from "./compact-navigation.fixture"

test("native Workroom reads actual qualified historical plan and drops stale card response",async({page,request})=>{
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
  let delayFirst=true,firstReceived=false
  page.on("pageerror",e=>errors.push(e.message))
  await page.route("**/api/board/native/**",async route=>{
    const u=new URL(route.request().url())
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers:{...cors,"access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"*"}})
    expect(route.request().method()).toBe("GET")
    expect(u.pathname.startsWith("/api/board/native/project/"+fixture.coreID)).toBe(true)
    const response=await route.fetch({url:"http://127.0.0.1:"+fixture.port+u.pathname+u.search,headers:{...route.request().headers(),authorization:auth}})
    if(u.pathname.endsWith("/plan")){
      expect(response.status()).toBe(200);expect(u.searchParams.get("through")).toBe(String(fixture.through));seen.push(u.pathname+u.search)
      actual.push(await response.json())
      if(delayFirst){delayFirst=false;firstReceived=true;await delayed}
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
  await panel.locator(".native-view-tabs").getByRole("button",{name:"Execution",exact:true}).click()
  const openPlan=()=>panel.locator('[data-native-lane="lucy-plan"]').getByRole("button").filter({hasText:"CSV plan"}).click()
  await openPlan();await expect.poll(()=>firstReceived).toBe(true)
  await panel.getByRole("button",{name:"Back to the board"}).click()
  await panel.locator('[data-native-lane="archie-plan"]').getByRole("button").filter({hasText:"Blocked plan"}).click()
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
  await view("Overview");await panel.locator(".native-scope-row").filter({hasText:"FIFO campaign"}).click()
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
