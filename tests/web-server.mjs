import { AsyncLocalStorage } from 'node:async_hooks';
import { createGameServer } from '../server/index.mjs';
const sequence=[35,80,0,1,93,0,95,0];
const currentGame=new AsyncLocalStorage();
const games=new Map();
let credentialTime=Date.now();
// Advance the limiter clock so independent browser scenarios do not share a wall-clock quota.
const server=createGameServer({staticDir:'dist',credentialClock:()=>credentialTime+=3000,randomInt:limit=>{
 const game=currentGame.getStore();
 return sequence[game.draw++%sequence.length]%limit;
}});
const [serve]=server.listeners('request');
server.removeListener('request',serve);
server.on('request',(req,res)=>{
 const cookie=req.headers.cookie??'';
 if(!games.has(cookie))games.set(cookie,{draw:0});
 currentGame.run(games.get(cookie),()=>serve(req,res));
});
server.listen(4176,'127.0.0.1');
