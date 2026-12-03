import { Apple, Package, Recycle, Trash, TriangleAlert } from 'lucide-react';

export const wasteBins={
 food:{symbol:Apple,labels:['Food waste bin','ถังขยะเศษอาหาร'],color:['Green','สีเขียว']},
 recyclable:{symbol:Recycle,labels:['Recycling bin','ถังขยะรีไซเคิล'],color:['Yellow','สีเหลือง']},
 general:{symbol:Package,labels:['General waste bin','ถังขยะทั่วไป'],color:['Blue','สีน้ำเงิน']},
 hazardous:{symbol:TriangleAlert,labels:['Hazardous waste bin','ถังขยะอันตราย'],color:['Red','สีแดง']}
};
export type BinCategory=keyof typeof wasteBins;

export function WasteBinIcon({category}:{category:BinCategory}){
 const Symbol=wasteBins[category].symbol;
 return <span className="scan-bin-icon" aria-hidden="true">
  <Trash size={36}/>
  <Symbol className="scan-bin-symbol" size={14}/>
 </span>;
}
