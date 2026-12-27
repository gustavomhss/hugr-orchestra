import {expect,test} from "@playwright/test"
import {setupCompactNavigation} from "./compact-navigation.fixture"
import type {ServerBoardNativeScopeInput,ServerBoardNativeScopeOutput} from "@orchestra/client"
type ScopeBody=Omit<ServerBoardNativeScopeInput,"coreProjectID"|"action">&{action:Extract<ServerBoardNativeScopeInput["action"],{kind:"wp-acceptance-policy-set"}>}
test("actual owner acceptance policy Workroom, exact replay and CAS",async({page,request})=>{
  if(!process.env.BOARD_NATIVE_STAGE_UI)throw Error("Requires disposable actual CLI host")
  const fixture=JSON.parse(process.env.BOARD_NATIVE_STAGE_UI) as {coreID:string;boardID:string;issueID:string;secondIssueID:string;referenceID:string;authority:string;secondary:string;port:number}
  await setupCompactNavigation(page,{selected:true})
  const cors={"access-control-allow-origin":"*","content-type":"application/json"},auth="Basic "+Buffer.from("orchestra:secret").toString("base64")
  const project={id:fixture.coreID,name:"Native staging",worktree:"/work/compact-navigation",vcs:"git",time:{created:1,updated:1},sandboxes:[]}
  await page.route(u=>u.pathname==="/api/project"||u.pathname==="/project",route=>route.fulfill({status:200,headers:cors,json:[project]}))
  await page.route(u=>u.pathname==="/api/location"||u.pathname==="/project/current",route=>route.fulfill({status:200,headers:cors,json:new URL(route.request().url()).pathname==="/api/location"?{directory:project.worktree,project:{id:project.id,directory:project.worktree}}:project}))
  const base="http://127.0.0.1:"+fixture.port+"/api/board/native/project/"+fixture.coreID
  let loseFirst=true,conflictNext=false
  let holdScope:Promise<void>|undefined,scopeHeld:(()=>void)|undefined

  const posts:ScopeBody[]=[],receipts:ServerBoardNativeScopeOutput[]=[],stagePosts:unknown[]=[],errors:string[]=[]
  page.on("pageerror",e=>errors.push(e.message))
  await page.route("**/api/board/native/**",async route=>{
    const u=new URL(route.request().url())
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers:{...cors,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"}})
    expect(u.pathname.startsWith("/api/board/native/project/"+fixture.coreID)).toBe(true)
    const post=route.request().method()==="POST",scope=post&&u.pathname.endsWith("/scope")
    if(scope){
      const body=route.request().postDataJSON() as ScopeBody;posts.push(body)
      if(conflictNext){conflictNext=false;const concurrent=await request.post(base+"/scope",{headers:{authorization:auth},data:{projectID:fixture.boardID,commandID:crypto.randomUUID(),action:{...body.action,selection:{mode:"local-maestro-linear-named-v1",requiredCases:[{file:"test/fixture.test.ts",name:"Concurrent owner case",minAssertions:1}]}}}});expect(concurrent.status()).toBe(200)}
    }else if(post){expect(u.pathname.endsWith("/planning")).toBe(true);stagePosts.push(route.request().postDataJSON())}
    const response=await route.fetch({url:"http://127.0.0.1:"+fixture.port+u.pathname+u.search,headers:{...route.request().headers(),authorization:auth}})
    if(scope&&response.status()===200){receipts.push(await response.json());if(loseFirst){loseFirst=false;return route.abort("failed")}}
    if(!post&&u.pathname.endsWith("/scope")&&holdScope){
      const gate=holdScope;holdScope=undefined;scopeHeld?.();await gate
      // The selected card may have unmounted and aborted this exact prior read.
      await route.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":"*"}}).catch(()=>{})
      return
    }
    await route.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":"*"}})
  })
  const get=async(path:string)=>{const r=await request.get(base+path,{headers:{authorization:auth}});expect(r.status()).toBe(200);return r.json()}
  const live=async(id=fixture.issueID)=>(await get("/scope")).wpPolicies.find((p:{issueID:string})=>p.issueID===id)
  await page.setViewportSize({width:1280,height:800});await page.goto("/")
  const openBoard=()=>page.locator('[data-component="orchestra-sidebar"]').getByRole("button",{name:"Project Board",exact:true}).click()
  await openBoard()
  const panel=page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  await expect(panel.getByRole("heading",{name:"Native staging",exact:true})).toBeVisible()
  const backlog=()=>panel.locator(".native-view-tabs").getByRole("button",{name:"Backlog",exact:true}).click()
  const openCard=async(id=fixture.issueID)=>{await backlog();await panel.locator('[data-native-card-id="'+id+'"]').click()}
  await openCard()
  const editor=panel.locator("[data-native-policy-editor]"),summary=editor.locator(":scope > summary"),rows=editor.locator(".native-policy-row")
  await expect(summary).toContainText("Not configured");await summary.focus();await summary.press("Enter")
  await editor.getByRole("button",{name:"Configure policy",exact:true}).click()
  const save=editor.getByRole("button",{name:"Save policy",exact:true})
  await expect(save).toBeDisabled();await expect(rows.first().getByLabel("Repository-relative test file")).toBeFocused()
  const fill=async(i:number,file:string,name:string,count:string)=>{const r=rows.nth(i);await r.getByLabel("Repository-relative test file").fill(file);await r.getByLabel("Exact test name").fill(name);await r.getByLabel("Minimum assertions").fill(count)}
  await fill(0,"test/fixture.test.ts","API contract","1")
  await editor.getByRole("button",{name:"Add test case",exact:true}).click()
  await fill(1,"test/export.test.ts","Export contract","2")
  await editor.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-owner-policy-editor-desktop.png",fullPage:true})
  await page.setViewportSize({width:390,height:844});await rows.last().scrollIntoViewIfNeeded();expect(await editor.evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);await page.screenshot({path:"test-results/native-owner-policy-editor-mobile.png",fullPage:true})
  await page.setViewportSize({width:320,height:750});await rows.first().getByLabel("Repository-relative test file").fill("packages/very-long-fixture-directory/nested/another-directory/test/acceptance-case.test.ts");await rows.first().scrollIntoViewIfNeeded();expect(await editor.evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);await page.screenshot({path:"test-results/native-owner-policy-editor-320.png",fullPage:true});await rows.first().getByLabel("Repository-relative test file").fill("test/fixture.test.ts")
  await page.setViewportSize({width:1280,height:800})
  const theme=page.locator('[data-slot="orchestra-theme-toggle"]');await theme.click();await expect(page.locator("html")).toHaveAttribute("data-color-scheme","light");await editor.scrollIntoViewIfNeeded();await page.screenshot({path:"test-results/native-owner-policy-editor-light.png",fullPage:true});await theme.click();await save.click()
  await expect(editor.getByText("Policy change not confirmed. Retry sends the same original cases and revision.",{exact:true})).toBeVisible()
  await expect(rows.first().getByLabel("Exact test name")).toBeDisabled()
  expect((await live()).revision).toBe(0);expect((await get("/issue/"+fixture.issueID+"/journal")).entries).toEqual([])
  await page.reload();await openBoard();await openCard()
  await expect(editor).toHaveAttribute("open","");await expect(rows.first().getByLabel("Exact test name")).toHaveValue("API contract")
  await expect(rows.last().getByLabel("Exact test name")).toHaveValue("Export contract")
  await editor.getByRole("button",{name:"Confirm same request",exact:true}).click()
  await expect(summary).toContainText("Revision 1");await expect(summary).toBeFocused();await expect(editor.getByRole("status").filter({hasText:"Policy revision recorded. No work started."})).toBeVisible()
  expect(posts[0]).toEqual(posts[1]);expect(receipts[0]).toEqual(receipts[1]);expect((await live()).eventID).toBe(receipts[0]!.eventID)
  await editor.getByRole("button",{name:"Edit policy",exact:true}).click()
  // Server canonical order is export, then fixture.
  await rows.first().getByLabel("Exact test name").fill("Revised export contract")
  conflictNext=true;await save.click()
  await expect(editor.getByText("A different policy revision is current. Your draft has not changed. Review the latest revision before saving.",{exact:true})).toBeVisible()
  await expect(editor.getByText("Concurrent owner case",{exact:true})).toBeVisible()
  await expect(rows.first().getByLabel("Exact test name")).toHaveValue("Revised export contract");await expect(save).toBeDisabled()
  await editor.getByRole("button",{name:"Use latest revision for this draft",exact:true}).click();await save.click()
  await expect(summary).toContainText("Revision 3")
  expect(posts[2]!.action.expectedRevision).toBe(0);expect(posts[3]!.action.expectedRevision).toBe(1);expect(posts[2]!.commandID).not.toBe(posts[3]!.commandID)
  expect((await live()).selection.requiredCases.map((c:{name:string})=>c.name)).toEqual(["Revised export contract","API contract"])
  await editor.getByRole("button",{name:"Revoke policy",exact:true}).click();await editor.getByRole("button",{name:"Confirm revocation",exact:true}).click()
  await expect(summary).toContainText("Revoked");expect(await live()).toMatchObject({revision:3,selection:null})
  await panel.getByRole("button",{name:"Back to the board",exact:true}).first().click();await openCard(fixture.secondIssueID)
  await expect(summary).toContainText("Not configured");expect(await live(fixture.secondIssueID)).toBeUndefined()
  let releaseScope!:()=>void
  holdScope=new Promise<void>(r=>releaseScope=r)
  const entered=new Promise<void>(r=>scopeHeld=r)
  await panel.getByRole("button",{name:"Back to the board",exact:true}).first().click();await openCard();await entered
  await panel.getByRole("button",{name:"Back to the board",exact:true}).first().click();await openCard(fixture.secondIssueID)
  await expect(summary).toContainText("Not configured");releaseScope();await expect(summary).toContainText("Not configured");await expect(editor.getByText("Policy revision recorded. No work started.",{exact:true})).toHaveCount(0)
  await panel.getByRole("button",{name:"Back to the board",exact:true}).first().click();await openCard()
  await expect(summary).toContainText("Revoked");await summary.click();await editor.getByRole("button",{name:"Configure policy",exact:true}).click()
  await fill(0,"test/fixture.test.ts","API contract","1");await save.click();await expect(summary).toContainText("Revision 5")
  expect((await live()).revision).toBe(4);expect((await get("/issue/"+fixture.issueID+"/journal")).entries).toEqual([])
  if(process.env.BOARD_NATIVE_POLICY_STAGE==="1"){
    const selector=panel.getByLabel("Existing Maestro authority"),prepare=panel.getByRole("button",{name:"Prepare planning",exact:true});await selector.selectOption(fixture.authority);await prepare.click()
    await expect(panel.getByText("Planning and Maestro admission prepared. Awaiting assessment.",{exact:true})).toBeVisible()
    await expect.poll(async()=>stagePosts.length).toBe(1)
    const options=await get("/issue/"+fixture.issueID+"/planning")
    expect(options.preparation).toMatchObject({planningStatus:"queued",authorityStatus:"queued",admissionOutcome:null})
    expect((await get("/issue/"+fixture.issueID+"/journal")).entries.map((r:{kind:string})=>r.kind)).toEqual(["adopt","reserve-seat","bind"])
    await page.reload();await openBoard();await panel.locator(".native-view-tabs").getByRole("button",{name:"Execution",exact:true}).click();await panel.locator('[data-native-card-id="'+fixture.issueID+'"]').click()
    await expect(panel.getByText("Planning and Maestro admission prepared. Awaiting assessment.",{exact:true})).toBeVisible();expect(stagePosts).toHaveLength(1)

  }else{
    await expect(panel.getByText("This policy requires Task-based planning, which is not available for this work package.",{exact:true})).toBeVisible()
    await expect(panel.getByRole("button",{name:"Prepare planning",exact:true})).toHaveCount(0);expect(stagePosts).toEqual([])
  }
  await editor.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.BOARD_NATIVE_POLICY_STAGE==="1"?"test-results/native-owner-policy-stage-desktop.png":"test-results/native-owner-policy-current-desktop.png",fullPage:true})
  expect(errors).toEqual([])
})
