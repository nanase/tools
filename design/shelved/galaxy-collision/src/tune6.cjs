const R=require('./render.cjs');
const mk=(o)=>Object.assign({m2:1,rp:1.23,e:1,t0:-2.5,t1:8,dims:2,d1:{i:0,w:-30,R:0.75,n:4000},d2:{i:0,w:-30,R:0.75,n:2000},drag:0.6,rd:0.9,snap:0.05},o);
R('shots/eps.png',[mk({}),mk({eps:0.2}),mk({eps:0.28}),mk({eps:0.28,rp:1.0})],[0.5,1,1.5,2,3,4],{span:8,cw:170,ch:170});
