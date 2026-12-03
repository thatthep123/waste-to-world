import {
 BoxGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute,
 IcosahedronGeometry, Matrix4, Quaternion, Shape, Vector3
} from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintOptions } from '../../shared/appearance.mjs';
import type { CardId } from '../catalog';

type Vec=[number,number,number];
type ShapeName='box'|'stone'|'disk'|'taper'|'needle';
const up=new Vector3(0,1,0);
const wood='#ad7441', darkWood='#67432d', trim='#d9954f';
const green='#587d40', leaf='#78974d', straw='#a0af61';
const stone='#899183', darkStone='#61726b', water='#4d9da9';
const light='#f9d17d', flower='#e9ad6d';
const geometryCache=new Map<string,BufferGeometry>();
const shapes:Record<ShapeName,BufferGeometry>={
 box:new BoxGeometry(1,1,1),
 stone:new IcosahedronGeometry(.5,0),
 disk:new CylinderGeometry(.5,.5,1,9),
 taper:new CylinderGeometry(.31,.5,1,7),
 needle:new ConeGeometry(.5,1,7)
};

class Model {
 parts:BufferGeometry[]=[];
 constructor(private paint:Color|null){}
 private add(source:BufferGeometry,at:Vec,size:Vec,color:string,tint:boolean,rotation:Quaternion){
  const part=source.index?source.toNonIndexed():source.clone();
  part.deleteAttribute('uv');
  part.clearGroups();
  part.applyMatrix4(new Matrix4().compose(new Vector3(...at),rotation,new Vector3(...size)));
  const shade=new Color(color);
  if(tint&&this.paint)shade.lerp(this.paint,.72);
  const colors=new Float32Array(part.attributes.position.count*3);
  for(let i=0;i<colors.length;i+=3)shade.toArray(colors,i);
  part.setAttribute('color',new Float32BufferAttribute(colors,3));
  this.parts.push(part);
 }
 shape(name:ShapeName,at:Vec,size:Vec,color:string,tint=false,yaw=0,tilt=0){
  const rotation=new Quaternion().setFromAxisAngle(up,yaw)
   .multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),tilt));
  this.add(shapes[name],at,size,color,tint,rotation);
 }
 beam(from:Vec,to:Vec,width:number,color:string,tint=false){
  const end=new Vector3(...to),start=new Vector3(...from),direction=end.clone().sub(start);
  this.add(shapes.taper,start.add(end).multiplyScalar(.5).toArray(),[width,direction.length(),width],
   color,tint,new Quaternion().setFromUnitVectors(up,direction.normalize()));
 }
 gable(at:Vec,width:number,height:number,depth:number,color:string,tint=false){
  const triangle=new Shape();
  triangle.moveTo(-width/2,0);triangle.lineTo(width/2,0);triangle.lineTo(0,height);triangle.closePath();
  const geometry=new ExtrudeGeometry(triangle,{depth,bevelEnabled:false});
  geometry.translate(0,0,-depth/2);
  this.add(geometry,at,[1,1,1],color,tint,new Quaternion());
  geometry.dispose();
 }
 nest(at:Vec,scale:number,design:(model:Model)=>void){
  const nested=new Model(this.paint);
  design(nested);
  for(const part of nested.parts){
   part.scale(scale,scale,scale);
   part.translate(...at);
   this.parts.push(part);
  }
 }
 finish(){
  const result=mergeGeometries(this.parts)!;
  for(const part of this.parts)part.dispose();
  result.computeBoundingSphere();
  return result;
 }
}

function grass(m:Model,x:number,z:number){
 for(let i=0;i<3;i++)m.shape('needle',[x+(i-1)*.047,.075,z],[.08,.16,.075],i===1?straw:leaf,false,0,(i-1)*.28);
}
function blossom(m:Model,x:number,z:number,height:number,color:string,tint=true){
 m.beam([x,0,z],[x,height,z],.034,green);
 for(let i=0;i<4;i++){
  const angle=i*Math.PI/2;
  m.shape('stone',[x+Math.cos(angle)*.05,height,z+Math.sin(angle)*.05],[.111,.083,.11],color,tint);
 }
 m.shape('stone',[x,height+.032,z],[.105,.075,.105],light);
}
function pine(m:Model){
 m.shape('taper',[0,.34,0],[.31,.68,.31],darkWood);
 for(let i=0;i<5;i++){
  const a=i*Math.PI*2/5;
  m.beam([0,.25,0],[.32*Math.cos(a),.04,.32*Math.sin(a)],.13,wood);
 }
 for(const [y,width,height,yaw,color] of [[.62,1.15,.64,.03,'#416e40'],[.88,.95,.58,.32,'#547e42'],[1.11,.74,.57,.05,'#6c914d'],[1.33,.51,.56,.35,'#86a654']] as const)
  m.shape('needle',[0,y,0],[width,height,width],color,true,yaw);
}
function roof(m:Model,y:number,width:number,rise:number,depth:number,color:string){
 const half=width/2, angle=Math.atan2(rise,half);
 for(const sign of [-1,1]){
  m.shape('box',[sign*half/2,y+rise/2,0],[Math.hypot(half,rise)+.11,.068,depth],color,true,0,-sign*angle);
  m.shape('box',[sign*half/2,y+rise/2,depth/2+.013],[Math.hypot(half,rise)+.11,.077,.037],trim,false,0,-sign*angle);
 }
 m.shape('box',[0,y+rise+.028,0],[.083,.059,depth],color,true);
}
function windowPane(m:Model,x:number,y:number,z:number,width=.17){
 m.shape('box',[x,y,z],[width+.055,.228,.04],darkWood);
 m.shape('box',[x,y,z+.023],[width,.172,.021],light);
 m.shape('box',[x,y,z+.037],[.022,.19,.024],trim);
 m.shape('box',[x,y,z+.038],[width,.022,.024],trim);
}
function cabin(m:Model,cottage=false){
 const walls=cottage?'#cfb682':wood;
 m.shape('box',[0,.065,0],[.97,.13,.68],darkStone);
 m.shape('box',[0,.32,0],[.89,.49,.61],walls);
 m.gable([0,.55,0],.89,.39,.59,walls);
 for(const y of [.19,.29,.39,.49])
  m.shape('box',[0,y,.309],[.88,.014,.02],trim);
 for(const x of [-.417,.417])m.shape('box',[x,.33,.32],[.061,.5,.069],darkWood);
 roof(m,.55,1.1,.48,.84,cottage?'#bb6c49':'#4c7547');
 m.shape('box',[.12,.256,.329],[.205,.35,.045],darkWood);
 m.shape('box',[.124,.25,.355],[.157,.303,.02],wood);
 m.shape('stone',[.17,.24,.374],[.047,.047,.047],light);
 windowPane(m,-.228,.341,.326);
 m.shape('box',[.11,.071,.411],[.34,.142,.22],wood);
 m.shape('box',[.11,.035,.551],[.37,.07,.12],trim);
 if(cottage)m.shape('box',[-.24,.86,-.22],[.15,.39,.15],'#a16855');
}
function pond(m:Model){
 m.shape('disk',[0,.036,0],[1.35,.071,1.1],darkStone,false,.21);
 m.shape('disk',[0,.083,0],[1.18,.046,.93],water,true,.21);
 m.shape('box',[-.15,.108,.09],[.43,.008,.021],'#a2d7d6',false,.12);
 m.shape('box',[.23,.109,-.17],[.24,.008,.017],'#93cbd2',false,-.21);
 m.shape('disk',[.31,.117,.28],[.19,.019,.15],leaf);
 m.shape('stone',[.31,.156,.28],[.105,.087,.105],'#efc5d2');
 for(const [x,z] of [[-.49,.19],[.49,-.21],[-.29,-.36]])m.shape('stone',[x,.08,z],[.25,.19,.22],stone);
}
function gate(m:Model){
 const brick=['#ba603f','#c4704b','#a95337','#c77a56'];
 for(const side of [-1,1]){
  m.shape('box',[side*.50,.342,0],[.31,.683,.35],brick[0],true);
  m.shape('box',[side*.703,.22,0],[.14,.44,.30],brick[2],true);
  m.shape('box',[side*.50,.68,0],[.35,.065,.405],brick[1],true);
  for(let i=0;i<6;i++)
   m.shape('box',[side*(.50+(i%2?.064:-.065)),.088+i*.094,.18],[.15,.085,.028],brick[(i+1)%4],true);
 }
 m.shape('box',[0,.66,0],[.85,.16,.32],brick[2],true);
 m.shape('box',[0,.752,.015],[1.34,.062,.365],brick[1],true);
 for(let i=0;i<7;i++)m.shape('box',[(i-3)*.18,.834,0],[.119,.135,.27],brick[i%4],true);
 for(let i=0;i<4;i++)m.shape('stone',[(i%2-.5)*.18,.025,.15+i*.12],[.25,.048,.25],i%2?stone:darkStone);
}

const models:Record<CardId,(m:Model)=>void>={
 C001:m=>{pine(m);grass(m,-.45,.3);grass(m,.43,-.27);m.shape('stone',[.42,.085,.26],[.29,.23,.24],stone);},
 C003:m=>{
  m.shape('disk',[0,.047,0],[1.3,.093,1.1],'#8e6743');
  for(let i=0;i<8;i++){
   const angle=i*2.4,radius=.12+.056*i;
   blossom(m,Math.cos(angle)*radius,Math.sin(angle)*radius,.21+(i%3)*.085,['#e7bd67','#d9897a','#e5c9c9'][i%3]);
  }
  for(let i=0;i<8;i++){
   const a=i*Math.PI/4;
   m.shape('stone',[Math.cos(a)*.61,.055,Math.sin(a)*.50],[.24,.11,.18],stone);
  }
 },
 C005:m=>{
  m.shape('stone',[-.13,.32,-.13],[1.09,.87,.82],darkStone,true,.2,.17);
  m.shape('stone',[.29,.175,.18],[.80,.52,.64],stone,true,-.3,-.13);
  m.shape('stone',[-.39,.09,.23],[.41,.26,.30],'#b6aa88',true);
  m.shape('stone',[-.17,.61,-.12],[.53,.12,.46],leaf);
  grass(m,.49,-.21);grass(m,-.51,.09);
 },
 C007:m=>{
  for(const x of [-.43,.43]){
   m.shape('box',[x,.14,0],[.075,.28,.39],darkStone);
   m.beam([x,.16,-.13],[x,.49,-.20],.07,darkStone);
   m.shape('box',[x,.36,.02],[.067,.055,.34],darkWood);
  }
  for(const z of [-.115,0,.115])m.shape('box',[0,.253,z],[1.09,.064,.10],wood,true);
  for(const y of [.38,.49])m.shape('box',[0,y,-.19],[1.09,.086,.056],trim,true);
  grass(m,-.53,.33);grass(m,.51,-.38);
 },
 C011:m=>{cabin(m);blossom(m,.52,.34,.20,flower,false);grass(m,-.51,-.26);},
 C015:pond,
 R001:m=>{
  m.nest([.03,0,.07],1.02,c=>cabin(c,true));
  m.nest([-.48,0,-.33],.57,pine);
  m.shape('box',[.47,.1,.31],[.24,.2,.18],wood);
  blossom(m,.49,.40,.29,'#edbc7b',false);
 },
 R002:m=>{
  pond(m);
  for(let i=0;i<9;i++){
   const x=(i-4)*.145, elevation=.28-.11*(x/.58)**2;
   m.shape('box',[x,elevation,0],[.15,.062,.37],i%2?wood:trim,true,0,-x*.49);
  }
  for(const x of [-.55,-.19,.19,.55])for(const z of [-.19,.19])
   m.shape('box',[x,.295,z],[.048,.32,.051],darkWood);
  for(const z of [-.19,.19])m.beam([-.61,.44,z],[.61,.44,z],.074,wood,true);
 },
 R003:m=>{
  m.shape('taper',[0,.386,0],[.63,.77,.58],'#d0b895');
  m.shape('needle',[0,.905,0],[.66,.42,.64],'#a2624c',true,.20);
  m.shape('box',[0,.16,.25],[.18,.29,.065],darkWood);
  for(let i=0;i<4;i++){
   const a=.35+i*Math.PI/2,dx=Math.sin(a),dy=Math.cos(a);
   m.beam([0,.72,.327],[dx*.58,.72+dy*.58,.327],.055,darkWood);
   m.shape('box',[dx*.40,.72+dy*.40,.333],[.143,.294,.039],'#ece4c6',true,0,-a);
  }
  m.shape('stone',[0,.72,.358],[.15,.15,.12],trim);
  grass(m,-.42,.30);
 },
 R004:m=>{
  m.nest([-.40,0,-.31],.61,pine);
  m.shape('stone',[.18,.35,.13],[.59,.34,.28],'#ad754b',true,.2);
  for(const x of [-.01,.34])for(const z of [.04,.23])
   m.beam([x,.29,z],[x+.043,.016,z],.061,darkWood);
  m.beam([.34,.36,.14],[.45,.58,.14],.20,'#ad754b',true);
  m.shape('stone',[.49,.59,.14],[.25,.18,.16],'#c69060',true);
  for(const z of [.067,.212]){
   m.beam([.46,.65,z],[.388,.83,z],.043,trim);
   m.beam([.416,.748,z],[.52,.817,z],.035,trim);
  }
  m.shape('stone',[.51,.61,.218],[.048,.048,.039],'#382a28');
  grass(m,.39,.39);
 },
 R010:m=>{
  m.shape('box',[0,.35,-.04],[.86,.37,.57],'#a36844');
  m.gable([0,.53,-.04],.84,.27,.55,wood);
  roof(m,.53,1.11,.39,.84,'#8b503e');
  m.nest([0,.24,.31],.56,n=>roof(n,.57,1.31,.28,.69,'#ac6a49'));
  for(const x of [-.33,.33])for(const z of [-.24,.20])m.shape('box',[x,.112,z],[.074,.23,.071],darkWood);
  for(let i=0;i<4;i++)m.shape('box',[.08,.028+i*.049,.57-i*.078],[.34,.056,.14],trim);
  windowPane(m,-.257,.387,.257,.144);
 },
 E001:m=>{
  pond(m);
  for(let i=0;i<5;i++)m.shape('stone',[(i%2-.5)*.42,.22+i*.17,-.28],[.91-i*.105,.5,.62],i%2?stone:darkStone);
  m.shape('box',[0,.463,.10],[.37,.80,.059],'#7ac3cb',true,0,-.06);
  m.shape('box',[.083,.443,.143],[.061,.74,.023],'#d1ede0');
  m.shape('disk',[0,.112,.235],[.49,.038,.28],'#b2e2d9');
  for(const x of [-.42,.39])m.shape('stone',[x,.34,-.13],[.23,.60,.25],'#7fc8bb',true,0,x*.5);
 },
 E002:m=>{
  m.shape('taper',[-.17,.55,-.13],[.34,1.10,.36],darkWood);
  m.beam([-.17,.58,-.13],[-.49,1.11,-.16],.23,wood);
  m.shape('stone',[-.27,1.23,-.22],[1.15,.73,.85],leaf,true);
  m.shape('stone',[.19,1.15,-.25],[.91,.47,.69],green,true);
  m.shape('box',[.078,.55,.13],[.92,.081,.71],wood);
  m.nest([.115,.58,.138],.57,c=>cabin(c));
  for(const x of [.30,.50])m.beam([x,.015,.58],[x,.583,.322],.064,darkWood);
  for(let i=0;i<6;i++)m.shape('box',[.40,.055+i*.09,.56-i*.041],[.245,.033,.081],trim);
 },
 E006:gate,
 L001:m=>{
  m.shape('taper',[0,.465,0],[.45,.93,.40],darkWood);
  for(let i=0;i<5;i++){
   const a=i*Math.PI*2/5,x=Math.cos(a),z=Math.sin(a);
   m.beam([0,.36,0],[x*.49,.055,z*.49],.168,wood);
   m.beam([0,.69,0],[x*.45,1.08,z*.39],.224,wood);
   m.shape('stone',[x*.36,1.16+(i%3)*.09,z*.32],[.79,.53,.71],i%2?leaf:green,true);
  }
  m.shape('stone',[0,1.48,0],[.86,.56,.76],straw,true);
  for(const x of [-.37,.34])m.shape('stone',[x,.86,.32],[.112,.17,.113],light);
 },
 L004:m=>{
  m.shape('disk',[0,.07,0],[1.34,.14,1.17],darkStone);
  for(let i=0;i<3;i++)m.shape('box',[0,.16+i*.11,-.06],[.98-i*.17,.137,.86-i*.145],i%2?'#dab263':'#b99558',true);
  m.shape('taper',[0,.479,-.06],[.67,.315,.62],'#e0b659',true,.39);
  m.shape('needle',[0,.806,-.06],[.62,.58,.61],'#f4ca69',true,.39);
  for(const y of [.65,.78,.89])m.shape('disk',[0,y,-.06],[.32-(y-.65),.042,.32-(y-.65)],light);
  m.shape('stone',[0,1.088,-.06],[.116,.16,.116],light);
  for(const x of [-.48,.48])m.shape('needle',[x,.225,.25],[.16,.33,.16],'#d6a948',true);
 }
};

export function cardGeometry(id:CardId,paint?:string|null){
 const option=paintOptions.find(item=>item.id===paint);
 const key=id+(option?.id??'');
 let geometry=geometryCache.get(key);
 if(!geometry){
  const model=new Model(option?new Color(option.color):null);
  models[id](model);
  geometry=model.finish();
  geometryCache.set(key,geometry);
 }
 return geometry;
}
