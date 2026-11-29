const GX=require('./engine.js');
function go(name,cfg){const t=performance.now();const r=GX.create(cfg);while(!r.done)r.step(1000);
const ms=performance.now()-t;const fr=[2,4,6,8,10,14].map(tt=>{const s=r.snaps[r.at(tt)];const f=GX.outFrac(r,s);return tt+':'+(f.out*100).toFixed(0)+'/'+(f.moved*100).toFixed(0)}).join(' ');
console.log(name,ms.toFixed(0)+'ms','peri',r.peri.map(p=>p.t.toFixed(1)+'@'+p.d.toFixed(2)).join(','),'merged',r.merged&&r.merged.toFixed(1),fr);}
const base=(o)=>Object.assign({m2:1,rp:1,e:1,t0:-3,t1:16,d1:{i:0,w:90,R:0.75,n:3000},d2:{i:0,w:90,R:0.75,n:1000},drag:0.5,rd:0.9},o);
for(const drag of [0,0.3,0.6,1.0]){
go('pro d'+drag,base({drag}));
go('retro d'+drag,base({drag,d1:{i:180,w:90,R:0.75,n:3000}}));}
