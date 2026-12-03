export const wasteItems={
 food:{
  rice:['Leftover rice','เศษข้าว'],fruit_peel:['Fruit peel','เปลือกผลไม้'],vegetable_scraps:['Vegetable scraps','เศษผัก'],bones:['Bones','กระดูก']
 },
 recyclable:{
  plastic_bottle:['Plastic bottle','ขวดพลาสติก'],metal_can:['Metal can','กระป๋องโลหะ'],paper:['Paper','กระดาษ'],glass_bottle:['Glass bottle','ขวดแก้ว']
 },
 general:{
  snack_wrapper:['Snack wrapper','ซองขนม'],used_tissue:['Used tissue','ทิชชูใช้แล้ว'],dirty_foam:['Food-stained foam','โฟมเปื้อนอาหาร']
 },
 hazardous:{
  battery:['Battery','ถ่านหรือแบตเตอรี่'],light_bulb:['Light bulb','หลอดไฟ'],aerosol_can:['Aerosol can','กระป๋องสเปรย์']
 }
};

export function wasteItemCode(category,code){
 if(typeof code!=='string'||!Object.hasOwn(wasteItems,category))return null;
 return Object.hasOwn(wasteItems[category],code)?code:null;
}
