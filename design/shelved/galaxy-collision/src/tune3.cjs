const R=require('./render.cjs');
const mk=(o)=>Object.assign({m2:1,rp:1.0,e:1,t0:-2.5,t1:10,dims:3,d1:{i:60,w:-30,R:0.75,n:3000},d2:{i:60,w:-30,R:0.75,n:3000},drag:0.6,rd:0.9,snap:0.05},o);
const views=[[0,0],[0,60],[90,60],[180,60],[270,60],[135,40]];
R('shots/ant.png',views.map(()=>mk({})),[2,3,4,5,6,7],{span:10,cw:150,ch:150,views});
