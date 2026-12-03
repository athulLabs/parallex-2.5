import {useEffect,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import {ArrowUpRight,Eraser,Lock,Pin,RotateCcw,Undo2,X,Check,Play,Pause,Maximize2} from 'lucide-react';

type Props={src:string;name:string;initialMotion?:string;initialFreeze?:string;initialSpeed?:number;initialStrength?:number;initialPin?:string;initialMode?:'boomerang'|'infinite';initialDuration?:number;initialMotionLength?:number;onApply:(motionMap:string,freezeMap:string,pinMap:string,speed:number,strength:number,mode:'boomerang'|'infinite',duration:number,motionLength:number)=>void;onClose:()=>void};
type Point={x:number;y:number};type Snapshot={motion:string;freeze:string;pin:string;paths:Point[][]};
type Tool='motion'|'area'|'freeze'|'pin'|'erase';

export default function MotionStudio({src,name,initialMotion,initialFreeze,initialPin,initialMode='infinite',initialDuration=10,initialMotionLength=50,initialSpeed=1,initialStrength=.65,onApply,onClose}:Props){
 const imageRef=useRef<HTMLImageElement|null>(null);
 const motionRef=useRef<HTMLCanvasElement|null>(null);
 const freezeRef=useRef<HTMLCanvasElement|null>(null);
 const pinRef=useRef<HTMLCanvasElement|null>(null);
 const overlayRef=useRef<HTMLCanvasElement|null>(null);
 const inputRef=useRef<HTMLCanvasElement|null>(null);
 const previewRef=useRef<HTMLCanvasElement|null>(null);
 const drawing=useRef(false),last=useRef<{x:number;y:number}|null>(null),history=useRef<Snapshot[]>([]),raf=useRef(0),lastFrame=useRef(0);
 const activePointers=useRef<Map<number,{x:number;y:number}>>(new Map());
 const arrowStart=useRef<Point|null>(null),arrowEnd=useRef<Point|null>(null),activePath=useRef<Point[]>([]),savedPaths=useRef<Point[][]>([]),lastDirection=useRef<Point>({x:1,y:0});
 const gesture=useRef<{distance:number;midX:number;midY:number;left:number;top:number;zoom:number}|null>(null);
 const [ready,setReady]=useState(false),[tool,setTool]=useState<Tool>('motion'),[brush,setBrush]=useState(36),[speed,setSpeed]=useState(initialSpeed),[strength,setStrength]=useState(initialStrength),[playing,setPlaying]=useState(false),[zoom,setZoom]=useState(1),[mode,setMode]=useState<'boomerang'|'infinite'>(initialMode??'infinite'),[motionDuration,setMotionDuration]=useState(initialDuration??10),[motionLength,setMotionLength]=useState(initialMotionLength??50),[undoCount,setUndoCount]=useState(0),[hint,setHint]=useState('Draw a curved motion path. Its dotted guide shows the travel direction.');
 useEffect(()=>{
  let cancelled=false;setReady(false);setPlaying(false);
  const image=new Image();image.onload=()=>{
   if(cancelled)return;imageRef.current=image;
   const w=image.naturalWidth,h=image.naturalHeight;
   [motionRef.current,freezeRef.current,pinRef.current,overlayRef.current,previewRef.current,inputRef.current].forEach(c=>{if(c){c.width=w;c.height=h;}});
   const load=(url:string|undefined,target:HTMLCanvasElement|null)=>{if(!url||!target)return;const map=new Image();map.onload=()=>{if(!cancelled)target.getContext('2d')?.drawImage(map,0,0,w,h);};map.src=url;};
   load(initialMotion,motionRef.current);load(initialFreeze,freezeRef.current);load(initialPin,pinRef.current);
   setReady(true);
  };image.onerror=()=>setHint('Could not load this layer image.');image.src=src;
  return()=>{cancelled=true;cancelAnimationFrame(raf.current);};
 },[src,initialMotion,initialFreeze]);
 const dims=()=>({w:motionRef.current?.width??0,h:motionRef.current?.height??0});
 const drawOverlay=()=>{
  const out=overlayRef.current,m=motionRef.current,f=freezeRef.current,p=pinRef.current;if(!out||!m||!f||!p)return;
  const ctx=out.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,out.width,out.height);
  if(tool==='motion'||tool==='area'){ctx.globalAlpha=.58;ctx.drawImage(m,0,0);ctx.globalAlpha=1;}
  if(tool==='freeze'){ctx.globalAlpha=.42;ctx.drawImage(f,0,0);ctx.globalAlpha=1;}
  if(tool==='pin'){ctx.globalAlpha=.9;ctx.drawImage(p,0,0);ctx.globalAlpha=1;}
  if(tool==='motion'){ctx.save();ctx.lineCap='round';ctx.lineJoin='round';const paths=[...savedPaths.current,...(activePath.current.length>1?[activePath.current]:[])];paths.forEach(path=>{if(path.length<2)return;ctx.strokeStyle='#f2f2f2';ctx.lineWidth=Math.max(2,brush*.13);ctx.setLineDash([8,9]);ctx.beginPath();ctx.moveTo(path[0].x,path[0].y);path.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.stroke();ctx.setLineDash([]);path.forEach((p,i)=>{ctx.fillStyle='#d82d68';ctx.beginPath();ctx.arc(p.x,p.y,Math.max(3,brush*.11),0,Math.PI*2);ctx.fill();});const a=path[path.length-2],b=path[path.length-1],ang=Math.atan2(b.y-a.y,b.x-a.x),head=Math.max(12,brush*.55);ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-head*Math.cos(ang-.55),b.y-head*Math.sin(ang-.55));ctx.lineTo(b.x-head*Math.cos(ang+.55),b.y-head*Math.sin(ang+.55));ctx.closePath();ctx.fill();});ctx.restore();}
 };
 const save=()=>{const m=motionRef.current,f=freezeRef.current;if(!m||!f)return;history.current=[...history.current.slice(-19),{motion:m.toDataURL('image/png'),freeze:f.toDataURL('image/png'),pin:pinRef.current!.toDataURL('image/png'),paths:savedPaths.current.map(p=>p.map(v=>({...v})))}];setUndoCount(history.current.length);};
 const position=(e:ReactPointerEvent<HTMLCanvasElement>)=>{const c=inputRef.current!,r=c.getBoundingClientRect();return{x:Math.max(0,Math.min(c.width,(e.clientX-r.left)*c.width/r.width)),y:Math.max(0,Math.min(c.height,(e.clientY-r.top)*c.height/r.height))};};
 const stamp=(x:number,y:number,dx:number,dy:number)=>{
  const m=motionRef.current!,f=freezeRef.current!,pin=pinRef.current!,o=overlayRef.current!,radius=Math.max(2,brush*m.width/Math.max(1,o.getBoundingClientRect().width)/2);
  if(tool==='erase'){[m,f,pin].forEach(c=>{const q=c.getContext('2d')!;q.save();q.globalCompositeOperation='destination-out';q.beginPath();q.arc(x,y,radius,0,Math.PI*2);q.fill();q.restore();});}
  else if(tool==='freeze'){const q=f.getContext('2d')!;q.fillStyle='rgba(255,255,255,1)';q.beginPath();q.arc(x,y,radius,0,Math.PI*2);q.fill();}
  else if(tool==='pin'){const q=pin.getContext('2d')!;q.fillStyle='rgba(255,255,255,1)';q.beginPath();q.arc(x,y,Math.max(6,radius*.35),0,Math.PI*2);q.fill();}
  else{const q=m.getContext('2d')!;const r=Math.round((dx*.5+.5)*255),g=Math.round((dy*.5+.5)*255);const grad=q.createRadialGradient(x,y,Math.max(1,radius*.08),x,y,radius);grad.addColorStop(0,'rgba('+r+','+g+',255,1)');grad.addColorStop(.72,'rgba('+r+','+g+',255,.9)');grad.addColorStop(1,'rgba('+r+','+g+',255,0)');q.fillStyle=grad;q.beginPath();q.arc(x,y,radius,0,Math.PI*2);q.fill();}
  drawOverlay();
 };
 const down=(e:ReactPointerEvent<HTMLCanvasElement>)=>{
  if(!ready)return;e.preventDefault();e.stopPropagation();
  try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}
  if(e.pointerType==='touch'){
   activePointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(activePointers.current.size>=2){
    drawing.current=false;last.current=null;
    const pts=[...activePointers.current.values()],a=pts[0],b=pts[1],wrap=e.currentTarget.parentElement?.parentElement as HTMLDivElement|null;
    gesture.current={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),midX:(a.x+b.x)/2,midY:(a.y+b.y)/2,left:wrap?.scrollLeft??0,top:wrap?.scrollTop??0,zoom};
    return;
   }
  }
  save();drawing.current=true;last.current=position(e);if(tool==='motion'){arrowStart.current=last.current;arrowEnd.current=last.current;activePath.current=[last.current];drawOverlay();return;}if(tool==='area'){stamp(last.current.x,last.current.y,lastDirection.current.x,lastDirection.current.y);return;}stamp(last.current.x,last.current.y,0,-1);
 };
 const move=(e:ReactPointerEvent<HTMLCanvasElement>)=>{
  if(e.pointerType==='touch'&&activePointers.current.has(e.pointerId)){
   activePointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(activePointers.current.size>=2&&gesture.current){
    e.preventDefault();const pts=[...activePointers.current.values()],a=pts[0],b=pts[1],g=gesture.current,wrap=e.currentTarget.parentElement?.parentElement as HTMLDivElement|null;
    const distance=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),midX=(a.x+b.x)/2,midY=(a.y+b.y)/2;
    const nextZoom=Math.max(.65,Math.min(4,g.zoom*distance/g.distance));setZoom(nextZoom);
    if(wrap){wrap.scrollLeft=g.left-(midX-g.midX);wrap.scrollTop=g.top-(midY-g.midY);}
    return;
   }
  }
  if(!drawing.current)return;e.preventDefault();const p=position(e);if(tool==='area'){const a=last.current??p,dx=p.x-a.x,dy=p.y-a.y,len=Math.hypot(dx,dy),steps=Math.max(1,Math.ceil(len/Math.max(1,brush*.2)));for(let i=1;i<=steps;i++){const t=i/steps;stamp(a.x+dx*t,a.y+dy*t,lastDirection.current.x,lastDirection.current.y);}last.current=p;return;}if(tool==='motion'){const a=activePath.current[activePath.current.length-1]??p;if(Math.hypot(p.x-a.x,p.y-a.y)>Math.max(2,brush*.08))activePath.current.push(p);arrowEnd.current=p;drawOverlay();return;}const a=last.current??p,dx=p.x-a.x,dy=p.y-a.y,len=Math.hypot(dx,dy),steps=Math.max(1,Math.ceil(len/Math.max(1,brush*.045)));
  for(let i=1;i<=steps;i++){const t=i/steps;stamp(a.x+dx*t,a.y+dy*t,len?dx/len:0,len?dy/len:-1);}last.current=p;
 };
 const end=(e?:ReactPointerEvent<HTMLCanvasElement>)=>{
  if(e&&e.pointerType==='touch'){activePointers.current.delete(e.pointerId);if(activePointers.current.size<2)gesture.current=null;}
  if(!drawing.current)return;drawing.current=false;last.current=null;
  if(tool==='motion'&&activePath.current.length>1){const path=activePath.current,c=motionRef.current!,q=c.getContext('2d')!,r=Math.max(2,brush/2);q.save();q.lineWidth=r*2;q.lineCap='round';q.lineJoin='round';for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.5)continue;const vx=dx/len,vy=dy/len,red=Math.round((vx*.5+.5)*255),green=Math.round((vy*.5+.5)*255);q.strokeStyle='rgba('+red+','+green+',255,1)';q.beginPath();q.moveTo(a.x,a.y);q.lineTo(b.x,b.y);q.stroke();}q.restore();savedPaths.current.push(path.map(p=>({...p})));const a=path[path.length-2],b=path[path.length-1],len=Math.hypot(b.x-a.x,b.y-a.y)||1;lastDirection.current={x:(b.x-a.x)/len,y:(b.y-a.y)/len};}activePath.current=[];arrowStart.current=null;arrowEnd.current=null;drawOverlay();
  if(e){try{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}catch{}}
  setHint('Motion path saved. Select Area and paint the region that should move.');
 };
 const undo=()=>{const s=history.current.pop();if(!s)return;const restore=(url:string,c:HTMLCanvasElement|null)=>{if(!c)return;const im=new Image();im.onload=()=>c.getContext('2d')?.drawImage(im,0,0,c.width,c.height);im.src=url;};restore(s.motion,motionRef.current);restore(s.freeze,freezeRef.current);restore(s.pin,pinRef.current);savedPaths.current=s.paths??[];setUndoCount(history.current.length);drawOverlay();};
 const clear=()=>{if(!ready)return;save();[motionRef.current,freezeRef.current,pinRef.current].forEach(c=>c?.getContext('2d')?.clearRect(0,0,c.width,c.height));savedPaths.current=[];activePath.current=[];drawOverlay();setHint('Paint maps cleared.');};
 const renderFrame=(time:number)=>{
  const image=imageRef.current,m=motionRef.current,f=freezeRef.current,out=previewRef.current;if(!image||!m||!f||!out)return;
  const w=image.naturalWidth,h=image.naturalHeight,scale=Math.min(1,Math.sqrt(360000/(w*h))),sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale));
  const src=document.createElement('canvas');src.width=sw;src.height=sh;const sc=src.getContext('2d',{willReadFrequently:true})!;sc.drawImage(image,0,0,sw,sh);
  const base=sc.getImageData(0,0,sw,sh),mc=document.createElement('canvas');mc.width=sw;mc.height=sh;const mx=mc.getContext('2d',{willReadFrequently:true})!;mx.drawImage(m,0,0,sw,sh);const map=mx.getImageData(0,0,sw,sh).data;
  const fc=document.createElement('canvas');fc.width=sw;fc.height=sh;const fx=fc.getContext('2d',{willReadFrequently:true})!;fx.drawImage(f,0,0,sw,sh);const frozen=fx.getImageData(0,0,sw,sh).data;const pc=document.createElement('canvas');pc.width=sw;pc.height=sh;const px=pc.getContext('2d',{willReadFrequently:true})!;px.drawImage(pinRef.current!,0,0,sw,sh);const pinned=px.getImageData(0,0,sw,sh).data;
  const result=new ImageData(sw,sh),t=time/1000,phase=((t*speed)%Math.max(.1,motionDuration))/Math.max(.1,motionDuration),osc=mode==='boomerang'?Math.sin(phase*Math.PI):Math.sin(phase*Math.PI*2),amp=strength*60*scale*(motionLength/50);
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const i=(y*sw+x)*4,paint=map[i+2]/255,locked=Math.max(frozen[i+3]/255,pinned[i+3]/255),dx=map[i]/127.5-1,dy=map[i+1]/127.5-1,wave=osc,shift=paint*(1-locked)*wave*amp,px=Math.max(0,Math.min(sw-1,Math.round(x-dx*shift))),py=Math.max(0,Math.min(sh-1,Math.round(y-dy*shift))),p=(py*sw+px)*4;result.data[i]=base.data[p];result.data[i+1]=base.data[p+1];result.data[i+2]=base.data[p+2];result.data[i+3]=base.data[p+3];}
  sc.putImageData(result,0,0);const ctx=out.getContext('2d');if(ctx){ctx.clearRect(0,0,w,h);ctx.drawImage(src,0,0,w,h);}
 };
 useEffect(()=>{if(!ready||!playing)return;lastFrame.current=0;let active=true;const tick=(time:number)=>{if(!active)return;if(time-lastFrame.current>45){renderFrame(time);lastFrame.current=time;}raf.current=requestAnimationFrame(tick);};raf.current=requestAnimationFrame(tick);return()=>{active=false;cancelAnimationFrame(raf.current);};},[ready,playing,speed,strength,motionDuration,motionLength,mode]);
 useEffect(()=>{drawOverlay();},[ready,tool,playing]);
 const apply=()=>{if(!ready)return;onApply(motionRef.current!.toDataURL('image/png'),freezeRef.current!.toDataURL('image/png'),pinRef.current!.toDataURL('image/png'),speed,strength,mode,motionDuration,motionLength);};
 const togglePreview=()=>{if(playing){setPlaying(false);setHint('Preview stopped. Your painted maps are preserved.');}else{setPlaying(true);setHint('Preview is running. Stop it to continue painting.');}};
 return <div className="mask-overlay motion-overlay" role="dialog" aria-modal="true" aria-label="Motion Adder"><section className="mask-dialog motion-dialog motion-rebuild">
  <header className="mask-header"><div><span className="eyebrow">PARALLAX · LAYER MOTION</span><strong>Motion Adder <small>{name}</small></strong></div><button type="button" className="mask-close" onClick={onClose} aria-label="Close"><X size={19}/></button></header>
  <div className="motion-status">{hint}</div>
  <div className="motion-view-row"><span>Pinch with two fingers to zoom and pan</span><button type="button" onClick={()=>{setZoom(1);const wrap=inputRef.current?.parentElement?.parentElement as HTMLDivElement|null;if(wrap){wrap.scrollLeft=0;wrap.scrollTop=0;}setHint('Canvas fitted to view.');}}><Maximize2 size={14}/> Fit</button></div>
  <div className="motion-canvas-wrap"><div className="motion-canvas-stack" style={{width:(zoom*100)+'%'}}>
   {!ready&&<div className="motion-loading">Loading original image…</div>}
   <img className="motion-source-image" src={src} draggable={false} alt="Layer being edited"/>
   <canvas ref={previewRef} className="motion-preview-canvas"/>
   <canvas ref={overlayRef} className="motion-overlay-canvas"/>
   <canvas ref={motionRef} className="motion-hidden-map"/><canvas ref={freezeRef} className="motion-hidden-map"/><canvas ref={pinRef} className="motion-hidden-map"/>
   <canvas className="motion-input-canvas" ref={inputRef} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={()=>{drawing.current=false;last.current=null;}}/>
  </div></div>
  <div className="motion-tool-row"><button type="button" className={tool==='motion'?'active':''} onClick={()=>{setPlaying(false);setTool('motion');setHint('Draw a curved path to set movement direction. Then select Area and paint the part that should move.');}}><ArrowUpRight size={16}/> Motion</button><button type="button" className={tool==='area'?'active':''} onClick={()=>{setPlaying(false);setTool('area');setHint('Paint over the object or region that should move along your drawn path.');}}><ArrowUpRight size={15}/> Area</button><button type="button" className={tool==='freeze'?'active':''} onClick={()=>{setPlaying(false);setTool('freeze');setHint('Paint areas that should remain still.');}}><Lock size={15}/> Freeze</button><button type="button" className={tool==='pin'?'active':''} onClick={()=>{setPlaying(false);setTool('pin');setHint('Tap or paint a pin point to anchor this area in place.');}}><Pin size={15}/> Pin</button><button type="button" className={tool==='erase'?'active':''} onClick={()=>{setPlaying(false);setTool('erase');setHint('Drag to erase motion and freeze maps.');}}><Eraser size={15}/> Erase</button><button type="button" onClick={undo} disabled={!undoCount}><Undo2 size={15}/> Undo</button><button type="button" onClick={clear} disabled={!ready}><RotateCcw size={15}/> Clear</button></div>
  <label className="motion-slider">Brush size <b>{brush}px</b><input type="range" min="8" max="220" step="2" value={brush} onChange={e=>setBrush(+e.target.value)}/></label>
  <div className="motion-mode-row"><label>Motion mode<select value={mode} onChange={e=>setMode(e.target.value as 'boomerang'|'infinite')}><option value="infinite">Infinite Loop</option><option value="boomerang">Boomerang</option></select></label><label>Duration <b>{motionDuration.toFixed(1)}s</b><input type="range" min="1" max="60" step="1" value={motionDuration} onChange={e=>setMotionDuration(+e.target.value)}/></label></div><label className="motion-slider">Arrow length <b>{motionLength}%</b><input type="range" min="5" max="200" step="5" value={motionLength} onChange={e=>setMotionLength(+e.target.value)}/></label><div className="motion-slider-grid"><label className="motion-slider">Speed <b>{speed.toFixed(1)}×</b><input type="range" min=".2" max="3" step=".1" value={speed} onChange={e=>setSpeed(+e.target.value)}/></label><label className="motion-slider">Strength <b>{Math.round(strength*100)}%</b><input type="range" min=".05" max="1.5" step=".05" value={strength} onChange={e=>setStrength(+e.target.value)}/></label></div>
  <footer className="mask-footer"><button type="button" className="motion-preview-btn" onClick={togglePreview} disabled={!ready}>{playing?<Pause size={15}/>:<Play size={15}/>} {playing?'Stop preview':'Preview motion'}</button><button type="button" className="mask-apply" disabled={!ready} onClick={apply}><Check size={16}/> Apply motion</button></footer>
 </section></div>;
}
