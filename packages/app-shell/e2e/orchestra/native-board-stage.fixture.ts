import { expect, test } from "@playwright/test"
import { setupCompactNavigation } from "./compact-navigation.fixture"

test("native Board stages one exact real retained Archie session through CLI HTTP, without inference", async ({ page, request }) => {
  if(!process.env.BOARD_NATIVE_STAGE_UI)throw Error("Requires disposable native CLI fixture")
  const fixture=JSON.parse(process.env.BOARD_NATIVE_STAGE_UI!) as {coreID:string;boardID:string;issueID:string;authority:string;secondary:string;port:number;directory:string}
  await setupCompactNavigation(page,{selected:true})
  const cors={"access-control-allow-origin":"*","content-type":"application/json"}
  const auth="Basic "+Buffer.from("orchestra:secret").toString("base64")
  const project={id:fixture.coreID,name:"Native staging",worktree:"/work/compact-navigation",vcs:"git",time:{created:1,updated:1},sandboxes:[]}
  await page.route(u=>u.pathname==="/api/project"||u.pathname==="/project",route=>route.fulfill({status:200,headers:cors,json:[project]}))
  await page.route(u=>u.pathname==="/api/location"||u.pathname==="/project/current",route=>route.fulfill({status:200,headers:cors,json:new URL(route.request().url()).pathname==="/api/location"?{directory:project.worktree,project:{id:project.id,directory:project.worktree}}:project}))
  const errors:string[]=[],payloads:unknown[]=[],receipts:unknown[]=[]
  let loseFirst=true
  page.on("pageerror",e=>errors.push(e.message))
  await page.route("**/api/board/native/**",async route=>{
    const u=new URL(route.request().url())
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers:{...cors,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"}})
    expect(u.pathname.startsWith("/api/board/native/project/"+fixture.coreID)).toBe(true)
    const post=route.request().method()==="POST"
    if(post){expect(u.pathname).toBe("/api/board/native/project/"+fixture.coreID+"/issue/"+fixture.issueID+"/planning");payloads.push(route.request().postDataJSON())}
    const response=await route.fetch({url:"http://127.0.0.1:"+fixture.port+u.pathname+u.search,headers:{...route.request().headers(),authorization:auth}})
    if(post){expect(response.status()).toBe(200);receipts.push(await response.json());if(loseFirst){loseFirst=false;return route.abort("failed")}}
    await route.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":"*"}})
  })
  await page.setViewportSize({width:1280,height:800})
  await page.goto("/")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button",{name:"Project Board",exact:true}).click()
  const panel=page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  await expect(panel.getByRole("heading",{name:"Native staging",exact:true})).toBeVisible()
  await panel.locator(".native-view-tabs").getByRole("button",{name:"Backlog",exact:true}).click()
  await panel.getByRole("button").filter({hasText:"Actual staged WP"}).click()
  await expect(panel.getByText("Full real intention for staging; no inference authorized.",{exact:true})).toBeVisible()
  const selector=panel.getByLabel("Existing Maestro authority")
  await expect(selector.locator("option")).toHaveCount(3)
  await expect(selector).toHaveValue("")
  const prepare=panel.getByRole("button",{name:"Prepare planning",exact:true})
  await expect(prepare).toBeDisabled()
  await selector.selectOption(fixture.authority)
  await prepare.click()
  await expect(panel.getByRole("alert")).toContainText("Request not confirmed")
  await expect(selector).toBeDisabled()
  await panel.getByRole("button",{name:"Confirm same request",exact:true}).click()
  await expect.poll(()=>receipts.length).toBe(2)
  await expect(panel.getByRole("button",{name:"Confirm same request",exact:true})).toHaveCount(0)
  await expect(panel.getByRole("status")).toContainText("Planning and Maestro admission prepared. Awaiting assessment.")
  expect(payloads).toHaveLength(2);expect(payloads[0]).toEqual(payloads[1])
  expect(payloads[0]).toEqual({projectID:fixture.boardID,authoritySessionID:fixture.authority})
  expect(receipts).toHaveLength(2);expect(receipts[0]).toEqual(receipts[1])
  expect(receipts[0]).toMatchObject({projectID:fixture.boardID,issueID:fixture.issueID,status:"queued",authorityStatus:"queued",admissionOutcome:null})
  const base="http://127.0.0.1:"+fixture.port+"/api/board/native/project/"+fixture.coreID
  const prepRead=await request.get(base+"/issue/"+fixture.issueID+"/planning",{headers:{authorization:auth}})
  expect(prepRead.status()).toBe(200)
  const prepared=(await prepRead.json()).preparation
  expect(prepared).toMatchObject({planningStatus:"queued",authorityStatus:"queued",admissionOutcome:null})
  expect(prepared.planningInputID).toBe((receipts[0] as {inputID:string}).inputID)
  expect(prepared.authorityInputID).toBe((receipts[0] as {authorityInputID:string}).authorityInputID)
  const journal=await request.get(base+"/issue/"+fixture.issueID+"/journal",{headers:{authorization:auth}})
  expect(journal.status()).toBe(200);expect((await journal.json()).entries.map((e:{kind:string})=>e.kind)).toEqual(["adopt","reserve-seat","bind"])
  const read=await request.get(base,{headers:{authorization:auth}})
  const card=(await read.json()).cards.find((c:{issue:{id:string}})=>c.issue.id===fixture.issueID)
  expect(card.native.column).toBe("archie-plan");expect(card.issue.body).toBe("Full real intention for staging; no inference authorized.")
  await page.reload()
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button",{name:"Project Board",exact:true}).click()
  await panel.locator(".native-view-tabs").getByRole("button",{name:"Execution",exact:true}).click()
  await panel.locator('[data-native-lane="planning"] [data-native-card-id][data-native-column="archie-plan"]').filter({hasText:"Actual staged WP"}).click()
  await expect(panel.getByRole("status")).toContainText("Planning and Maestro admission prepared. Awaiting assessment.")
  await expect(panel.getByRole("button",{name:"Prepare planning",exact:true})).toHaveCount(0)
  expect(payloads).toHaveLength(2)
  expect(errors).toEqual([])
})
