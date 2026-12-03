import { readFile,stat } from 'node:fs/promises';
import { inspectClip } from './openrouter.mjs';
import { inspectGeminiClip } from './gemini.mjs';
import { maxVideoBytes, normalizeVideo } from './verification-media.mjs';

const [, ,flag,path]=process.argv;
const directGemini=flag==='--synthetic-gemini';
const approved=directGemini
 ?process.env.W2W_ALLOW_SYNTHETIC_GEMINI==='1'
 :flag==='--synthetic'&&process.env.W2W_ALLOW_SYNTHETIC_OPENROUTER==='1';
if(!approved||!path){
 console.error('Sandbox only: explicitly enable your approved provider and pass --synthetic or --synthetic-gemini with a staged non-identifying clip.');
 process.exitCode=2;
} else {
 try{
  if(directGemini&&!process.env.GEMINI_API_KEY?.trim())throw new Error('GEMINI_KEY_MISSING');
  const file=await stat(path);
  if(!file.isFile()||file.size>maxVideoBytes)throw new Error('TEST_VIDEO_SIZE');
  const started=performance.now();
  const clip=await normalizeVideo(await readFile(path),{binary:process.env.W2W_FFMPEG_PATH});
  const result=directGemini?await inspectGeminiClip(clip,{key:process.env.GEMINI_API_KEY}):await inspectClip(clip,{
   key:process.env.OPENROUTER_API_KEY,provider:process.env.W2W_OPENROUTER_PROVIDER,model:process.env.W2W_OPENROUTER_MODEL
  });
  console.log(JSON.stringify({...result,totalElapsedMs:Math.round(performance.now()-started)},null,2));
 }catch(error){
  const safe=error instanceof Error && /^[A-Z0-9_]+$/.test(error.message)?error.message:'SYNTHETIC_PROBE_FAILED';
  console.error(safe);
  process.exitCode=1;
 }
}
