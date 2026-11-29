const GX=require('./engine.js');
function go(name,cfg){const t=performance.now();const r=GX.create(cfg);while(!r.done)r.step(1000);
console.log(name,(performance.now()-t).toFixed(0),'ms peri',r.peri.slice(0,4).map(p=>(p.t*0.59).toFixed(0)+'@'+(p.d*25).toFixed(0)+'kpc').join(','),'merged',r.merged&&(r.merged*0.59).toFixed(0));}
for (const vt of [0.02,0.05,0.1]) for (const m2 of [1,1.5]) for (const drag of [0.4,0.8])
go('vt'+vt+' m2 '+m2+' d'+drag,{m2,rel0:{p:[31,0,0],v:[-0.265,vt,0]},t0:0,t1:136,d1:{i:21,w:0,R:0.7,n:200},d2:{i:77,w:60,R:0.8,n:100},drag,rd:0.9,snap:0.25});
