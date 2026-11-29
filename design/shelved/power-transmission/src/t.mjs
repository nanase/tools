import { readFileSync } from 'node:fs';
eval(readFileSync('./engine.js','utf8') + `
const pc=(x)=>(x*100).toFixed(2)+'%';
for (const L of [10,50,100]) {
 const a=twoWire({P:1e6,L,A:160,V:6600,ac:false}), b=twoWire({P:1e6,L,A:160,V:6600,ac:true}), c=twoWire({P:1e6,L,A:160,V:66000,ac:true,step:'tr'}), d=twoWire({P:1e6,L,A:160,V:66000,ac:false,step:'cv'});
 console.log(L, pc(a.lossFrac), pc(b.lossFrac), pc(c.lossFrac), pc(d.lossFrac), a.I.toFixed(1), c.I.toFixed(2), b.Rk.toFixed(4));
}
for (const L of [100,300,600,1000,2000]) { const a=threePhase({P:1e9,L,A:410,nb:4,V:500e3}), d=bipole({P:1e9,L,A:410,nb:4,V:500e3}); console.log("oh",L,pc(a.lossFrac),pc(d.lossFrac),a.I.toFixed(0),(a.Vr/1e3).toFixed(0),(a.pMax/1e9).toFixed(2),a.short,d.short); }
for (const L of [10,50,100,200,400]) { const a=threePhase({P:5e8,L,A:2000,nb:1,V:275e3,kind:"cable"}), d=bipole({P:5e8,L,A:2000,nb:1,V:250e3,kind:"cable"}); console.log("cable",L,pc(a.lossFrac),pc(d.lossFrac),a.Imax.toFixed(0),a.Ic.toFixed(0),a.amp.toFixed(0),(a.Vr/1e3).toFixed(0),a.short); }
const T=makeTown(); console.log('houses',T.houses.length);
for (const m of ['dc','ac0','ac']) { const s=solveTown(T,[T.id(8,5)],{mode:m,A:100,Ph:500}); const hv=s.hv; console.log(m, pc(s.lossFrac), Math.min(...hv).toFixed(1), (hv.filter(v=>v>s.nom*0.9).length)); }
const s2=solveTown(T,[T.id(3,3),T.id(13,7),T.id(8,5)],{mode:'dc',A:100,Ph:500}); console.log('dc3', pc(s2.lossFrac), Math.min(...s2.hv).toFixed(1));
`);
