const {Sim}=require('./sim4.js');
const t0=Date.now();
const s=new Sim(process.argv[2]||'cross',JSON.parse(process.argv[3]||'{}'),7);
const n=s.net; console.log('links',n.links.length,'exits',n.exits.map(x=>x.label).join(','),'build ms',Date.now()-t0);
for(const e of n.entries) console.log(' entry',e.label,'lanes',e.links.map(L=>L.id+':'+[...L.reachN].join('')+'/'+[...L.reachA].join('')).join(' '),'dests',e.dests.map(d=>d.ex+d.cls).join(' '));
const dead=n.links.filter(L=>!L.next.length&&L.exit==null).map(L=>L.id); console.log(' dead ends',dead.join(','), 'adj pairs',n.links.reduce((a,L)=>a+L.adj.length,0));
