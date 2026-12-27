import { expect, test } from "@playwright/test"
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
  await proof.locator("summary").getByText("Plan readiness checks · 5",{exact:true}).click()
  await expect(proof.getByText("These checks establish plan readiness, not implementation acceptance.",{exact:true})).toBeVisible()
  await expect(proof.getByText("contract-sections · PASS",{exact:true})).toBeVisible()
  expect(actual.length).toBeGreaterThanOrEqual(2)
  expect(actual[0]).toMatchObject({kind:"verified",projectID:fixture.boardID,issueID:fixture.issueID,planRef:fixture.planRef,through:fixture.through,review:{status:"blocked",receiptID:null}})
  expect(JSON.stringify(actual[0])).not.toContain("Board-host assigned planning context")
  expect(seen.every(p=>p.includes(fixture.issueID))).toBe(true)
  expect(errors).toEqual([])
})
