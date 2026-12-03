export const paintOptions = [
 {id:'moss',color:'#578343',en:'Moss',th:'เขียวมอส'},
 {id:'lagoon',color:'#58a5a7',en:'Lagoon',th:'ฟ้าน้ำทะเล'},
 {id:'terracotta',color:'#c37052',en:'Terracotta',th:'ส้มอิฐ'},
 {id:'gold',color:'#e1b455',en:'Gold',th:'เหลืองทอง'},
 {id:'orchid',color:'#9a78ad',en:'Orchid',th:'ม่วงกล้วยไม้'},
 {id:'slate',color:'#667c90',en:'Slate',th:'เทาหินชนวน'}
];

export function isAppearance(rotation,paint) {
 return Number.isInteger(rotation)&&rotation>=0&&rotation<6&&
  (paint===null||paintOptions.some(option=>option.id===paint));
}
