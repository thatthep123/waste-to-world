const weights=[
 {id:'coins',percent:35},{id:'common',percent:30},{id:'rare',percent:20},
 {id:'epic',percent:8},{id:'legendary',percent:2},{id:'item',percent:5}
];

let cumulative=0;
export const wheelSegments=weights.map(({id,percent})=>{
 const start=cumulative;
 cumulative+=percent;
 return {id,percent,start,end:cumulative,center:(start+percent/2)*3.6};
});

export const wheelWeight=cumulative;
