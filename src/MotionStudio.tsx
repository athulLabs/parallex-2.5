import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Brush, Eraser, Lock, RotateCcw, Undo2, X, Check, Play, Pause } from 'lucide-react';

type Props={src:string;name:string;initialMotion?:string;initialFreeze?:string;initialSpeed?:number;initialStrength?:number;onApply:(motionMap:string,freezeMap:string,speed:number,strength:number)=>void;onClose:()=>void};
type Snapshot={motion:ImageData;freeze:ImageData};
export default function MotionStudio({src,name,initialMotion,initialFreeze,initialSpeed=1,initialStrength=.65,onApply,onClose}:Props){
 const viewRef=useRef<HTMLCanvasElement>(null), motionRef=useRef<HTMLCanvasElement>(null), freezeRef=useRef<HTMLCanvasElement>(null), sourceRef=useRef<HTMLImageElement|null>(null);
 const drawing=useRef(false),start=useRef<{x:number;y:number}|null>(null),last=useRef<{x:number;y:number}|null>(null),history=useRef<Snapshot[]>([]);
 const [tool,setTool]=useState<'motion'|'freeze'|'erase'>('motion'),[brush,setBrush]=useState(34),[speed,setSpeed]=useState(initialSpeed),[strength,setStrength]=useState(initialStrength),[ready,setReady]=useState(false),[playing,setPlaying]=useState(true),[historyCount,setHistoryCount]=useState(0);
 const [tick,setTick]=useState(0);
 useEffect(()=>{const image=new Image();image.onload=()=>{sourceRef.current=image;const w=Math.min(1200,image.naturalWidth),h=Math.max(1,Math.round(image.naturalHeight*w/image.naturalWidth));[viewRef.current,motionRef.current,freezeRef.current].forEach(c=>{if(c){c.width=w;c.height=h;}});const m=motionRef.current!,f=freezeRef.current!;m.getContext('2d')!.clearRect(0,0,w,h);f.getContext('2d')!.clearRect(0,0,w,h);if(initialMotion){const im=new Image();im.onload=()=>m.getContext('2d')!.drawImage(im,0,0,w,h);im.src=initialMotion;}if(initialFreeze){const im=new Image();im.onload=()=>f.getContext('2d')!.drawImage(im,0,0,w,h);im.src=initialFreeze;}setReady(true);};image.src=src;},[src]);
 useEffect(()=>{if(!ready)return;const canvas=viewRef.current!,ctx=canvas.getContext('2d')!;let raf=0;const draw=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);if(sourceRef.current)ctx.drawImage(sourceRef.current,0,0,canvas.width,canvas.height);const freeze=freezeRef.current!.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height);const overlay=document.createElement('canvas');overlay.width=canvas.width;overlay.height=canvas.height;const oc=overlay.getContext('2d')!;oc.putImageData(freeze,0,0);oc.globalAlpha=.25;oc.fillStyle='#52d6a3';oc.globalCompositeOperation='source-in';oc.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(overlay,0,0);const motion=motionRef.current!.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height);const step=Math.max(1,Math.floor(canvas.width/500));ctx.save();ctx.strokeStyle='#a78bfa';ctx.fillStyle='#a78bfa';ctx.lineWidth=Math.max(2,canvas.width/360);for(let y=step*4;y<canvas.height;y+=step*12)for(let x=step*4;x<canvas.width;x+=step*12){const i=(y*canvas.width+x)*4;if(motion.data[i+2]<12)continue;const dx=(motion.data[i]/255*2-1),dy=(motion.data[i+1]/255*2-1);const len=Math.max(8,step*7);ctx.beginPath();ctx.moveTo(x-dx*len*.45,y+dy*len*.45);ctx.lineTo(x+dx*len*.45,y-dy*len*.45);ctx.stroke();ctx.beginPath();ctx.arc(x+dx*len*.45,y-dy*len*.45,Math.max(2,step*1.6),0,Math.PI*2);ctx.fill();}ctx.restore();if(playing){raf=requestAnimationFrame(draw);}};draw();return()=>cancelAnimationFrame(raf);},[ready,playing,tick]);
 const point=(e:React.PointerEvent<HTMLDivElement>)=>{const c=viewRef.current!,r=c.getBoundingClientRect();return{x:Math.max(0,Math.min(c.width,(e.clientX-r.left)*c.width/r.width)),y:Math.max(0,Math.min(c.height,(e.clientY-r.top)*c.height/r.height))};};
 const snapshot=()=>{if(!motionRef.current||!freezeRef.current)return;history.current=[...history.current.slice(-11),{motion:motionRef.current.getContext('2d')!.getImageData(0,0,motionRef.current.width,motionRef.current.height),freeze:freezeRef.current.getContext('2d')!.getImageData(0,0,freezeRef.current.width,freezeRef.current.height)}];setHistoryCount(history.current.length);};
 const stamp=(x:number,y:number,dx:number,dy:number)=>{
   const motion=motionRef.current!,freeze=freezeRef.current!,radius=Math.max(3,brush*motion.width/viewRef.current!.getBoundingClientRect().width/2);
   const target=tool==='freeze'?freeze:motion,ctx=target.getContext('2d')!;
   if(tool==='erase'){[motion,freeze].forEach(c=>{const q=c.getContext('2d')!;q.save();q.globalCompositeOperation='destination-out';q.beginPath();q.arc(x,y,radius,0,Math.PI*2);q.fill();q.restore();});return;}
   ctx.save();ctx.globalCompositeOperation='source-over';ctx.fillStyle=tool==='freeze'?'rgba(255,255,255,1)':`rgba(${Math.round((dx*.5+.5)*255)},${Math.round(((-dy)*.5+.5)*255)},255,1)`;ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();ctx.restore();
 };
 const down=(e:React.PointerEvent<HTMLDivElement>)=>{if(!ready)return;e.preventDefault();e.stopPropagation();try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}snapshot();drawing.current=true;const p=point(e);start.current=p;last.current=p;stamp(p.x,p.y,0,-1);setTick(v=>v+1);};
 const move=(e:React.PointerEvent<HTMLDivElement>)=>{if(!drawing.current)return;e.preventDefault();e.stopPropagation();const p=point(e),a=last.current??p,dx=p.x-a.x,dy=p.y-a.y,length=Math.hypot(dx,dy);const spacing=Math.max(2,brush*motionRef.current!.width/viewRef.current!.getBoundingClientRect().width*.18),steps=Math.max(1,Math.ceil(length/spacing));for(let i=1;i<=steps;i++){const t=i/steps;stamp(a.x+dx*t,a.y+dy*t,length>0?dx/length:0,length>0?dy/length:-1);}last.current=p;setTick(v=>v+1);};
 const end=(e?:React.PointerEvent<HTMLDivElement>)=>{if(!drawing.current)return;e?.preventDefault();drawing.current=false;start.current=null;last.current=null;setTick(v=>v+1);};
 const undo=()=>{const s=history.current.pop();if(!s)return;motionRef.current!.getContext('2d')!.putImageData(s.motion,0,0);freezeRef.current!.getContext('2d')!.putImageData(s.freeze,0,0);setHistoryCount(history.current.length);setTick(v=>v+1);};
 const reset=()=>{[motionRef.current,freezeRef.current].forEach(c=>c?.getContext('2d')?.clearRect(0,0,c.width,c.height));history.current=[];setHistoryCount(0);setTick(v=>v+1);};
 const exportMap=(c:HTMLCanvasElement)=>c.toDataURL('image/png');
 return <div className="mask-overlay motion-overlay" role="dialog" aria-modal="true" aria-label="Motion Adder">
  <section className="mask-dialog motion-dialog">
   <header className="mask-header"><div><span className="eyebrow">PARALLAX · LAYER MOTION</span><strong>Motion Adder <small>{name}</small></strong></div><button className="mask-close" onClick={onClose} aria-label="Close"><X size={19}/></button></header>
   <div className="motion-intro">Paint movement direction onto this layer. Freeze protected areas to keep them still.</div>
   <div className="motion-canvas-wrap" onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>{!ready&&<span className="mask-loading">Preparing layer…</span>}<canvas ref={viewRef}/><canvas ref={motionRef} className="motion-hidden-map"/><canvas ref={freezeRef} className="motion-hidden-map"/><div className="motion-preview-tag"><span className="live-dot"/> {playing?'LIVE PREVIEW':'EDIT MODE'}</div></div>
   <div className="motion-tool-row">
    <button className={tool==='motion'?'active':''} onClick={()=>setTool('motion')}><ArrowUpRight size={16}/> Motion</button>
    <button className={tool==='freeze'?'active':''} onClick={()=>setTool('freeze')}><Lock size={15}/> Freeze</button>
    <button className={tool==='erase'?'active':''} onClick={()=>setTool('erase')}><Eraser size={15}/> Erase</button>
    <button onClick={undo} disabled={!historyCount}><Undo2 size={15}/> Undo</button>
    <button onClick={reset}><RotateCcw size={15}/> Clear</button>
   </div>
   <label className="motion-slider">Brush size <b>{brush}px</b><input type="range" min="8" max="110" step="2" value={brush} onChange={e=>setBrush(+e.target.value)}/></label>
   <div className="motion-slider-grid">
    <label className="motion-slider">Speed <b>{speed.toFixed(1)}×</b><input type="range" min=".2" max="3" step=".1" value={speed} onChange={e=>setSpeed(+e.target.value)}/></label>
    <label className="motion-slider">Strength <b>{Math.round(strength*100)}%</b><input type="range" min=".05" max="1.5" step=".05" value={strength} onChange={e=>setStrength(+e.target.value)}/></label>
   </div>
   <footer className="mask-footer"><button className="motion-preview-btn" onClick={()=>setPlaying(v=>!v)}>{playing?<Pause size={15}/>:<Play size={15}/>} {playing?'Pause preview':'Preview motion'}</button><button className="mask-apply" disabled={!ready} onClick={()=>onApply(exportMap(motionRef.current!),exportMap(freezeRef.current!),speed,strength)}><Check size={16}/> Apply motion</button></footer>
  </section>
 </div>;
}
