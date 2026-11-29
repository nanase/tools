// 調整用: 設定ごとに数時刻の図を PNG の格子に並べる
const GX=require('./engine.js');const zlib=require('zlib');const fs=require('fs');
function png(w,h,rgb){const raw=Buffer.alloc((w*3+1)*h);for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;rgb.copy(raw,y*(w*3+1)+1,y*w*3,(y+1)*w*3);}
const crc=(b)=>{let c,crcT=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcT[n]=c>>>0;}let x=0xffffffff;for(const v of b)x=crcT[(x^v)&255]^(x>>>8);return (x^0xffffffff)>>>0;};
const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;
return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);}
module.exports=function(file,cfgs,times,o={}){const cw=o.cw||220,ch=o.ch||220,span=o.span||8;const W=cw*times.length,H=ch*cfgs.length;const buf=Buffer.alloc(W*H*3);
cfgs.forEach((cfg,row)=>{const r=GX.create(cfg);while(!r.done)r.step(1000);const D=Math.PI/180;const vw=(o.views&&o.views[row])||[o.yaw||0,o.pitch||0];const yaw=vw[0]*D,pit=vw[1]*D;
times.forEach((t,col)=>{const s=r.snaps[r.at(t)];const sc=cw/span;const X0=col*cw+cw/2,Y0=row*ch+ch/2;
const plot=(x,y,z,c,a)=>{const X=Math.round(X0+(x*Math.cos(yaw)+y*Math.sin(yaw))*sc),Y=Math.round(Y0-((-x*Math.sin(yaw)+y*Math.cos(yaw))*Math.cos(pit)+z*Math.sin(pit))*sc);if(X<col*cw||X>=(col+1)*cw||Y<row*ch||Y>=(row+1)*ch)return;const k=(Y*W+X)*3;for(let q=0;q<3;q++)buf[k+q]=Math.min(255,buf[k+q]+c[q]*a);};
for(let i=0;i<r.N;i++){const d=r.dims;const x=s.p[d*i],y=s.p[d*i+1],z=d==3?s.p[d*i+2]:0;plot(x,y,z,r.gal[i]?[140,184,255]:[255,207,138],0.6);}
for(let g=0;g<2;g++)plot(s.c[3*g],s.c[3*g+1],s.c[3*g+2],[255,80,80],3);
});});fs.writeFileSync(file,png(W,H,buf));};
