import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {catalog} from '../src/catalog';
import {tilesFor} from '../server/rules.mjs';

test.beforeEach(async({page})=>{
 await page.addInitScript(()=>{
  if(!localStorage.getItem('w2w_lang_v1'))localStorage.setItem('w2w_lang_v1','en');
  localStorage.setItem('w2w_consent_v1','accepted');
  localStorage.setItem('w2w_camera_permission_v1','granted');
  localStorage.setItem('w2w_camera_gate_done_v1','1');
  if(!localStorage.getItem('w2w_session_v1'))localStorage.setItem('w2w_session_v1',JSON.stringify({
   type:'guest',guestId:'guest-game-test',displayName:'Guest',avatar:0
  }));
 });
});

test('Guest can find campus bins, filter categories, and choose a Food Center floor',async({page},info)=>{
 await page.goto('/');
 await page.getByTestId('nav-scan').click();
 await page.getByRole('button',{name:'Find a waste bin',exact:true}).click();
 const map=page.getByRole('region',{name:'Find a waste bin',exact:true});
 await expect(map.getByRole('button',{name:'Innovation Learning Center (ILC)',exact:true})).toBeVisible();
 await map.getByRole('button',{name:'CMU Food Center',exact:true}).click();
 const directions=map.getByRole('link',{name:'Open directions',exact:true});
 await expect(map.getByRole('button',{name:'Floor 1',exact:true})).toHaveAttribute('aria-pressed','true');
 await map.getByRole('button',{name:'Floor 2',exact:true}).click();
 await expect(map.getByRole('button',{name:'Floor 2',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(directions).toHaveAttribute('href','https://maps.app.goo.gl/ToeAUU76rmFWvNRv8');
 await map.getByRole('button',{name:'Recycling',exact:true}).click();
 await expect(map.getByRole('button',{name:'Recycling',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(directions).toHaveAttribute('href','https://maps.app.goo.gl/9UmwrVmWWsbxa8N49');
 await map.getByRole('button',{name:'Hazardous waste',exact:true}).click();
 await expect(map.getByRole('status')).toContainText('no recorded bin');
 await expect(directions).toHaveCount(0);
 await map.getByRole('button',{name:'All',exact:true}).click();
 await map.getByRole('button',{name:'CMU Food Center',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('campus-bins.png'),fullPage:true});
 await map.getByRole('button',{name:'Back to Scan',exact:true}).click();
 await expect(page.getByRole('button',{name:'Waste sorting guide',exact:true})).toBeVisible();
});

test('Scan opens and closes a bilingual waste sorting guide',async({page},info)=>{
 await page.goto('/');
 await page.getByTestId('nav-scan').click();
 const trigger=page.getByRole('button',{name:'Waste sorting guide',exact:true});
 await trigger.click();
 const guide=page.getByRole('dialog',{name:'Waste sorting guide',exact:true});
 await expect(guide).toBeVisible();
 for(const color of ['Green','Yellow','Blue','Red'])await expect(guide.getByText(color+' bin',{exact:true})).toBeVisible();
 await expect(guide.getByText('Plastic bottles',{exact:true})).toBeVisible();
 await expect(guide.getByText(/designated hazardous waste collection point/)).toBeVisible();
 const content=guide.getByRole('region',{name:'Waste categories'});
 await content.evaluate(node=>{node.scrollTop=node.scrollHeight});
 const close=guide.getByRole('button',{name:'Close guide',exact:true});
 await expect(close).toBeInViewport();
 await close.click();
 await expect(guide).not.toBeVisible();
 await expect(trigger).toBeFocused();
 await expect(page.getByRole('button',{name:'Start recording',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByTestId('settings-screen').getByTestId('lang-btn-th').click();
 await page.getByTestId('nav-scan').click();
 const thaiButton=page.getByRole('button',{name:'คู่มือแยกขยะ',exact:true});
 await thaiButton.click();
 const thai=page.getByRole('dialog',{name:'คู่มือแยกขยะ',exact:true});
 await expect(thai.getByRole('heading',{name:'ขยะอาหารและขยะอินทรีย์'})).toBeVisible();
 await expect(thai.getByText('ถังสีแดง',{exact:true})).toBeVisible();
 await thai.screenshot({path:info.outputPath('sorting-guide.png')});
 await page.keyboard.press('Escape');
 await expect(thai).not.toBeVisible();
 await expect(thaiButton).toBeFocused();
});

test('card preview orbits, zooms and closes without selecting or spending a card',async({page},info)=>{
 await page.goto('/');
 await page.getByTestId('nav-cards').click();
 const trigger=page.getByRole('button',{name:'Preview 3D model · Small Cabin',exact:true});
 await trigger.click();
 const dialog=page.getByRole('dialog',{name:'Small Cabin',exact:true});
 await expect(dialog).toBeVisible();
 const stage=dialog.locator('.model-preview-stage');
 const canvas=stage.locator('canvas');
 await expect(canvas).toBeVisible();
 const zoom=dialog.getByRole('button',{name:'Zoom in',exact:true});
 await expect(zoom).toBeEnabled();
 const initial=await stage.screenshot();
 const bounds=(await canvas.boundingBox())!;
 const x=Math.round(bounds.x+bounds.width*.45),y=Math.round(bounds.y+bounds.height*.45);
 if(info.project.name==='mobile-viewport'){
  const touch=await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+60,y:y+18}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await touch.detach();
 }else{
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+60,y+18,{steps:5});
  await page.mouse.up();
 }
 const rotated=await stage.screenshot();
 expect(rotated.equals(initial)).toBe(false);
 if(info.project.name==='mobile-viewport'){
  const touch=await page.context().newCDPSession(page);
  const points=(offset:number)=>[{x:x-offset,y,id:0},{x:x+offset,y,id:1}];
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(30)});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(41)});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await touch.detach();
 }else{
  await page.mouse.move(x,y);
  await page.mouse.wheel(0,-120);
 }
 const gestureZoomed=await stage.screenshot();
 expect(gestureZoomed.equals(rotated)).toBe(false);
 await zoom.click();
 expect((await stage.screenshot()).equals(gestureZoomed)).toBe(false);
 await dialog.getByRole('button',{name:'Reset view',exact:true}).click();
 await expect.poll(async()=>(await stage.screenshot()).equals(initial)).toBe(true);
 await dialog.screenshot({path:info.outputPath('3d-preview.png')});
 await page.keyboard.press('Escape');
 await expect(dialog).not.toBeVisible();
 await expect(trigger).toBeFocused();
 await page.getByRole('button',{name:'All cards',exact:true}).click();
 await page.getByRole('button',{name:'Preview 3D model · Tha Phae Gate',exact:true}).click();
 const landmark=page.getByRole('dialog',{name:'Tha Phae Gate',exact:true});
 await expect(landmark.locator('canvas')).toBeVisible();
 await landmark.getByRole('button',{name:'Close 3D preview',exact:true}).click();
 await expect(landmark).not.toBeVisible();
 await page.getByRole('button',{name:'Shop & upgrades',exact:true}).click();
 await page.getByRole('button',{name:'Preview 3D model · Pine Tree',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Pine Tree',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('coins')).toHaveText('500');
 await expect(page.getByTestId('nav-cards')).toHaveAttribute('aria-current','page');
});

test('builder previews and saves appearance and renders the full new catalogue',async({page},info)=>{
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await expect(page.getByTestId('ep')).toHaveText('90');
 const pick=page.getByLabel('Select tile');
 await page.getByRole('button',{name:'Pine Tree Common'}).first().click();
 await pick.selectOption('0:0');
 await page.getByRole('button',{name:'Customize model'}).click();
 await page.getByRole('button',{name:'Terracotta',exact:true}).click();
 await page.getByRole('button',{name:'Rotate left 60°',exact:true}).click();
 await expect(page.getByLabel('Model angle')).toHaveText('300°');
 const cardFromSave=async()=>(await page.request.get('/api/state').then(result=>result.json())).state.cards.find(
  (card:{q:number|null;r:number|null})=>card.q===0&&card.r===0);
 expect(await cardFromSave()).toMatchObject({rotation:0});
 await page.getByRole('button',{name:'Cancel model edits',exact:true}).click();
 await page.getByRole('button',{name:'Customize model'}).click();
 await expect(page.getByRole('button',{name:'Original',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Lagoon',exact:true}).click();
 await page.getByRole('button',{name:'Rotate right 60°',exact:true}).click();
 await page.getByRole('button',{name:'Save appearance',exact:true}).click();
 await expect(page.getByRole('button',{name:'Customize model'})).toBeVisible();
 await page.reload();
 await pick.selectOption('0:0');
 await page.getByRole('button',{name:'Customize model'}).click();
 await expect(page.getByRole('button',{name:'Lagoon',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByLabel('Model angle')).toHaveText('60°');
 expect(await cardFromSave()).toMatchObject({rotation:1,paint:'lagoon'});
 await page.screenshot({path:info.outputPath('builder.png'),fullPage:true});

 await page.route('**/api/bootstrap',async route=>{
  const response=await route.fetch();
  const fixture=await response.json();
  const tiles=tilesFor(2).map(tile=>({...tile,restored:true}));
  const cards=Object.keys(catalog).map((id,index)=>({...tiles[index],instanceId:'fixture-'+index,cardId:id,rotation:0,level:1}));
  await route.fulfill({response,json:{...fixture,state:{...fixture.state,radius:2,restoredCount:tiles.length,tiles,cards}}});
 });
 await page.reload();
 await expect(page.getByTestId('restored')).toHaveText('19 / 19');
 const canvas=page.locator('canvas[data-scene-ready]');
 await expect(canvas).toBeVisible();
 await canvas.screenshot({path:info.outputPath('catalogue.png')});
 await expect(page.getByText('3D is unavailable.',{exact:false})).not.toBeVisible();
 expect(errors).toEqual([]);
});

test('Demo shop, passport, check-in and community work through the responsive UI',async({page,request},info)=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/');
 await page.getByTestId('nav-cards').click();
 await page.getByRole('button',{name:'Shop & upgrades',exact:true}).click();
 await page.getByRole('button',{name:'Buy Pine Tree',exact:true}).click();
 await expect(page.getByTestId('coins')).toHaveText('425');
 await page.getByRole('button',{name:'Daily quests',exact:true}).click();
 await page.getByRole('button',{name:'Claim check-in Coins',exact:true}).click();
 await expect(page.getByTestId('coins')).toHaveText('445');
 await page.getByRole('button',{name:'Open travel passport',exact:true}).click();
 const destination=page.locator('.destination').filter({hasText:'Tha Phae Gate'});
 await destination.getByRole('button',{name:'Try staged visit',exact:true}).click();
 await expect(destination.getByRole('button',{name:'Stamped',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Choose a wheel',exact:true}).click();
 await page.getByRole('button',{name:'Chiang Mai',exact:true}).click();
 await expect(page.getByText('Chiang Mai wheel',{exact:true})).toBeVisible();
 await page.getByTestId('nav-social').click();
 await page.getByRole('button',{name:'Leaderboard Profile',exact:true}).click();
 const profileEditor=page.getByTestId('social-profile-editor-modal');
 await expect(profileEditor.getByText(/^[A-F0-9]{8}$/)).toBeVisible();
 await profileEditor.getByTestId('profile-save-btn').click();
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download share card',exact:true}).click();
 expect((await download).suggestedFilename()).toBe('waste-to-world-share.png');
 await request.post('/api/bootstrap',{data:{}});
 const profile=await request.post('/api/demo/social',{data:{
  action:'profile',avatar:2,visibility:'public',ranked:true,requestId:'demo-public-world'
 }});
 expect(profile.ok()).toBe(true);
 const {profile:visitorTarget}=await (await request.get('/api/demo/social')).json();
 await page.getByRole('button',{name:'Discovery',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Discover Islands'})).toBeVisible();
 const visitor=page.getByRole('listitem').filter({hasText:visitorTarget.name});
 await expect(visitor).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect.poll(()=>page.locator('.screen-motion').evaluate(node=>Number.parseFloat(getComputedStyle(node).animationDuration))).toBeLessThan(.001);
 await page.screenshot({path:info.outputPath('community.png')});
 await visitor.getByTestId('leaderboard-more-btn').click();
 await page.getByRole('button',{name:'Visit Island',exact:true}).click();
 await expect(page.getByText('Read-only visit',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Like',exact:true}).click();
 await expect(page.getByRole('button',{name:'Unlike',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('guest spins, places a newly earned card, and reloads the world',async({page},info)=>{
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await expect(page.getByTestId('ep')).toHaveText('90');
 await expect(page.locator('canvas[data-scene-ready]')).toBeVisible();
 await expect(page.getByText('3D is unavailable.',{exact:false})).not.toBeVisible();
 await page.screenshot({path:info.outputPath('world.png'),fullPage:true});
 await page.getByTestId('nav-spin').click();
 await page.getByRole('button',{name:'Spin for 30 EP'}).click();
 await expect(page.getByTestId('reward')).toContainText('Pine Tree + Flower Garden');
 await expect(page.locator('.odds li[data-selected=true]')).toContainText('Common 30%');
 await expect(page.getByTestId('wheel-face')).toHaveCSS('transform','matrix(-1, 0, 0, -1, 0, 0)');
 await expect(page.getByTestId('ep')).toHaveText('60');
 await page.screenshot({path:info.outputPath('wheel.png'),fullPage:true});
 const {state}=await page.request.get('/api/state').then(res=>res.json());
 expect(state.cards).toHaveLength(6);
 const earned=state.cards.at(-1);
 await page.getByTestId('nav-world').click();
 const pick=page.getByLabel('Select tile');
 await page.getByRole('button',{name:'Pine Tree Common'}).first().click();
 const canvas=page.locator('canvas[data-scene-ready]');
 const bounds=(await canvas.boundingBox())!;
 await canvas.click({position:{x:bounds.width/2,y:bounds.height/2-10}});
 await expect(page.getByTestId('restored')).toHaveText('1 / 7');
 await page.getByRole('button',{name:'Flower Garden Common'}).last().click();
 await pick.selectOption('1:0');
 await expect(page.getByTestId('restored')).toHaveText('2 / 7');
 await page.reload();
 await expect(page.getByTestId('ep')).toHaveText('60');
 await expect(page.getByTestId('restored')).toHaveText('2 / 7');
 await expect(page.locator('canvas[data-scene-ready]')).toBeVisible();
 const saved=await page.request.get('/api/state').then(res=>res.json());
 expect(saved.state.cards.find((card:{instanceId:string})=>card.instanceId===earned.instanceId)).toMatchObject({q:1,r:0});
 await page.screenshot({path:info.outputPath('restored.png'),fullPage:true});
 const image=page.waitForEvent('download',{timeout:7000});
 const downloadButton=page.getByRole('button',{name:'Download world screenshot'});
 if(info.project.name==='mobile-viewport')await downloadButton.tap();
 else await downloadButton.click();
 const worldImage=await image;
 expect(worldImage.suggestedFilename()).toBe('waste-to-world.png');
 const png=await readFile((await worldImage.path())!);
 expect(png.subarray(1,4).toString()).toBe('PNG');
 expect(png.length).toBeGreaterThan(5000);
 if(info.project.name==='desktop')await page.emulateMedia({reducedMotion:'no-preference'});
 await page.getByTestId('nav-spin').click();
 await page.getByRole('button',{name:'Spin for 30 EP'}).click();
 await expect(page.getByTestId('reward')).toContainText('Legendary card');
 await expect(page.getByTestId('reward')).toContainText('World Tree');
 if(info.project.name==='desktop'){
  await page.getByRole('button',{name:'Skip effect'}).click();
  await expect(page.getByTestId('reward')).toContainText('World Tree');
 }
 await expect(page.getByRole('button',{name:'Skip effect'})).toHaveCount(0);
 await page.getByRole('button',{name:'Spin for 30 EP'}).click();
 await expect(page.getByTestId('reward')).toContainText('Lucky Ticket');
 await expect(page.locator('.odds li[data-selected=true]')).toContainText('Special item 5%');
 await page.getByTestId('nav-cards').click();
 await expect(page.getByRole('listitem').filter({hasText:'Lucky Ticket'})).toContainText('×1');
 await page.getByTestId('nav-scan').click();
 await expect(page.getByRole('button',{name:'Start recording'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Run demo scan'})).toHaveCount(0);
 await expect(page.locator('input[type=file]')).toHaveCount(0);
 await expect(page.getByTestId('ep')).toHaveText('0');
 await page.getByRole('button',{name:'Settings'}).click();
 await page.getByRole('button',{name:'Environmental impact'}).click();
 await expect(page.getByRole('heading',{name:'Environmental impact'})).toBeVisible();
 await expect(page.getByText('Sign in to view your private sorting statistics and history.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Settings'}).click();
 await page.getByTestId('settings-screen').getByTestId('lang-btn-th').click();
 await expect(page.getByRole('heading',{name:'การตั้งค่า'})).toBeVisible();
 expect(await page.locator('html').getAttribute('lang')).toBe('th');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 expect(errors).toEqual([]);
});

test('Cloud startup explains disabled Guest and still offers existing-account sign-in',async({page,baseURL})=>{
 await page.route('**/api/runtime',route=>route.fulfill({json:{
  mode:'cloud-sandbox',url:baseURL,publishableKey:'fixture-publishable',usernameAuthEnabled:false
 }}));
 await page.route('**/auth/v1/signup',route=>route.fulfill({status:422,json:{
  msg:'Anonymous sign-ins are disabled',error_code:'anonymous_provider_disabled'
 }}));
 await page.goto('/');
 await page.getByRole('button',{name:'Play as Guest',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Guest sign-in is disabled');
 await expect(page.getByRole('heading',{name:'Welcome back!'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Sign in & Enter World'})).toBeDisabled();
});

async function useSyntheticCamera(page:Page){
 // Draw frames explicitly so simulated mobile Chrome always has video.
 await page.addInitScript(()=>{
  const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=async constraints=>{
   if(!constraints?.video||constraints.audio)return original(constraints);
   const canvas=document.createElement('canvas');
   canvas.width=320;
   canvas.height=240;
   const context=canvas.getContext('2d')!;
   let frame=0;
   const draw=()=>{
    context.fillStyle=frame++%2?'#38614d':'#7da46c';
    context.fillRect(0,0,320,240);
   };
   draw();
   const stream=canvas.captureStream(20);
   const track=stream.getVideoTracks()[0];
   const timer=window.setInterval(draw,50);
   const stop=track.stop.bind(track);
   track.stop=()=>{window.clearInterval(timer);stop()};
   return stream;
  };
 });
}

test('camera preview records locally, stops tracks and discards the clip without upload',async({page})=>{
 await useSyntheticCamera(page);
 await page.goto('/');
 await page.getByTestId('nav-scan').click();
 const uploads:string[]=[];
 page.on('request',req=>{if(req.method()==='POST')uploads.push(req.url())});
 const live=page.getByTestId('camera-live');
 await expect(live).toBeVisible();
 await expect.poll(()=>live.evaluate(video=>(video as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
 await expect.poll(()=>live.evaluate((video:HTMLVideoElement)=>(video.srcObject as MediaStream|null)?.getVideoTracks()[0]?.readyState)).toBe('live');
 const track=await live.evaluateHandle((video:HTMLVideoElement)=>(video.srcObject as MediaStream).getTracks()[0]);
 const stop=page.getByRole('button',{name:'Stop recording'});
 await expect(stop).toHaveCount(0);
 await page.getByRole('button',{name:'Start recording'}).click();
 expect(await live.evaluate((video,existing)=>(video as HTMLVideoElement).srcObject instanceof MediaStream&&
  ((video as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0]===existing,track)).toBe(true);
 await expect(stop).toBeEnabled({timeout:10000});
 await stop.click();
 await expect(page.getByTestId('camera-review')).toHaveAttribute('src',/^blob:/);
 await expect(page.getByTestId('camera-clip')).toContainText(/s · \d+ KB/);
 expect(await track.evaluate(track=>track.readyState)).toBe('ended');
 await page.getByRole('button',{name:'Delete clip'}).click();
 await expect(page.getByTestId('camera-review')).toHaveCount(0);
 await expect(live).toBeVisible();
 const reopened=await live.evaluateHandle((video:HTMLVideoElement)=>(video.srcObject as MediaStream).getVideoTracks()[0]);
 await page.getByTestId('nav-world').click();
 await expect.poll(()=>reopened.evaluate(track=>track.readyState)).toBe('ended');
 expect(uploads).toEqual([]);
});

test('Scan offers a retry if camera permission is denied',async({page})=>{
 await page.addInitScript(()=>{
  navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Test permission denied','NotAllowedError')};
 });
 await page.goto('/');
 await page.getByTestId('nav-scan').click();
 const retry=page.getByRole('button',{name:'Open camera again',exact:true});
 await expect(retry).toBeVisible();
 await expect(page.getByRole('alert')).toContainText('Check permissions');
 await retry.click();
 await expect(retry).toBeVisible();
 await expect(page.getByRole('button',{name:'Find a waste bin',exact:true})).toBeVisible();
});

test('Gemini scan submits a recording from the in-app camera and opens the result popup',async({page},info)=>{
 const incorrect=info.project.name==='mobile-viewport';
 const awardedEp=incorrect?0:15;
 const verdict=incorrect?'verified_incorrect':'verified_correct';
 const verdictLabel=incorrect?'Wrong bin':'Sorted correctly';
 await useSyntheticCamera(page);
 await page.route('**/api/runtime',route=>route.fulfill({json:{mode:'demo',geminiDemo:true}}));
 await page.goto('/');
 await expect(page.getByTestId('ep')).toHaveText('90');
 await page.getByTestId('nav-scan').click();
 const gate=page.getByRole('main').getByRole('button',{name:'Sign in or register',exact:true});
 await expect(gate).toBeVisible();
 await expect(page.getByRole('button',{name:'Start recording',exact:true})).toHaveCount(0);
 await gate.click();
 await page.getByTestId('guest-upgrade-register-btn').click();
 await page.getByTestId('register-username-input').fill(info.project.name==='desktop'?'desktop_ecotest':'mobile_ecotest');
 await page.getByTestId('register-password-input').fill('demo-test-passphrase');
 await page.getByTestId('register-country-th').click();
 await page.getByTestId('register-province-select').selectOption('chiang-mai');
 await page.screenshot({path:info.outputPath('account.png')});
 await page.getByTestId('register-submit-btn').click();
 await page.getByTestId('nav-scan').click();
 await expect(page.getByRole('button',{name:'Start recording',exact:true})).toBeVisible();
 await expect(page.getByTestId('camera-live')).toBeVisible();
 await expect.poll(()=>page.getByTestId('camera-live').evaluate(video=>(video as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
 await page.screenshot({path:info.outputPath('scan-ready.png')});
 const {state}=await page.request.get('/api/state').then(res=>res.json());
 await page.route('**/api/demo/gemini',async route=>{
  expect(route.request().headers()['content-type']).toMatch(/^video\/(webm|mp4)/);
  expect(route.request().postDataBuffer()?.length).toBeGreaterThan(0);
  await route.fulfill({json:{state:{...state,ep:90+awardedEp,dailyEp:awardedEp,
   demoImpact:{decided:1,verifiedActions:incorrect?0:1,byCategory:{recyclable:incorrect?0:1}},
   wasteHistory:[{id:'scan-fixture',at:'2026-12-03T04:00:00Z',verdict,category:'recyclable',
    binCategory:incorrect?'general':'recyclable',itemCode:'plastic_bottle',awardedEp}]},
   verification:{verdict,category:'recyclable',binCategory:incorrect?'general':'recyclable',awardedEp,elapsedMs:250}}});
 });
 await page.getByTestId('nav-scan').click();
 await expect(page.locator('input[type=file]')).toHaveCount(0);
 await page.getByRole('button',{name:'Start recording'}).click();
 const stop=page.getByRole('button',{name:'Stop recording'});
 await expect(stop).toBeEnabled({timeout:12000});
 await stop.click();
 await expect(page.getByTestId('camera-review')).toBeVisible();
 await page.getByRole('button',{name:'Submit clip for AI verification'}).click();
 const popup=page.getByRole('dialog',{name:verdictLabel});
 if(incorrect){
  await expect(popup.getByRole('heading')).toHaveCSS('color','rgb(201, 48, 44)');
  await expect(popup.getByText('AI detected recyclable waste in a bin for general waste.')).toBeVisible();
  await expect(popup.getByText('Correct bin',{exact:true})).toBeVisible();
  await expect(popup.getByText('Recycling bin',{exact:true})).toBeVisible();
  await expect(popup.getByText('Yellow',{exact:true})).toBeVisible();
  await expect(popup.locator('.scan-bin-icon')).toHaveCSS('color','rgb(161, 98, 7)');
  await expect(popup.locator('.scan-bin-icon svg')).toHaveCount(2);
 }else{
  await expect(popup.getByText('Recyclable waste')).toBeVisible();
  await expect(popup.locator('.scan-bin-icon')).toHaveCount(0);
 }
 await expect(popup.getByText('+'+awardedEp+' EP')).toBeVisible();
 await expect(page.getByTestId('ep')).toHaveText(String(90+awardedEp));
 await popup.getByRole('button',{name:'Close dialog'}).click();
 await expect(popup).toBeHidden();
 await expect(page.getByText(`${incorrect?'Wrong bin':'Sorted correctly!'} · +${awardedEp} EP`,{exact:true})).toBeVisible();
 if(incorrect){
  await page.getByRole('button',{name:'Find this type of bin',exact:true}).click();
  await expect(page.getByRole('button',{name:'Recycling',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Back to Scan',exact:true}).click();
 }
 await page.getByRole('button',{name:'My waste history',exact:true}).click();
 const history=page.getByRole('region',{name:'Waste disposal history'});
 await expect(history.getByText('Plastic bottle',{exact:true})).toBeVisible();
 await expect(history.getByText(verdictLabel,{exact:true})).toBeVisible();
 await expect(page.getByText(incorrect?'0%':'100%',{exact:true})).toBeVisible();
 await page.getByLabel('Filter by waste category').selectOption('food');
 await expect(history.getByText('No scans in this category.')).toBeVisible();
 await page.getByLabel('Filter by waste category').selectOption('recyclable');
 await expect(history.getByText('Plastic bottle',{exact:true})).toBeVisible();
});

test('placing a card unlocks a daily quest reward and adds a readable notification',async({page})=>{
 await page.goto('/');
 await expect(page.getByTestId('coins')).toHaveText('500');
 await page.getByRole('button',{name:'Daily quests',exact:true}).click();
 const claim=page.getByRole('button',{name:'Claim reward Place one card'});
 await expect(claim).toBeDisabled();
 await page.getByTestId('nav-world').click();
 await page.getByRole('button',{name:'Pine Tree Common'}).first().click();
 await page.getByLabel('Select tile').selectOption('0:0');
 await expect(page.getByTestId('restored')).toHaveText('1 / 7');
 await page.getByRole('button',{name:'Notifications, 1 unread'}).click();
 await expect(page.getByText('Quest reward ready')).toBeVisible();
 await page.getByRole('button',{name:'Mark all read'}).click();
 await expect(page.getByRole('button',{name:'Notifications',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'View quests'}).click();
 await claim.click();
 await expect(page.getByTestId('coins')).toHaveText('525');
 await page.reload();
 await page.getByRole('button',{name:'Daily quests',exact:true}).click();
 await expect(page.getByRole('button',{name:'Claimed Place one card'})).toBeDisabled();
 await expect(page.getByTestId('coins')).toHaveText('525');
});
