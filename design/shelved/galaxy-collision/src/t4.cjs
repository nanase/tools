const GX=require('./engine.js');
const suns=[];for(let k=0;k<8;k++)suns.push({g:0,r:0.32,ph:k*Math.PI/4});
for (const drag of [0.45,0.55]){
const r=GX.create({m2:1.5,rel0:{p:[31,0,0],v:[-0.265,0.1,0]},t0:0,t1:152,dims:2,d1:{i:21,w:0,R:0.7,n:1500},d2:{i:77,w:60,R:0.85,n:900},drag,rd:0.9,snap:0.1,snapFar:0.25,extra:suns});
const t=performance.now();while(!r.done)r.step(1000);console.log('ms',performance.now()-t,'snaps',r.snaps.length,'peri',r.peri.slice(0,3).map(p=>(p.t*0.59).toFixed(0)+'@'+(p.d*25).toFixed(0)).join(','),'merged',r.merged&&(r.merged*.59).toFixed(0));
const s=r.snaps[r.snaps.length-1];const N=r.N;
for(let k=0;k<8;k++){const i=N-8+k;const x=s.p[2*i]-s.c[0],y=s.p[2*i+1]-s.c[1];console.log(k,(Math.hypot(x,y)*8.15).toFixed(1)+'万光年');}}
