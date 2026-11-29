const R=require('./render.cjs');
const mk=(vt,drag,i1,w1)=>({m2:1.5,rel0:{p:[31,0,0],v:[-0.265,vt,0]},t0:0,t1:100,dims:2,d1:{i:i1,w:w1,R:0.7,n:2500},d2:{i:77,w:60,R:0.85,n:1500},drag,rd:0.9,snap:0.1,snapFar:0.25});
R('shots/mw.png',[mk(0.08,0.35,21,0),mk(0.08,0.35,21,180),mk(0.08,0.35,60,90)],[66,68,70,73,76,80,84,92],{span:10,cw:150,ch:150});
