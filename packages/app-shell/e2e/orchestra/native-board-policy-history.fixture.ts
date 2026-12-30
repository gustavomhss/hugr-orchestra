import {expect,test} from "@playwright/test"
import {setupCompactNavigation} from "./compact-navigation.fixture"
test("actual Workroom retains reviewed pin after current owner policy changes",async({page,request})=>{
  if(!process.env.BOARD_NATIVE_STAGE_UI)throw Error("Requires actual persisted owner policy fixture")
  const fixture=JSON.parse(process.env.BOARD_NATIVE_STAGE_UI) as {coreID:string;boardID:string;issueID:string;through:number;port:number}
  await setupCompactNavigation(page,{selected:true})
  const cors={"access-control-allow-origin":"*","content-type":"application/json"},auth="Basic "+Buffer.from("orchestra:secret").toString("base64"),base="http://127.0.0.1:"+fixture.port+"/api/board/native/project/"+fixture.coreID
  const project={id:fixture.coreID,name:"Native formal plan",worktree:"/work/compact-navigation",vcs:"git",time:{created:1,updated:1},sandboxes:[]}
  await page.route(u=>u.pathname==="/api/project"||u.pathname==="/project",route=>route.fulfill({status:200,headers:cors,json:[project]}))
  await page.route(u=>u.pathname==="/api/location"||u.pathname==="/project/current",route=>route.fulfill({status:200,headers:cors,json:new URL(route.request().url()).pathname==="/api/location"?{directory:project.worktree,project:{id:project.id,directory:project.worktree}}:project}))
  const posts:unknown[]=[],errors:string[]=[]
  page.on("pageerror",e=>errors.push(e.message))
  await page.route("**/api/board/native/**",async route=>{
    const u=new URL(route.request().url())
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers:{...cors,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"}})
    expect(u.pathname.startsWith("/api/board/native/project/"+fixture.coreID)).toBe(true)
    if(route.request().method()==="POST"){expect(u.pathname.endsWith("/scope")).toBe(true);posts.push(route.request().postDataJSON())}
    const response=await route.fetch({url:"http://127.0.0.1:"+fixture.port+u.pathname+u.search,headers:{...route.request().headers(),authorization:auth}})
    await route.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":"*"}})
  })
  const get=async(path:string)=>{const r=await request.get(base+path,{headers:{authorization:auth}});expect(r.status()).toBe(200);return r.json()}
  const before=await get("/issue/"+fixture.issueID+"/plan?through="+fixture.through)
  expect(before.kind).toBe("verified");expect(before.wpAcceptancePin.policy.policyRef).toMatch(/^evt_board_wp_policy_/);expect(before.wpAcceptancePin.policy.requiredCases).toHaveLength(2)
  const closed=process.env.BOARD_NATIVE_POLICY_HISTORY_CLOSED==="1"
  await page.setViewportSize({width:1280,height:800});await page.goto("/")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button",{name:"Project Board",exact:true}).click()
  const panel=page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  await expect(panel.getByRole("heading",{name:"Native formal plan",exact:true})).toBeVisible()
  await panel.locator(".native-view-tabs").getByRole("button",{name:"Execution",exact:true}).click()
  await panel.locator('[data-native-lane="'+(closed?"done":"integration")+'"] [data-native-card-id="'+fixture.issueID+'"][data-native-column="'+(closed?"finished":"integration")+'"]').click()
  const editor=panel.locator("[data-native-policy-editor]"),proof=panel.locator(".native-plan-proof")
  await expect(proof).toBeVisible()
  if(closed){
    await expect(editor).toHaveCount(0);await expect(proof.getByText("Closed by Maestro",{exact:true})).toBeVisible()
    expect((await get("/scope")).candidates.find((p:{issueID:string})=>p.issueID===fixture.issueID).wpPolicy).toEqual({canSet:false,canRevoke:false,reason:"Exact open captured WP required"})
    expect(posts).toEqual([]);expect(await get("/issue/"+fixture.issueID+"/plan?through="+fixture.through)).toEqual(before)
    return
  }
  await editor.locator(":scope > summary").click();await expect(editor.locator('[data-policy-pin="matches"]')).toBeVisible()
  const revised=before.wpAcceptancePin.policy.requiredCases[0]
  await editor.getByRole("button",{name:"Edit policy",exact:true}).click()
  await editor.getByRole("button",{name:"Remove test case 2",exact:true}).click()
  await editor.getByRole("button",{name:"Save policy",exact:true}).click()
  await expect(editor.locator('[data-policy-pin="drift"]')).toBeVisible()
  await editor.locator(":scope > summary").click();await expect(editor.locator("[data-native-policy-held]")).toHaveText("Execution held: policy mismatch");await expect(editor.locator('[data-policy-pin="drift"]')).not.toBeVisible()
  await page.setViewportSize({width:320,height:750});await editor.scrollIntoViewIfNeeded();expect(await editor.evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);await page.screenshot({path:"test-results/native-owner-policy-held-320.png",fullPage:true})
  await page.setViewportSize({width:1280,height:800});await editor.locator(":scope > summary").click()

  await expect(editor.getByRole("status").filter({hasText:"Policy revision recorded. No work started."})).toBeVisible()
  const curr=(await get("/scope")).wpPolicies.find((p:{issueID:string})=>p.issueID===fixture.issueID)
  expect(curr.revision).toBe(1);expect(curr.eventID).not.toBe(before.wpAcceptancePin.policy.policyRef);expect(curr.selection.requiredCases).toEqual([revised])
  const historical=proof.locator("[data-native-wp-policy]")
  await historical.locator("summary").click();for(const c of before.wpAcceptancePin.policy.requiredCases)await expect(historical.getByText(c.name,{exact:true})).toBeVisible()
  await expect(historical.getByText(before.wpAcceptancePin.policy.policyRef,{exact:true})).toBeVisible();await expect(historical.getByText(before.wpAcceptancePin.policyHash,{exact:true})).toBeVisible()
  const pinned=await get("/issue/"+fixture.issueID+"/plan?through="+fixture.through)
  expect(pinned).toEqual(before);expect(posts).toHaveLength(1)
  const current=await get("");expect(current.cards.find((c:{issue:{id:string}})=>c.issue.id===fixture.issueID).native.column).toBe("integration")
  await editor.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-owner-policy-drift-desktop.png",fullPage:true});await page.setViewportSize({width:390,height:844});await editor.scrollIntoViewIfNeeded();expect(await editor.evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);await page.screenshot({path:"test-results/native-owner-policy-drift-mobile.png",fullPage:true})
  expect(errors).toEqual([])
})
