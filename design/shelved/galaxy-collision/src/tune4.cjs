const R=require('./render.cjs');
const mk=(o)=>Object.assign({m2:1,rp:1.23,e:1,t0:-2.5,t1:8,dims:3,d1:{i:15,w:-90,R:0.75,n:3000},d2:{i:60,w:0,R:0.75,n:3000},drag:0.6,rd:0.9,snap:0.05},o);
const views=[[0,0],[0,70],[90,70],[180,70],[270,70],[45,85]];
R('shots/mice.png',views.map(()=>mk({})),[1,1.5,2,2.5,3,4],{span:10,cw:150,ch:150,views});
const ck=(o)=>Object.assign({m2:0.25,rp:0.09,e:1.3,t0:-1.5,t1:6,dims:3,d1:{i:90,w:90,R:0.75,n:5000},d2:null,drag:0.6,rd:0.9,snap:0.05},o);
const v2=[[0,90],[0,60],[30,60]];
R('shots/cart.png',v2.map(()=>ck({})),[0,0.5,1,1.5,2,3],{span:6,cw:150,ch:150,views:v2});
