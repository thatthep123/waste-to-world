import { lazy, Suspense, useId, useLayoutEffect, useRef } from 'react';
import { Box, X } from 'lucide-react';
import { cardName } from './catalog';
import type { CardId, Language } from './catalog';
import type { PreviewModel } from './engine/ModelPreviewScene';
import { playSound } from './soundManager';

const PreviewScene=lazy(()=>import('./engine/ModelPreviewScene'));
export type OpenPreview=(model:PreviewModel,trigger:HTMLButtonElement)=>void;

export function ModelPreviewButton({id,language,onOpen}:{id:CardId;language:Language;onOpen:(trigger:HTMLButtonElement)=>void}){
 const label=(language==='th'?'ดูโมเดล 3D · ':'Preview 3D model · ')+cardName(id,language);
 return <button type="button" className="card-preview-button" title={label} aria-label={label}
  onClick={event=>{playSound('card_preview');onOpen(event.currentTarget)}}><Box size={17} aria-hidden="true"/><span>3D</span></button>;
}

export default function CardPreview({model,language,close}:{model:PreviewModel;language:Language;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const title=useId(),hint=useId();
 const th=language==='th';
 useLayoutEffect(()=>{playSound('ui_modal_open');dialog.current?.showModal()},[]);
 return <dialog ref={dialog} className="model-preview-dialog" aria-labelledby={title} aria-describedby={hint} onClose={()=>{playSound('ui_modal_close');close();}}>
  <div className="model-preview-heading">
   <h2 id={title}>{cardName(model.cardId,language)}</h2>
   <button type="button" className="outline dialog-close-x" aria-label={th?'ปิดตัวอย่าง 3D':'Close 3D preview'}
    onClick={()=>dialog.current?.close()}><X size={20}/></button>
  </div>
  <Suspense fallback={<p className="model-preview-stage model-preview-loading" role="status">{th?'กำลังโหลดโมเดล 3D…':'Loading the 3D model…'}</p>}>
   <PreviewScene model={model} language={language}/>
  </Suspense>
  <p id={hint} className="muted">{th?'ลากเพื่อดูรอบด้าน ใช้สองนิ้วหรือเลื่อนล้อเมาส์เพื่อซูม':'Drag to orbit. Pinch or scroll to zoom.'}</p>
 </dialog>;
}
