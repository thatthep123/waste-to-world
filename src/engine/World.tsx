import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitController } from 'three-stdlib';
import type { Group, OrthographicCamera } from 'three';
import { CardModel, Pine } from './CardModel';
import CanvasBoundary from './CanvasBoundary';
import { matching, tileKey } from '../catalog';
import type { Card, GameState, Point } from '../catalog';

const position=(q:number,r:number):[number,number,number]=>[1.78*(q+r/2),0,1.54*r];
const bank:[number,number,number,number][]=[[-5.6,-.85,-3.1,1.1],[-6.6,-1.15,-1.8,.75],[-3.5,-.95,-5.4,1.4],[-1.7,-1.15,-6,.86],[.3,-1.05,-6.8,1.2],[3.6,-1.05,-5.5,.85],[5.7,-1.07,-4.8,1.15],[6.3,-.92,-2.6,1.0],[6.9,-1.1,-1.6,.87],[-6.6,-1.16,3.4,.83],[6.3,-1.14,4.7,.75]];
const water:[number,number,number,number][]=[[-3,0,4,1.3],[1.2,0,4.4,1.5],[4.4,0,2.2,.75],[-4.1,0,-1,.63],[4.6,0,-2,.93],[-.9,0,-4.2,.7],[-5,0,2.1,.67],[1,0,6,1.9]];
function Scenery(){
 return <>
  <mesh position={[0,-1.37,0]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[100,100]}/><meshStandardMaterial color="#598e84" roughness={.98}/></mesh>
  {water.map(([x,_,z,s],i)=><mesh key={i} position={[x,-1.363,z]} scale={[s,1,.1]} rotation={[-Math.PI/2,0,i*.51]}><circleGeometry args={[.44,9]}/><meshBasicMaterial color={i%2?'#7dab9b':'#6c9d8f'}/></mesh>)}
  {bank.map(([x,y,z,s],i)=><group key={i} position={[x,y,z]} scale={s}>
    <mesh scale={[1.05,.55,.8]}><dodecahedronGeometry args={[1,0]}/><meshStandardMaterial color={i%2?'#546b5f':'#657d63'} flatShading/></mesh>
    <Pine at={[.16,.48,-.14]} scale={.62+(i%3)*.15}/>
    <Pine at={[-.38,.33,.15]} scale={.51+(i%2)*.2}/>
  </group>)}
 </>;
}
function Camera({radius,zoom,reset}:{radius:number;zoom:number;reset:number}){
 const {camera,size}=useThree();
 const controls=useRef<OrbitController>(null);
 useEffect(()=>{
   const ortho=camera as OrthographicCamera;
   ortho.zoom=Math.min(size.width/9,size.height/7.25)*zoom/Math.max(1,radius*.46+.54);
   ortho.updateProjectionMatrix();
 },[camera,size.width,size.height,zoom,radius]);
 useEffect(()=>{camera.position.set(7,7.9,10);controls.current?.target.set(0,-.12,0);controls.current?.update();},[camera,reset]);
 return <OrbitControls ref={controls} makeDefault enableDamping enablePan enableZoom minZoom={18} maxZoom={180}
  minPolarAngle={Math.PI/5.5} maxPolarAngle={Math.PI/2.75} maxDistance={25} />;
}
type SetCapture=Dispatch<SetStateAction<(()=>Promise<Blob>)|null>>;
function WorldCapture({setCapture}:{setCapture:SetCapture}){
 const {get}=useThree();
 useEffect(()=>{
  const capture=()=>new Promise<Blob>((resolve,reject)=>{
   const {gl,camera,scene}=get();
   gl.render(scene,camera);
   gl.domElement.toBlob(blob=>blob?resolve(blob):reject(new Error('Image is unavailable')),'image/png');
  });
  setCapture(()=>capture);
  return ()=>setCapture(null);
 },[get,setCapture]);
 return null;
}
function PlacedCard({card,motion}:{card:Pick<Card,'cardId'|'rotation'|'level'|'paint'>;motion:boolean}) {
 const group=useRef<Group>(null);
 const elapsed=useRef(.34);
 const heading=card.rotation*Math.PI/3;
 const invalidate=useThree(state=>state.invalidate);
 useLayoutEffect(()=>{
  if(!motion||window.matchMedia('(prefers-reduced-motion: reduce)').matches||!group.current)return;
  elapsed.current=0;
  group.current.scale.setScalar(.72);
  group.current.position.y=.22;
  invalidate();
 },[card.level,motion,invalidate]);
 useLayoutEffect(()=>{invalidate()},[heading,card.paint,invalidate]);
 useFrame((_,delta)=>{
  const mesh=group.current;
  if(!mesh)return;
  if(elapsed.current<.34){
   elapsed.current+=Math.min(delta,.035);
   const t=Math.min(1,elapsed.current/.34);
   mesh.scale.setScalar(1-.28*(1-t)**3+.08*Math.sin(Math.PI*t)*(1-t));
   mesh.position.y=.035+.185*(1-t)**3;
   if(t<1)invalidate();
  }
  const difference=Math.atan2(Math.sin(heading-mesh.rotation.y),Math.cos(heading-mesh.rotation.y));
  if(!motion||Math.abs(difference)<.006||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   mesh.rotation.y=heading;
  }else{
   mesh.rotation.y+=difference*Math.min(1,delta*17);
   invalidate();
  }
 });
 const initialHeading=useRef<[number,number,number]>([0,heading,0]);
 return <group ref={group} position={[0,.035,0]} rotation={initialHeading.current}><CardModel cardId={card.cardId} level={card.level} paint={card.paint}/></group>;
}

type WorldScene=Pick<GameState,'tiles'|'radius'>&{cards:Pick<Card,'q'|'r'|'rotation'|'level'|'cardId'|'paint'>[]};
export default function World({state,selection,onSelect,zoom,reset,fallback,setCapture}:{state:WorldScene;selection:Point|null;onSelect?:(p:Point)=>void;zoom:number;reset:number;fallback:string;setCapture?:SetCapture}){
 const placed=new Map(state.cards.filter(c=>c.q!==null).map(c=>[tileKey(c.q!,c.r!),c]));
 return <CanvasBoundary fallback={fallback}><Canvas orthographic camera={{position:[7,7.9,10],near:.1,far:130}}
  onCreated={({gl})=>{gl.domElement.dataset.sceneReady = "true"}} dpr={[1,1.5]} shadows frameloop="demand" gl={{antialias:true,alpha:false,powerPreference:'high-performance'}}
  fallback={<p className="canvas-fallback">{fallback}</p>}>
  <color attach="background" args={['#79a39a']}/>
  <fog attach="fog" args={['#79a39a',16,31]}/>
  <hemisphereLight color="#fff1ce" groundColor="#557b72" intensity={1.7}/>
  <directionalLight position={[-4,8,6]} color="#ffe5b2" intensity={2.35} castShadow shadow-mapSize={[1024,1024]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-bias={-.0004} shadow-normalBias={.018}/>
  <directionalLight position={[7,3,-5]} color="#bfe2da" intensity={.43}/>
  <Camera radius={state.radius} zoom={zoom} reset={reset}/>
  {setCapture&&<WorldCapture setCapture={setCapture}/>}
  <Scenery/>
  {state.tiles.map(tile=>{
    const key=tileKey(tile.q,tile.r), current=placed.get(key), active=matching(selection,tile);
    const click=onSelect?(e:ThreeEvent<MouseEvent>)=>{e.stopPropagation(); if(e.delta<6)onSelect({q:tile.q,r:tile.r});}:undefined;
    const tone=tile.restored?['#72964e','#81a050','#82974b']:['#a08963','#ad966d','#b29e75'];
    return <group key={key} position={position(tile.q,tile.r)} onClick={click}>
      <mesh position={[0,-.37,0]} castShadow receiveShadow><cylinderGeometry args={[.99,.84,.65,6]}/><meshStandardMaterial color={tile.restored?'#6d513b':'#71614e'} flatShading/></mesh>
      <mesh position={[0,-.065,0]} castShadow receiveShadow><cylinderGeometry args={[.99,.975,.19,6]}/><meshStandardMaterial color={tone[(tile.q*tile.q+tile.r*tile.r)%3]} roughness={.93} flatShading/></mesh>
      {active && <mesh position={[0,.043,0]} rotation={[-Math.PI/2,0,Math.PI/6]}><ringGeometry args={[.9,.98,6]}/><meshBasicMaterial color="#ffe8a7" side={2}/></mesh>}
      {current?<PlacedCard key={current.cardId} card={current} motion={!!onSelect}/>:
      <group position={[-.46,.051,-.29]}><mesh scale={[.17,.09,.12]}><dodecahedronGeometry args={[1,0]}/><meshStandardMaterial color={tile.restored?'#82a674':'#b1a08a'} flatShading/></mesh><mesh position={[.17,-.02,.11]} scale={[.09,.048,.07]}><dodecahedronGeometry args={[1,0]}/><meshStandardMaterial color="#9c967f" flatShading/></mesh></group>}
    </group>;
  })}
 </Canvas></CanvasBoundary>;
}
