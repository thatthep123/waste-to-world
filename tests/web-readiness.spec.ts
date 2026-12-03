import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('w2w_lang_v1','en'));
});

test('Demo register and sign-in share the server identity used by Scan',async({page},info)=>{
 const username=info.project.name==='desktop'?'release_desktop':'release_mobile';
 await page.route('**/api/runtime',route=>route.fulfill({json:{mode:'demo',geminiDemo:true}}));
 await page.goto('/');
 await page.getByTestId('consent-accept-btn').click();
 await page.getByTestId('camera-continue-nocam-btn').click();
 await page.getByTestId('auth-tab-register').click();
 await page.getByTestId('register-username-input').fill(username);
 await page.getByTestId('register-password-input').fill('release-test-passphrase');
 await page.getByTestId('register-country-th').click();
 await page.getByTestId('register-province-select').selectOption('chiang-mai');
 await page.getByTestId('register-submit-btn').click();
 await expect(page.getByTestId('world-screen')).toBeVisible();
 expect((await (await page.request.get('/api/state')).json()).state.account.username).toBe(username);
 expect(await page.evaluate(()=>localStorage.getItem('w2w_accounts_v1'))).not.toContain('release-test-passphrase');
 await page.getByTestId('nav-scan').click();
 await expect(page.getByRole('button',{name:'My waste history',exact:true})).toBeVisible();
 await page.getByTestId('nav-settings').click();
 await page.getByTestId('settings-logout-btn').click();
 await expect(page.getByTestId('login-form')).toBeVisible();
 expect((await (await page.request.get('/api/state')).json()).state.account).toBeUndefined();
 await page.getByTestId('login-username-input').fill(username);
 await page.getByTestId('login-password-input').fill('not-the-right-passphrase');
 await page.getByTestId('login-submit-btn').click();
 await expect(page.getByTestId('login-error')).toBeVisible();
 await expect(page.getByTestId('register-form')).toHaveCount(0);
 await page.getByTestId('login-password-input').fill('release-test-passphrase');
 await page.getByTestId('login-submit-btn').click();
 await expect(page.getByTestId('world-screen')).toBeVisible();
 expect((await (await page.request.get('/api/state')).json()).state.account.username).toBe(username);
});

test('Online entry uses username and password without collecting email',async({page,baseURL})=>{
 await page.addInitScript(()=>localStorage.setItem('w2w_accounts_v1',JSON.stringify([
  {username:'old-demo-account',password:'fixture-plaintext'}
 ])));
 const local=await page.request.post('/api/bootstrap',{data:{}});
 const {state}=await local.json();
 const id='00000000-0000-0000-0000-000000000131';
 const user={id,email:'private-alias@accounts.waste-to-world.invalid',is_anonymous:false,email_confirmed_at:'2026-12-03T00:00:00Z',app_metadata:{username:'web_test_user'}};
 const future=Math.floor(Date.now()/1000)+3600;
 const token='eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({sub:id,exp:future})).toString('base64url')+'.fixture';
 await page.route('**/api/runtime',route=>route.fulfill({json:{mode:'cloud-sandbox',url:baseURL,publishableKey:'fixture',usernameAuthEnabled:true,verificationEnabled:true,verificationProvider:'gemini'}}));
 let submitted:Record<string,unknown>|undefined;
 await page.route('**/api/auth/username',route=>{
  submitted=route.request().postDataJSON();
  return route.fulfill({json:{username:'web_test_user',session:{access_token:token,refresh_token:'fixture-refresh'}}});
 });
 await page.route('**/auth/v1/signup',route=>route.fulfill({status:422,json:{
  msg:'Anonymous sign-ins are disabled',error_code:'anonymous_provider_disabled'
 }}));
 await page.route('**/auth/v1/verify',route=>route.fulfill({json:{access_token:token,token_type:'bearer',
  refresh_token:'fixture-refresh',expires_in:3600,user}}));
 await page.route('**/auth/v1/user',route=>{
  expect(route.request().headers().authorization).toBe('Bearer '+token);
  return route.fulfill({json:user});
 });
 await page.route('**/rest/v1/rpc/*',route=>{
  expect(route.request().headers().authorization).toBe('Bearer '+token);
  const name=new URL(route.request().url()).pathname.split('/').at(-1);
  const value=name==='w2w_impact'?{verifiedActions:1,decided:1,byCategory:{recyclable:1}}:name==='w2w_waste_history'?
   [{id:'private-entry',at:'2026-12-03T02:00:00Z',verdict:'verified_correct',category:'recyclable',itemCode:'plastic_bottle',awardedEp:15}]:state;
  return route.fulfill({json:value});
 });
 await page.goto('/');
 await page.getByTestId('consent-accept-btn').click();
 await page.getByTestId('camera-continue-nocam-btn').click();
 await expect(page.getByRole('heading',{name:'Welcome back!'})).toBeVisible();
 await expect(page.getByLabel('Username',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Password (at least 8 characters)',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Email',{exact:true})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>localStorage.getItem('w2w_accounts_v1'))).not.toContain('fixture-plaintext');
 await page.getByRole('tab',{name:'Register',exact:true}).click();
 await page.getByLabel('Username',{exact:true}).fill('web_test_user');
 await page.getByLabel('Password (at least 8 characters)',{exact:true}).fill('test-password-only');
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByTestId('world-screen')).toBeVisible();
 expect(submitted).toEqual({action:'register',username:'web_test_user',password:'test-password-only'});
 await page.getByTestId('nav-scan').click();
 await page.getByRole('button',{name:'My waste history',exact:true}).click();
 await expect(page.getByText('Plastic bottle',{exact:true})).toBeVisible();
});
