const R=require('./render.cjs');
const mk=(o)=>Object.assign({m2:1,rp:0.92,e:1,t0:-3,t1:8,dims:2,d1:{i:0,w:-30,R:0.75,n:2600},d2:{i:0,w:-30,R:0.75,n:1400},drag:0.4,rd:0.9,snap:0.05},o);
R('shots/tune1.png',[mk({}),mk({rp:1.3}),mk({rp:1.3,d1:{i:0,w:-30,R:0.6,n:2600},d2:{i:0,w:-30,R:0.6,n:1400}}),mk({rp:1.6})],[0,1,2,3,4,6],{span:9,cw:200,ch:200});
