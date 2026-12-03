import { MeshStandardMaterial } from 'three';
import type { CardId } from '../catalog';
import { cardGeometry } from './cardGeometry';

const material=new MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.86});

export function Pine({at=[0,0,0],scale=1}:{at?:[number,number,number];scale?:number}){
 return <mesh position={at} scale={scale} geometry={cardGeometry('C001')} material={material} dispose={null} castShadow/>;
}

export function CardModel({cardId,level=1,paint}:{cardId:CardId;level?:number;paint?:string|null}){
 return <group>
  <mesh geometry={cardGeometry(cardId,paint)} material={material} dispose={null} castShadow receiveShadow/>
  {level>1&&<mesh position={[.6,.087,.18]} castShadow>
   <dodecahedronGeometry args={[.099,0]}/>
   <meshStandardMaterial color={level===3?'#edc667':'#9acc92'} flatShading/>
  </mesh>}
 </group>;
}
