const legacyColors = {
 pink:'#ef75ae', blue:'#55afea', green:'#5db760',
 black:'#30323a', red:'#e05756', purple:'#9765d5',
} as const;

export type ModelColor = `#${string}`;
export type ModelColors = Partial<Record<string,ModelColor>>;
const storageKey='w2w.model-colors';

export function isModelColor(value:unknown):value is ModelColor {
 return typeof value==='string'&&/^#[\da-f]{6}$/i.test(value);
}

export function readModelColors():ModelColors {
 try {
  const saved:unknown=JSON.parse(localStorage.getItem(storageKey)??'{}');
  if(!saved||typeof saved!=='object'||Array.isArray(saved))return {};
  const colors:ModelColors={};
  for (const [id,value] of Object.entries(saved)) {
   if(isModelColor(value)) colors[id]=value;
   else if(typeof value==='string'&&Object.hasOwn(legacyColors,value)) colors[id]=legacyColors[value as keyof typeof legacyColors];
  }
  return colors;
 } catch { return {}; }
}

export function saveModelColors(colors:ModelColors){
 try { localStorage.setItem(storageKey,JSON.stringify(colors)); } catch { /* Keep the current selection if storage is unavailable. */ }
}
