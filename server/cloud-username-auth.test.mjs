import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudUsernameAuth, usernameAuthAlias } from './cloud-username-auth.mjs';
import { createGameServer } from './index.mjs';

function mockClients({ signupError, signInError } = {}) {
  const calls=[];
  const createClient=(_url,key)=>{
    const admin=key==='service';
    return {auth:{
  getUser:async token=>({data:{user:{id:'guest-id',is_anonymous:true,app_metadata:{}}},error:null,token}),
      admin:{
        createUser:async input=>{calls.push(['createUser',input]);return {data:{user:{id:'member-id'}},error:signupError??null}},
        updateUserById:async (id,input)=>{calls.push(['updateUserById',id,input]);return {data:{user:{id}},error:signupError??null}},
      },
      signInWithPassword:async input=>{calls.push(['signInWithPassword',input]);return signInError
        ?{data:{session:null},error:signInError}
        :{data:{session:{access_token:'access-secret',refresh_token:'refresh-secret'}},error:null}},
    }};
  };
  return {createClient,calls};
}

test('username registration creates a private non-deliverable alias and returns only session tokens',async()=>{
  const {createClient,calls}=mockClients();
  const auth=createCloudUsernameAuth({createClient,url:'https://example.supabase.co',publishableKey:'publishable',serverKey:'service'});
  const result=await auth.authenticate({action:'register',username:'Eco_Player',password:'a-secure-test-password',rateLimitKey:'test'});
  assert.equal(result.username,'eco_player');
  assert.deepEqual(result.session,{access_token:'access-secret',refresh_token:'refresh-secret'});
  assert.equal(calls[0][0],'createUser');
  assert.equal(calls[0][1].email,usernameAuthAlias('eco_player'));
  assert.match(calls[0][1].email,/\.invalid$/);
  assert.equal(calls[0][1].email_confirm,true);
  assert.deepEqual(calls[0][1].app_metadata,{username:'eco_player'});
  assert.equal(calls[1][1].email,calls[0][1].email);
  assert.equal(JSON.stringify(result).includes('@'),false);
});

test('username registration upgrades an authenticated guest without changing its auth identity',async()=>{
  const {createClient,calls}=mockClients();
  const auth=createCloudUsernameAuth({createClient,url:'https://example.supabase.co',publishableKey:'publishable',serverKey:'service'});
  await auth.authenticate({action:'register',username:'green_user',password:'a-secure-test-password',accessToken:'guest-access',rateLimitKey:'test'});
  assert.equal(calls[0][0],'updateUserById');
  assert.equal(calls[0][1],'guest-id');
  assert.equal(calls[0][2].email,usernameAuthAlias('green_user'));
  assert.equal(calls[0][2].email_confirm,true);
  assert.deepEqual(calls[0][2].app_metadata,{username:'green_user'});
});

test('invalid usernames and short passwords never call Supabase',async()=>{
  const {createClient,calls}=mockClients();
  const auth=createCloudUsernameAuth({createClient,url:'https://example.supabase.co',publishableKey:'publishable',serverKey:'service'});
  await assert.rejects(auth.authenticate({action:'register',username:'bad name',password:'a-secure-test-password',rateLimitKey:'test'}),{message:'INVALID_CREDENTIAL_FIELDS'});
  await assert.rejects(auth.authenticate({action:'register',username:'good_name',password:'short',rateLimitKey:'test'}),{message:'INVALID_CREDENTIAL_FIELDS'});
  assert.equal(calls.length,0);
});

test('cloud username auth endpoint accepts JSON and returns a no-store response',async t=>{
  let received;
  const server=createGameServer({cloudConfig:{mode:'cloud-sandbox'},usernameAuth:{
    authenticate:async input=>{received=input;return {username:'eco_player',session:{access_token:'access',refresh_token:'refresh'}};},
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const address=server.address();
  const response=await fetch(`http://127.0.0.1:${address.port}/api/auth/username`,{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer guest-token'},
    body:JSON.stringify({action:'register',username:'Eco_Player',password:'test-password-only'}),
  });
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(received.accessToken,'guest-token');
  assert.equal((await response.json()).username,'eco_player');
});
