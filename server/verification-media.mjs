import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { videoType } from './openrouter.mjs';

const run=promisify(execFile);
const prefix='w2w-verification-';
export const maxVideoBytes=20_000_000;

export async function cleanExpiredVideos(root=tmpdir(),now=Date.now()){
 const entries=await readdir(root,{withFileTypes:true});
 for(const entry of entries){
  if(!entry.isDirectory()||!entry.name.startsWith(prefix))continue;
  const path=join(root,entry.name);
  const metadata=await stat(path).catch(()=>null);
  if(metadata&&now-metadata.mtimeMs>3_600_000)await rm(path,{recursive:true,force:true});
 }
}

export async function normalizeVideo(bytes,{binary='ffmpeg',root=tmpdir()}={}){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>maxVideoBytes)throw new Error('INVALID_VIDEO_SIZE');
 let type;
 try{type=videoType(bytes)}catch{throw new Error('UNSUPPORTED_VIDEO')}
 const dir=await mkdtemp(join(root,prefix));
 try{
  const path=join(dir,'input'+(type==='video/mp4'?'.mp4':'.webm'));
  await writeFile(path,bytes,{flag:'wx',mode:0o600});
  // Force a local demuxer, bound output to detect overlong clips, and strip audio
  // tracks, input metadata, and chapters before the file leaves the worker.
  const {stdout,stderr}=await run(binary,[
   '-hide_banner','-loglevel','error','-nostdin','-xerror','-max_alloc','67108864','-progress','pipe:2',
   '-protocol_whitelist','file,pipe','-f',type==='video/mp4'?'mov':'matroska',
   ...(type==='video/mp4'?['-enable_drefs','0']:[]),
   '-threads','1','-i',path,'-map','0:v:0','-an','-sn','-dn','-map_metadata','-1','-map_chapters','-1',
   '-t','16','-vf','scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=15',
   '-c:v','libx264','-pix_fmt','yuv420p','-threads','1','-preset','veryfast',
   '-movflags','+frag_keyframe+empty_moov','-f','mp4','pipe:1'
  ],{encoding:'buffer',timeout:12000,maxBuffer:maxVideoBytes,windowsHide:true});
  const times=[...stderr.toString().matchAll(/^out_time_us=(\d+)/gm)];
  const duration=Number(times.at(-1)?.[1])/1e6;
  if(!Number.isFinite(duration)||duration<5||duration>15.4||!stdout.length)throw new Error('VIDEO_DURATION');
  return stdout;
 }catch(error){
  if(error.code==='ENOENT')throw new Error('VIDEO_TOOL_UNAVAILABLE');
  if(error.message==='VIDEO_DURATION')throw error;
  throw new Error('INVALID_VIDEO');
 }finally{
  await rm(dir,{recursive:true,force:true,maxRetries:2,retryDelay:100});
 }
}
