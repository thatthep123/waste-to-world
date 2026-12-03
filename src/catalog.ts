export const catalog = {
  C001: ['Pine Tree','ต้นสน','common','Sprout',false],
  C003: ['Flower Garden','สวนดอกไม้','common','Flower2',false],
  C005: ['Rock Formation','กลุ่มหิน','common','Mountain',false],
  C007: ['Wooden Bench','ม้านั่งไม้','common','Armchair',false],
  C011: ['Small Cabin','กระท่อมไม้','common','House',false],
  C015: ['Small Pond','สระน้ำเล็ก','common','Waves',false],
  R001: ['Forest Cottage','บ้านกลางป่า','rare','House',false],
  R002: ['Wooden Bridge','สะพานไม้','rare','Waypoints',false],
  R003: ['Windmill','กังหันลม','rare','Wind',false],
  R004: ['Deer Habitat','ถิ่นอาศัยกวาง','rare','Trees',false],
  R010: ['Lanna House','บ้านล้านนา','rare','House',true],
  E001: ['Crystal Waterfall','น้ำตกคริสตัล','epic','Waves',false],
  E002: ['Giant Treehouse','บ้านต้นไม้ยักษ์','epic','Trees',false],
  E006: ['Tha Phae Gate','ประตูท่าแพ','epic','Landmark',true],
  L001: ['World Tree','ต้นไม้แห่งโลก','legendary','Trees',false],
  L004: ['Doi Suthep','ดอยสุเทพ','legendary','Landmark',true],
} as const;
export type CardId = keyof typeof catalog;
export type Language = 'en' | 'th';
export type Point = {q:number; r:number};
export type Tile = Point & {restored:boolean};
export type Card = {instanceId:string;cardId:CardId;level:number;q:number|null;r:number|null;rotation:number;paint?:string|null};
export type Reward = {kind:'coins'|'card'|'item'; coins?:number;cardIds?:CardId[];item?:'ticket'|'hammer';quantity?:number;segment:string;requestId?:string};
export type QuestId='spin'|'place'|'restore'|'scan';
export type DailyQuest={id:QuestId;target:number;coins:number;progress:number;claimed:boolean};
export type GameNotification={id:string;at:string;read:boolean}&(
 {kind:'quest-ready';quest:QuestId}|{kind:'scan';verdict:string;awardedEp:number}|{kind:'travel-stamp';place:string}|
 {kind:'social';event:'request'|'accepted'|'like';name:string}
);
export type DemoFeatures = {stamps:Record<string,string>;login:{slot:number;claimed:boolean};milestones:{id:string;progress:number;claimed:boolean}[]};
export type GameState = {ep:number;coins:number;revision:number;level:number;score:number;radius:number;tiles:Tile[];cards:Card[];specialItems:{ticket:number;hammer:number};language:Language;tutorialSeen:boolean;dailyEp:number;restoredCount:number;history:Reward[];spinEnabled?:boolean;appearanceEnabled?:boolean;dailyQuests?:{date:string;entries:DailyQuest[]};notifications?:GameNotification[];features?:DemoFeatures;account?:{username:string};demoImpact?:ImpactSummary;wasteHistory?:WasteHistoryEntry[]};
export type WasteCategory = 'food'|'recyclable'|'general'|'hazardous'|'unknown';
export type WasteHistoryEntry={id:string;at:string;verdict:'verified_correct'|'verified_incorrect'|'inconclusive';category:WasteCategory;binCategory?:WasteCategory;itemCode:string|null;awardedEp:number};
export type ImpactSummary = {verifiedActions:number;decided:number;byCategory:Partial<Record<WasteCategory,number>>};
export const cardName = (id:CardId, language:Language) => catalog[id][language==='th'?1:0];
export const tileKey = (q:number,r:number) => q+':'+r;
export const matching = (a:Point|null,b:Point) => a?.q===b.q && a.r===b.r;
export const expansionPrices = [{level:3,coins:300},{level:6,coins:1000},{level:9,coins:2500}];
