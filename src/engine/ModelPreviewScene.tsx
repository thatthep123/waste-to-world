import { useImperativeHandle, useRef, useState } from 'react';
import type { Ref } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitController } from 'three-stdlib';
import { Vector3 } from 'three';
import { Crosshair, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react';
import type { Card, Language } from '../catalog';
import CanvasBoundary from './CanvasBoundary';
import { CardModel } from './CardModel';

export type PreviewModel=Pick<Card,'cardId'|'level'|'paint'|'rotation'>;
type ViewActions={rotate:(angle:number)=>void;zoom:(factor:number)=>void;reset:()=>void};
const target:[number,number,number]=[0,.56,0];
const initialPosition:[number,number,number]=[2.45,1.92,2.95];
const vertical=new Vector3(0,1,0);
const nearest=2.25, farthest=7;

function PreviewControls({actions}:{actions:Ref<ViewActions>}){
 const orbit=useRef<OrbitController>(null);
 const {camera,invalidate}=useThree();
 useImperativeHandle(actions,()=>({
  rotate(angle){
   const controls=orbit.current;
   if(!controls)return;
   camera.position.sub(controls.target).applyAxisAngle(vertical,angle).add(controls.target);
   controls.update();
   invalidate();
  },
  zoom(factor){
   const controls=orbit.current;
   if(!controls)return;
   const distance=camera.position.distanceTo(controls.target)*factor;
   camera.position.sub(controls.target).setLength(Math.max(nearest,Math.min(farthest,distance))).add(controls.target);
   controls.update();
   invalidate();
  },
  reset(){
   camera.position.set(...initialPosition);
   orbit.current?.target.set(...target);
   orbit.current?.update();
   invalidate();
  }
 }),[camera,invalidate]);
 return <OrbitControls ref={orbit} target={target} enablePan={false} enableDamping={false}
  minDistance={nearest} maxDistance={farthest} minPolarAngle={.12} maxPolarAngle={Math.PI*.53}/>;
}

export default function ModelPreviewScene({model,language}:{model:PreviewModel;language:Language}){
 const actions=useRef<ViewActions>(null);
 const [ready,setReady]=useState(false);
 const th=language==='th';
 const fallback=th?'เบราว์เซอร์นี้เปิดตัวอย่าง 3D ไม่ได้':'3D preview is unavailable in this browser.';
 const controls=[
  {icon:RotateCcw,label:th?'หมุนมุมมองซ้าย':'Rotate view left',run:()=>actions.current?.rotate(-Math.PI/4)},
  {icon:RotateCw,label:th?'หมุนมุมมองขวา':'Rotate view right',run:()=>actions.current?.rotate(Math.PI/4)},
  {icon:Plus,label:th?'ซูมเข้า':'Zoom in',run:()=>actions.current?.zoom(.83)},
  {icon:Minus,label:th?'ซูมออก':'Zoom out',run:()=>actions.current?.zoom(1.2)},
  {icon:Crosshair,label:th?'คืนมุมมองเดิม':'Reset view',run:()=>actions.current?.reset()}
 ];
 return <>
  <div className="model-preview-stage" role="img" aria-label={th?'ตัวอย่างโมเดลการ์ดสามมิติ':'3D card model preview'}>
   <CanvasBoundary fallback={fallback}>
    <Canvas camera={{position:initialPosition,fov:35,near:.1,far:30}} dpr={[1,1.5]} frameloop="demand"
     fallback={<p className="canvas-fallback">{fallback}</p>}
     onCreated={()=>setReady(true)}>
     <color attach="background" args={['#294a40']}/>
     <hemisphereLight color="#fff2d7" groundColor="#66857b" intensity={1.65}/>
     <directionalLight position={[4,5,3]} color="#ffe8b8" intensity={2.3}/>
     <directionalLight position={[-4,3,-4]} color="#bfe5de" intensity={.72}/>
     <PreviewControls actions={actions}/>
     <mesh position={[0,-.137,0]}><cylinderGeometry args={[.995,.92,.19,6]}/><meshStandardMaterial color="#715844" flatShading/></mesh>
     <mesh position={[0,-.04,0]}><cylinderGeometry args={[.995,.995,.09,6]}/><meshStandardMaterial color="#759451" flatShading/></mesh>
     <group rotation={[0,model.rotation*Math.PI/3,0]}><CardModel cardId={model.cardId} level={model.level} paint={model.paint}/></group>
    </Canvas>
   </CanvasBoundary>
  </div>
  <div className="model-view-actions" role="group" aria-label={th?'ควบคุมมุมมอง':'View controls'}>
   {controls.map(({icon:Icon,label,run})=><button type="button" className="outline" key={label} aria-label={label} title={label}
    disabled={!ready} onClick={run}><Icon size={19}/></button>)}
  </div>
 </>;
}
