const GX=require('./engine.js');
function go(name,cfg){const r=GX.create(cfg);while(!r.done)r.step(1000);
console.log(name,'peri',r.peri.map(p=>p.t.toFixed(1)+'@'+p.d.toFixed(2)).join(','),'merged',r.merged&&r.merged.toFixed(1));}
const base=(o)=>Object.assign({m2:1,rp:1,e:1,t0:-3,t1:20,d1:{i:0,w:90,R:0.75,n:300},d2:{i:0,w:90,R:0.75,n:100},drag:0.5,rd:0.9},o);
for(const drag of [0.35,0.4,0.45,0.5]) for (const rp of [0.6,1,1.5,2.5]) go('d'+drag+' rp'+rp,base({drag,rp}));
for (const m2 of [0.5,0.25,0.1]) go('m2 '+m2,base({drag:0.4,m2,d2:{i:0,w:90,R:0.75*Math.sqrt(m2),n:100}}));
