import { randomInt } from 'node:crypto';
import { wheelSegments, wheelWeight } from '../shared/wheel.mjs';

export const starter = ['C001','C003','C011','C015'];
export const pools = {
  common:['C001','C003','C005','C007','C011','C015'],
  rare:['R001','R002','R003','R004'],
  epic:['E001','E002'],
  legendary:['L001']
};
export const thresholds = [0,50,100,180,300,450,650,900,1200,1600];
export const expansions = [{level:3,coins:300},{level:6,coins:1000},{level:9,coins:2500}];

export function tilesFor(radius) {
  const tiles = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius,-q-radius); r <= Math.min(radius,-q+radius); r++) {
      tiles.push({q,r,restored:false});
    }
  }
  return tiles;
}

export function rewardFor(draw = randomInt,travelStamps) {
  const roll = draw(wheelWeight);
  const segment=wheelSegments.find(section=>roll<section.end).id;
  if (segment === 'coins') {
    const coins = draw(100);
    return {kind:'coins',coins:coins < 40 ? 100 : coins < 70 ? 200 : coins < 90 ? 300 : 500,segment:'coins'};
  }
  if (segment === 'item') return {kind:'item',item:draw(100) < 60 ? 'ticket' : 'hammer',segment};
  const count = segment === 'common' && draw(100) >= 80 ? 2 : 1;
  const eligible=travelStamps&&{
    rare:['R010'],epic:travelStamps['tha-phae']?['E006']:[],legendary:travelStamps['doi-suthep']?['L004']:[]
  }[segment];
  const pool=eligible?.length&&draw(100)<50?eligible:pools[segment];
  return {kind:'card',cardIds:Array.from({length:count},() => pool[draw(pool.length)]),segment};
}

export function updateScore(state) {
  const base = {C:[10,15,20],R:[30,45,60],E:[70,105,140],L:[150,225,300]};
  const placed = state.cards.filter(card => card.q !== null);
  const count = new Set(placed.map(card => card.cardId)).size;
  const bonus = count >= 16 ? 25 : count >= 13 ? 20 : count >= 9 ? 15 : count >= 6 ? 10 : count >= 3 ? 5 : 0;
  const score=placed.reduce((sum,card) => sum + base[card.cardId[0]][card.level-1],0) * (100+bonus) / 100;
  if(score!==state.score)state.scoreAt=new Date().toISOString();
  state.score=score;
  state.level = Math.max(state.level,thresholds.filter(score => score <= state.score).length);
}
