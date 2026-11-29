const R=require('./render.cjs');
const ck=(o)=>Object.assign({m2:0.3,rp:0.05,e:3,t0:-1.0,t1:6,dims:3,d1:{i:90,w:90,R:0.75,n:5000},d2:null,drag:0.6,rd:0.9,snap:0.05},o);
const rows=[ck({}),ck({e:6}),ck({m2:0.5,e:4}),ck({m2:0.5,e:2})];
R('shots/cart.png',rows,[0,0.5,1,1.5,2,3],{span:5,cw:150,ch:150,views:rows.map(()=>[0,75])});
