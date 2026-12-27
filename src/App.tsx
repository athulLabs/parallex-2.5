import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
// FFmpeg is loaded from the import map at runtime; no package install or bundling required.
import MaskEditor from './MaskEditor';
import MotionStudio from './MotionStudio';
import Library from './Library';
import {
  Upload, Layers3, Image as ImageIcon, Move3D, SlidersHorizontal, Eye, EyeOff,
  Lock, Unlock, Trash2, Copy, Plus, Play, Undo2, Redo2, Maximize2, Download, FolderOpen,
  ZoomIn, ZoomOut, RotateCcw, Film, Settings2, Scan, Pause, CircleDot, SkipBack, Camera, KeyRound, Sparkles, ListMusic
, Waves, Wind, ArrowUpRight} from 'lucide-react';

type Transform = { x:number; y:number; z:number; scale:number; scaleX?:number; scaleY?:number; scaleZ?:number; rotation:number; opacity:number };
type CameraTransform = { x:number; y:number; zoom:number; z:number; roll:number; yaw?:number; pitch?:number; dollyZoom?:number };
type Keyframe = { id:string; time:number; layers:Record<string,Transform>; camera:CameraTransform };
type EnvironmentPreset = 'divine'|'sunset'|'night'|'storm'|'temple'|'cosmic';
type EnvironmentSettings = { preset: EnvironmentPreset; intensity:number; horizon:number; stars:boolean; fabric:boolean; fabricScale:number; fabricOpacity:number; fabricGlow:number; };
type LayerFx = { filter:string; filterAmount:number; brightness:number; contrast:number; saturation:number; warmth:number; glow:number; blur:number; grain:number; vignette:number; glitch:number; rgbSplit:number; };
const DEFAULT_LAYER_FX:LayerFx={filter:'none',filterAmount:1,brightness:1,contrast:1,saturation:1,warmth:0,glow:0,blur:0,grain:0,vignette:0,glitch:0,rgbSplit:0};
type Layer = {
  id: string; name: string; url: string; fileName: string;
  x: number; y: number; z: number; scale: number; scaleX?: number; scaleY?: number; scaleZ?: number; rotation: number;
  visible: boolean; locked: boolean; opacity: number; width: number; height: number; isVideo?: boolean;
  motionX?: number; motionY?: number; motionRotation?: number; motionSpeed?: number; motionMap?: string; freezeMap?: string; motionFieldSpeed?: number; motionStrength?: number; slot?: number;
  textContent?: string; textFont?: string; textSize?: number; textColor?: string; textBold?: boolean; textItalic?: boolean; textAlign?: 'left'|'center'|'right'; textStroke?: string; textStrokeWidth?: number; textLetterSpacing?: number; textLineSpacing?: number; textShadowColor?: string; textShadowBlur?: number; textShadowY?: number; textBackground?: string; textBackgroundOpacity?: number; textBackgroundPadding?: number; textBackgroundRadius?: number; textVerticalAlign?: 'top'|'middle'|'bottom'; textUppercase?: boolean; lyricStart?:number; lyricDuration?:number; lyricIn?:string; lyricOut?:string; loopAxis?:'none'|'horizontal'|'vertical'|'spin'; loopSpeed?:number; loopBrightness?:number; loopGlow?:number; loopOpacity?:number; fx?:LayerFx;
};
const uid = () => Math.random().toString(36).slice(2, 10);
const lyricAlpha=(layer:Layer,time:number)=>{if(layer.lyricStart===undefined)return 1;const local=time-layer.lyricStart,d=Math.max(.1,layer.lyricDuration??3),edge=Math.min(.55,d*.3);let alpha=1;if(layer.lyricIn==='Fade')alpha=Math.min(alpha,Math.max(0,local/edge));if(layer.lyricOut==='Fade')alpha=Math.min(alpha,Math.max(0,(d-local)/edge));return Math.max(0,Math.min(1,alpha));};

let ffmpegRuntimePromise: Promise<{ffmpeg:any;fetchFile:(input:Blob)=>Promise<Uint8Array>}> | null = null;
const loadFFmpegRuntime = () => {
  if (!ffmpegRuntimePromise) {
    ffmpegRuntimePromise = (async () => {
      const ffmpegModuleId = '@ffmpeg/ffmpeg';
      const utilModuleId = '@ffmpeg/util';
      const [{ FFmpeg }, { fetchFile, toBlobURL }] = await Promise.all([
        import(/* @vite-ignore */ ffmpegModuleId),
        import(/* @vite-ignore */ utilModuleId)
      ]);
      const ffmpeg = new FFmpeg();
      const coreBase = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd';
      const workerURL = await toBlobURL('https://unpkg.com/@ffmpeg/ffmpeg@0.12.15/dist/esm/worker.js', 'text/javascript');
      await ffmpeg.load({
        coreURL: await toBlobURL(coreBase + '/ffmpeg-core.js', 'text/javascript'),
        wasmURL: await toBlobURL(coreBase + '/ffmpeg-core.wasm', 'application/wasm'),
        workerURL
      });
      return { ffmpeg, fetchFile };
    })().catch(error => {
      ffmpegRuntimePromise = null;
      throw error;
    });
  }
  return ffmpegRuntimePromise;
};

const renderTextArtwork = (
  text:string,font:string,size:number,color:string,bold:boolean,italic:boolean,
  align:'left'|'center'|'right',stroke:string,strokeWidth:number,
  options:{letterSpacing?:number;lineSpacing?:number;shadowColor?:string;shadowBlur?:number;shadowY?:number;background?:string;backgroundOpacity?:number;backgroundPadding?:number;backgroundRadius?:number;verticalAlign?:'top'|'middle'|'bottom';uppercase?:boolean}={}
) => {
  const canvas=document.createElement('canvas'); canvas.width=2400; canvas.height=1468;
  const ctx=canvas.getContext('2d')!;
  ctx.scale(4/3,4/3);
  ctx.clearRect(0,0,1800,1100);
  const tracking=options.letterSpacing??0, lineGap=options.lineSpacing??1.18;
  const content=(options.uppercase?text.toLocaleUpperCase():text).replace(/\r/g,'');
  const maxWidth=1600, fontSize=size*2;
  ctx.font=`${italic?'italic ':''}${bold?'700 ':'400 '}${fontSize}px "${font}", sans-serif`;
  ctx.textBaseline='middle'; ctx.textAlign='left'; ctx.lineJoin='round';
  const measure=(value:string)=>{if(!tracking)return ctx.measureText(value).width;return [...value].reduce((sum,char)=>sum+ctx.measureText(char).width,0)+Math.max(0,[...value].length-1)*tracking*2;};
  const wrap=(value:string)=>{
    const words=value.split(/\s+/);const result:string[]=[];let line='';
    words.forEach(word=>{const candidate=line?line+' '+word:word;if(line&&measure(candidate)>maxWidth){result.push(line);line=word;}else line=candidate;});
    result.push(line);return result;
  };
  const lines=content.split('\n').flatMap(line=>wrap(line));
  const lineHeight=fontSize*lineGap, totalHeight=Math.max(lineHeight,lines.length*lineHeight);
  const widths=lines.map(measure), widest=Math.max(0,...widths);
  const x=align==='left'?100:align==='right'?1700:900;
  const top=options.verticalAlign==='top'?100:options.verticalAlign==='bottom'?1000-totalHeight:550-totalHeight/2;
  const yPositions=lines.map((_,i)=>top+lineHeight/2+i*lineHeight);
  const lefts=lines.map((_,i)=>align==='left'?x:align==='right'?x-widths[i]:x-widths[i]/2);
  if(options.background&&options.backgroundOpacity){
    const pad=(options.backgroundPadding??28)*2;
    const left=Math.max(24,Math.min(...lefts)-pad), right=Math.min(1776,Math.max(...lefts.map((v,i)=>v+widths[i]))+pad);
    const topBox=Math.max(24,top-pad), bottomBox=Math.min(1076,top+totalHeight+pad);
    ctx.save();ctx.globalAlpha=Math.max(0,Math.min(1,options.backgroundOpacity));ctx.fillStyle=options.background;
    const radius=Math.max(0,(options.backgroundRadius??18)*2);
    ctx.beginPath();if(typeof ctx.roundRect==='function')ctx.roundRect(left,topBox,right-left,bottomBox-topBox,radius);else ctx.rect(left,topBox,right-left,bottomBox-topBox);
    ctx.fill();ctx.restore();
  }
  ctx.save();
  ctx.shadowColor=options.shadowColor??'#000000';ctx.shadowBlur=(options.shadowBlur??0)*2;ctx.shadowOffsetY=(options.shadowY??0)*2;
  const drawTracked=(line:string,atX:number,atY:number,paint:(x:number)=>void)=>{
    if(!tracking){paint(atX);return;}
    let cursor=atX;for(const char of [...line]){paint(cursor);cursor+=ctx.measureText(char).width+tracking*2;}
  };
  lines.forEach((line,index)=>{
    const atX=lefts[index],atY=yPositions[index];
    if(stroke&&strokeWidth>0){ctx.strokeStyle=stroke;ctx.lineWidth=strokeWidth*2;if(!tracking)ctx.strokeText(line,atX,atY,maxWidth);else{let cursor=atX;for(const char of [...line]){ctx.strokeText(char,cursor,atY);cursor+=ctx.measureText(char).width+tracking*2;}}}
    ctx.fillStyle=color;
    if(!tracking)ctx.fillText(line,atX,atY,maxWidth);
    else {let cursor=atX;for(const char of [...line]){ctx.fillText(char,cursor,atY);cursor+=ctx.measureText(char).width+tracking*2;}}
  });
  ctx.restore();
  return canvas.toDataURL('image/png');
};
const BOARD_H = 7.2;
const ASPECT_RATIOS:Record<string,number> = {'9:16':9/16,'16:9':16/9,'1:1':1,'4:5':4/5,'3:4':3/4};

type EditorSnapshot = { layers:Layer[]; selectedId:string|null; projectName:string; duration:number; keyframes:Keyframe[]; cameraTransform:CameraTransform; aspectRatio:string };
const AUTOSAVE_DB='parallax-editor-recovery';
const AUTOSAVE_STORE='projects';
const openAutosaveDb=():Promise<IDBDatabase>=>new Promise((resolve,reject)=>{
  const request=indexedDB.open(AUTOSAVE_DB,1);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(AUTOSAVE_STORE))db.createObjectStore(AUTOSAVE_STORE);};
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});
const persistRecovery=async(snapshot:EditorSnapshot)=>{
  const layers=await Promise.all(snapshot.layers.map(async layer=>{const response=await fetch(layer.url);const blob=await response.blob();return {...layer,blob};}));
  const db=await openAutosaveDb();
  await new Promise<void>((resolve,reject)=>{const tx=db.transaction(AUTOSAVE_STORE,'readwrite');tx.objectStore(AUTOSAVE_STORE).put({...snapshot,layers},'latest');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});
  db.close();
};
const readRecovery=async():Promise<any|null>=>{
  const db=await openAutosaveDb();
  const value=await new Promise<any>((resolve,reject)=>{const tx=db.transaction(AUTOSAVE_STORE,'readonly');const req=tx.objectStore(AUTOSAVE_STORE).get('latest');req.onsuccess=()=>resolve(req.result??null);req.onerror=()=>reject(req.error);});
  db.close();return value;
};
const clearRecovery=async()=>{const db=await openAutosaveDb();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(AUTOSAVE_STORE,'readwrite');tx.objectStore(AUTOSAVE_STORE).delete('latest');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});db.close();};

function Viewport({ layers, selectedId, onSelect, onMove, onMoveEnd, onCameraZoom, onCameraPan, onCameraReset, cameraTransform, aspectRatio, playing, playhead, windStrength, windDirection, atmosphere, environment, cameraFx, depthOfField, dofAperture, dofAutoFocus, dofFocusDistance }: {
  layers: Layer[]; selectedId: string | null; onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void; onMoveEnd: () => void; onCameraZoom:(zoom:number)=>void; onCameraPan:(patch:Partial<CameraTransform>)=>void; onCameraReset:()=>void; cameraTransform: CameraTransform; aspectRatio:string; playing: boolean; playhead:number; windStrength: number; windDirection: number; atmosphere: {clouds:boolean;mist:boolean;dust:boolean;intensity:number}; environment: EnvironmentSettings; cameraFx: {dolly:boolean;dollyAmount:number;shake:boolean;shakeIntensity:number;focus:boolean;focusZ:number;focusBlur:number}; depthOfField:boolean; dofAperture:number; dofAutoFocus:boolean; dofFocusDistance:number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const outputFrameRef = useRef<HTMLDivElement>(null);
  const boardW=BOARD_H*(ASPECT_RATIOS[aspectRatio]??(9/16));
  const fitDistance=useRef(24);
  const cameraSettingsRef=useRef(cameraTransform); cameraSettingsRef.current=cameraTransform;
  const cameraFxRef=useRef(cameraFx); cameraFxRef.current=cameraFx;
  const applyCameraFraming = (camera:THREE.PerspectiveCamera, framing:CameraTransform) => {
    camera.fov=20.4;camera.updateProjectionMatrix();
    const roll=THREE.MathUtils.degToRad(framing.roll??0);
    const cos=Math.abs(Math.cos(roll)), sin=Math.abs(Math.sin(roll));
    // Fit the rotated composition bounds, not the unrotated board.
    const rotatedWidth=boardW*cos+BOARD_H*sin;
    const rotatedHeight=BOARD_H*cos+boardW*sin;
    const verticalFov=THREE.MathUtils.degToRad(camera.fov);
    // Fit the complete composition inside the *current viewport* in both axes.
    // The extra safety margin prevents edge clipping after mobile resize/orientation changes.
    const safeAspect=Math.max(.01,camera.aspect);
    const fit=Math.max(rotatedHeight,rotatedWidth/safeAspect)*0.94/(2*Math.tan(verticalFov/2));
    fitDistance.current=fit;
    const distance=fit*((framing.z??20)/20)/Math.max(.1,framing.zoom);
    // Orbit around the composition target. Yaw rotates horizontally; pitch tilts vertically.
    const yaw=THREE.MathUtils.degToRad(framing.yaw??0);
    const pitch=THREE.MathUtils.degToRad(THREE.MathUtils.clamp(framing.pitch??0,-80,80));
    const target=new THREE.Vector3(framing.x,framing.y,0);
    const spherical=new THREE.Spherical(Math.max(.5,distance),Math.PI/2-pitch,yaw);
    camera.position.setFromSpherical(spherical).add(target);
    camera.up.set(0,1,0);
    camera.lookAt(target);
    camera.rotateZ(roll);
    if(framing.dollyZoom!==undefined){
      const z=THREE.MathUtils.clamp(framing.dollyZoom,5,30);
      const subjectZ=0;
      const dist=Math.max(0.001,Math.abs(z-subjectZ));
      camera.position.z=z;
      camera.fov=2*Math.atan((9/Math.max(.01,camera.aspect))/(2*dist))*180/Math.PI;
    }
    camera.updateProjectionMatrix();
  };
  const applyCameraEffects=(camera:THREE.PerspectiveCamera,time:number,fx:typeof cameraFx,framing:CameraTransform=cameraSettingsRef.current)=>{
    const baseFov=20.4;
    if(fx.dolly){const factor=THREE.MathUtils.clamp(fx.dollyAmount,.5,2);const target=new THREE.Vector3(framing.x,framing.y,0);const offset=camera.position.clone().sub(target);offset.multiplyScalar(factor);camera.position.copy(target.add(offset));camera.fov=2*Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov/2))*factor)*180/Math.PI;camera.updateProjectionMatrix();}
    else {camera.fov=baseFov;camera.updateProjectionMatrix();}
    if(fx.shake&&fx.shakeIntensity>0){const seed=time*31.7;camera.position.x+=Math.sin(seed*2.13)*fx.shakeIntensity*.08;camera.position.y+=Math.cos(seed*1.71)*fx.shakeIntensity*.08;}
    layersRef.current.forEach(layer=>{const uniforms=meshes.current.get(layer.id)?.userData.fxUniforms;if(uniforms?.uFxBlur){const base=layer.fx?.blur??0;const pull=fx.focus?Math.min(1,Math.abs(layer.z-fx.focusZ)/8)*fx.focusBlur:0;uniforms.uFxBlur.value=Math.max(base,pull);}});
  };
  const sceneRef = useRef<THREE.Scene | null>(null);
  const previewRendererRef = useRef<any>(null);
  const workRendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const maybeUpgradePreviewRef = useRef<(() => Promise<void>) | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const depthOfFieldRef=useRef(depthOfField); depthOfFieldRef.current=depthOfField;
  const dofApertureRef=useRef(dofAperture); dofApertureRef.current=dofAperture;
  const dofAutoFocusRef=useRef(dofAutoFocus); dofAutoFocusRef.current=dofAutoFocus;
  const dofFocusDistanceRef=useRef(dofFocusDistance); dofFocusDistanceRef.current=dofFocusDistance;
  const meshes = useRef(new Map<string, THREE.Mesh>());
  const drag = useRef<{kind:'layer';id:string;startX:number;startY:number;originX:number;originY:number;planeZ:number;moved:boolean}|{kind:'pan';startClientX:number;startClientY:number;originX:number;originY:number;moved:boolean}|null>(null);
  const activePointers = useRef(new Map<number,{x:number;y:number}>());
  const pinchStart = useRef<{distance:number;zoom:number}|null>(null);
  const layersRef = useRef(layers);
  const moveRef = useRef(onMove);
  const playingRef = useRef(playing);
  const playheadRef = useRef(playhead);
  const windRef = useRef({strength:windStrength,direction:windDirection});
  const atmosphereRef = useRef(atmosphere);
  useEffect(() => { atmosphereRef.current=atmosphere; }, [atmosphere]);
  useEffect(() => { windRef.current={strength:windStrength,direction:windDirection}; }, [windStrength,windDirection]);
  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { playheadRef.current = playhead; }, [playhead]);
  useEffect(() => { layersRef.current = layers; }, [layers]);
  useEffect(() => { moveRef.current = onMove; }, [onMove]);

  useEffect(() => {
    if (!host.current) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0e1018');
    const skyCanvas=document.createElement('canvas'); skyCanvas.width=512; skyCanvas.height=1024;
    const skyContext=skyCanvas.getContext('2d')!;
    const skyTexture=new THREE.CanvasTexture(skyCanvas); skyTexture.colorSpace=THREE.SRGBColorSpace;
    const skyMaterial=new THREE.MeshBasicMaterial({map:skyTexture,depthWrite:false,side:THREE.DoubleSide});
    const skyMesh=new THREE.Mesh(new THREE.PlaneGeometry(100,100),skyMaterial); skyMesh.position.set(0,0,-12); scene.add(skyMesh);
    const starPositions=new Float32Array(420*3); for(let i=0;i<420;i++){starPositions[i*3]=(Math.random()-.5)*80;starPositions[i*3+1]=(Math.random()-.5)*90;starPositions[i*3+2]=-11.8;}
    const starGeometry=new THREE.BufferGeometry(); starGeometry.setAttribute('position',new THREE.BufferAttribute(starPositions,3));
    const starMaterial=new THREE.PointsMaterial({color:0xe8e5ff,size:.075,transparent:true,opacity:.75,depthWrite:false});
    const stars=new THREE.Points(starGeometry,starMaterial); stars.name='environment-stars'; scene.add(stars);
    const camera = new THREE.PerspectiveCamera(20.4, 1, 0.1, 100);
    camera.position.set(0, 0, 20);
    camera.lookAt(0, 0, 0);
    // Mobile browsers can lose the entire WebGL context when aspect-ratio changes
    // recreate both renderers. Keep GPU memory and context pressure low on phones.
    const isMobileViewport = window.matchMedia('(max-width: 768px)').matches ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const workCanvas = document.createElement('canvas');
    const workRenderer = new THREE.WebGLRenderer({ canvas: workCanvas, antialias: !isMobileViewport, preserveDrawingBuffer: true, alpha: true, powerPreference: isMobileViewport ? 'low-power' : 'high-performance' });
    workRenderer.setPixelRatio(1);
    workRenderer.outputColorSpace = THREE.SRGBColorSpace;
    workRenderer.toneMapping = THREE.NoToneMapping;
    workRenderer.setClearColor(0x0e1018, 1);

    let visibleCanvas = document.createElement('canvas');
    visibleCanvas.style.touchAction = 'none';
    visibleCanvas.className = 'parallax-preview-canvas';
    host.current.appendChild(visibleCanvas);
    const createWebGLPreview = (canvas: HTMLCanvasElement) => {
      const instance = new THREE.WebGLRenderer({ canvas, antialias: !isMobileViewport, alpha: true, powerPreference: isMobileViewport ? 'low-power' : 'high-performance' });
      instance.setPixelRatio(isMobileViewport ? 1.25 : Math.min(Math.max(window.devicePixelRatio || 1, 2), 3));
      instance.outputColorSpace = THREE.SRGBColorSpace;
      instance.toneMapping = THREE.NoToneMapping;
      instance.setClearColor(0x0e1018, 1);
      canvas.style.touchAction = 'none';
      canvas.className = 'parallax-preview-canvas';
      return instance;
    };
    let previewRenderer: any = createWebGLPreview(visibleCanvas);
    let usingWebGPUPreview = false;
    let rendererDisposed = false;
    const installPreviewCanvas = (canvas: HTMLCanvasElement) => {
      const parent = host.current;
      if (parent && visibleCanvas.parentNode === parent) parent.replaceChild(canvas, visibleCanvas);
      else parent?.appendChild(canvas);
      visibleCanvas = canvas;
      visibleCanvas.style.touchAction = 'none';
      visibleCanvas.className = 'parallax-preview-canvas';
    };
    const sceneUsesCustomGLSL = () => {
      const motionAdderEnabled = layersRef.current.some(layer => !!layer.motionMap);
      let customGLSL = false;
      scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        if (materials.some(material => material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile)) customGLSL = true;
      });
      return motionAdderEnabled || customGLSL;
    };
    const logRendererState = () => console.log(`Preview: ${usingWebGPUPreview ? 'WebGPU' : 'WebGL'} | Work: WebGL | GLSL: ${sceneUsesCustomGLSL() ? 'on' : 'off'}`);
    const fallbackPreviewToWebGL = () => {
      if (rendererDisposed || !usingWebGPUPreview) return;
      const nextCanvas = document.createElement('canvas');
      const nextRenderer = createWebGLPreview(nextCanvas);
      const width = Math.max(1, host.current?.clientWidth ?? 1);
      const height = Math.max(1, host.current?.clientHeight ?? 1);
      nextRenderer.setSize(width, height);
      previewRenderer.dispose();
      installPreviewCanvas(nextCanvas);
      previewRenderer = nextRenderer;
      previewRendererRef.current = previewRenderer;
      usingWebGPUPreview = false;
      logRendererState();
    };
    const maybeUpgradePreview = async () => {
      if (rendererDisposed) return;
      if (sceneUsesCustomGLSL()) {
        fallbackPreviewToWebGL();
        logRendererState();
        return;
      }
      // Avoid WebGPU renderer swaps on phones: a swap during resize can trigger
      // Android browser GPU-context loss and blank the full React page.
      if (usingWebGPUPreview || !(navigator as any).gpu || isMobileViewport) {
        logRendererState();
        return;
      }
      try {
        if (rendererDisposed || sceneUsesCustomGLSL()) return;
        const nextCanvas = document.createElement('canvas');
        nextCanvas.style.touchAction = 'none';
        nextCanvas.className = 'parallax-preview-canvas';
        const nextRenderer = new WebGPURenderer({ canvas: nextCanvas, antialias: true, alpha: true });
        await nextRenderer.init();
        if (rendererDisposed || sceneUsesCustomGLSL()) {
          nextRenderer.dispose();
          return;
        }
        const width = Math.max(1, host.current?.clientWidth ?? 1);
        const height = Math.max(1, host.current?.clientHeight ?? 1);
        nextRenderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 2), 3));
        nextRenderer.setSize(width, height);
        nextRenderer.outputColorSpace = THREE.SRGBColorSpace;
        nextRenderer.toneMapping = THREE.NoToneMapping;
        previewRenderer.dispose();
        installPreviewCanvas(nextCanvas);
        previewRenderer = nextRenderer;
        previewRendererRef.current = previewRenderer;
        usingWebGPUPreview = true;
        logRendererState();
      } catch (error) {
        console.warn('WebGPU preview unavailable; keeping WebGL preview.', error);
        logRendererState();
      }
    };
    previewRendererRef.current = previewRenderer;
    workRendererRef.current = workRenderer;
    (window as any).__PARALLAX_WORK_CANVAS__ = workCanvas;
    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const makeAtmosphere = (count:number,color:number,size:number,opacity:number,spreadX:number,spreadY:number,z:number) => {
      const positions=new Float32Array(count*3), speeds=new Float32Array(count), phases=new Float32Array(count);
      for(let i=0;i<count;i++){
        positions[i*3]=(Math.random()-.5)*spreadX;
        positions[i*3+1]=(Math.random()-.5)*spreadY;
        positions[i*3+2]=z+(Math.random()-.5)*.25;
        speeds[i]=.12+Math.random()*.3; phases[i]=Math.random()*Math.PI*2;
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
      const material=new THREE.PointsMaterial({color,size,transparent:true,opacity,depthWrite:false,sizeAttenuation:true});
      const points=new THREE.Points(geometry,material); points.visible=false; scene.add(points);
      return {points,geometry,material,speeds,phases,count,spreadX,spreadY};
    };
    const cloudFx=makeAtmosphere(26,0x9ca8bc,.22,.12,boardW*1.5,BOARD_H*1.25,-.4);
    const mistFx=makeAtmosphere(115,0xc9d3df,.075,.22,boardW*1.35,BOARD_H*.45,.65);
    const dustFx=makeAtmosphere(100,0xf2d9a0,.025,.72,boardW*1.25,BOARD_H*1.2,1.2);

    // Camera-mounted composition overlay: it stays locked to the camera during pan, zoom, roll and resize.
    const board = new THREE.Group();
    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(boardW, BOARD_H)),
      new THREE.LineBasicMaterial({ color: 0x9b8bd0, transparent: true, opacity: 0.9, depthTest: false })
    );
    frame.position.z = -0.05; frame.renderOrder = 1000;
    board.add(frame);
    const guides = new THREE.Group();
    const guideMaterial = new THREE.LineDashedMaterial({ color: 0x62577f, dashSize: 0.08, gapSize: 0.08, transparent: true, opacity: 0.55, depthTest: false });
    const guideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-boardW/2, 0, -0.04), new THREE.Vector3(boardW/2, 0, -0.04),
      new THREE.Vector3(0, -BOARD_H/2, -0.04), new THREE.Vector3(0, BOARD_H/2, -0.04)
    ]);
    const guideLines = new THREE.LineSegments(guideGeo, guideMaterial);
    guideLines.computeLineDistances(); guideLines.renderOrder = 1000; guides.add(guideLines); board.add(guides);
    board.position.set(0,0,-2); camera.add(board);
    const resizeCompositionFrame = () => { const ratio=boardW/BOARD_H; const fit=Math.min(.97,.97*camera.aspect/ratio); board.scale.setScalar(fit); };
    resizeCompositionFrame();

    // True 3D surface grid: build connected X/Y grid lines over a rolling terrain mesh.
    // Alternating diagonals create triangular topology without the one-directional stripe look.
    const fabricGroup = new THREE.Group();
    fabricGroup.name='environment-geometric-fabric';
    const fabricWidth=boardW*3.8, fabricHeight=BOARD_H*3.1, fabricCols=58, fabricRows=48;
    const fabricVertex=(ix:number,iy:number)=>{
      const x=(ix/fabricCols-.5)*fabricWidth, y=(iy/fabricRows-.5)*fabricHeight;
      const broad=Math.sin(x*.34+y*.13)*.95+Math.cos(y*.39-x*.17)*.72;
      const rolling=Math.sin(x*.19)*Math.cos(y*.27)*.58+Math.cos((x+y)*.22)*.32;
      return new THREE.Vector3(x,y,broad+rolling);
    };
    const fabricLinePositions:number[]=[];
    const addFabricLine=(a:THREE.Vector3,b:THREE.Vector3)=>{fabricLinePositions.push(a.x,a.y,a.z,b.x,b.y,b.z);};
    const vertices=Array.from({length:fabricRows+1},(_,iy)=>Array.from({length:fabricCols+1},(_,ix)=>fabricVertex(ix,iy)));
    for(let iy=0;iy<=fabricRows;iy++) for(let ix=0;ix<=fabricCols;ix++){
      if(ix<fabricCols)addFabricLine(vertices[iy][ix],vertices[iy][ix+1]);
      if(iy<fabricRows)addFabricLine(vertices[iy][ix],vertices[iy+1][ix]);
      if(ix<fabricCols&&iy<fabricRows){
        if((ix+iy)%2===0)addFabricLine(vertices[iy][ix],vertices[iy+1][ix+1]);
        else addFabricLine(vertices[iy][ix+1],vertices[iy+1][ix]);
      }
    }
    const fabricGeometry=new THREE.BufferGeometry();
    fabricGeometry.setAttribute('position',new THREE.Float32BufferAttribute(fabricLinePositions,3));
    const fabricMaterial=new THREE.LineBasicMaterial({color:0x9b83ed,transparent:true,opacity:.42,depthWrite:false});
    const fabric=new THREE.LineSegments(fabricGeometry,fabricMaterial);
    fabricGroup.add(fabric);
    // A faint shaded surface gives the wire grid readable volume rather than a flat overlay.
    const surfacePositions:number[]=[];
    const surfaceIndices:number[]=[];
    for(let iy=0;iy<=fabricRows;iy++)for(let ix=0;ix<=fabricCols;ix++){const v=vertices[iy][ix];surfacePositions.push(v.x,v.y,v.z);}
    for(let iy=0;iy<fabricRows;iy++)for(let ix=0;ix<fabricCols;ix++){
      const a=iy*(fabricCols+1)+ix,b=a+1,d=(iy+1)*(fabricCols+1)+ix,e=d+1;
      surfaceIndices.push(a,d,b,b,d,e);
    }
    const surfaceGeometry=new THREE.BufferGeometry();
    surfaceGeometry.setAttribute('position',new THREE.Float32BufferAttribute(surfacePositions,3));
    surfaceGeometry.setIndex(surfaceIndices);surfaceGeometry.computeVertexNormals();
    const surfaceMaterial=new THREE.MeshBasicMaterial({color:0x24203d,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide});
    const surface=new THREE.Mesh(surfaceGeometry,surfaceMaterial);fabricGroup.add(surface);
    fabricGroup.position.set(0,-1.1,-3.35);fabricGroup.renderOrder=-2;scene.add(fabricGroup);
    sceneRef.current = scene; cameraRef.current = camera;

    (window as any).__PARALLAX_WAIT_MOTION__ = async () => {
      const deadline=performance.now()+15000;
      while(performance.now()<deadline){
        const pending=layersRef.current.some(layer=>{
          const mesh=meshes.current.get(layer.id);
          if(!mesh||!layer.motionMap)return false;
          return mesh.userData.motionMapReady!==true || (!!layer.freezeMap&&mesh.userData.freezeMapReady!==true);
        });
        if(!pending){await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));return;}
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      throw new Error('Motion field textures are not fully loaded. Wait for the Motion Adder preview, then export again.');
    };
    // Export directly from the Three.js scene at the requested output resolution.
    // This avoids enlarging the small mobile preview canvas and producing a soft video.
    (window as any).__PARALLAX_EXPORT_RENDER__ = (mode:'start'|'restore'|'frame', width?:number, height?:number, ratio?:number, time?:number) => {
      if (mode === 'start' && width && height && ratio) {
        (window as any).__PARALLAX_EXPORT_LOCK__=true;
        (window as any).__PARALLAX_EXPORT_TIME__=0;
        workRenderer.setPixelRatio(1);
        workRenderer.setSize(width, height, false);
        camera.aspect = ratio;
        applyCameraFraming(camera, cameraSettingsRef.current);
        applyCameraEffects(camera,0,cameraFxRef.current);
        workRenderer.render(scene, camera);
      } else if(mode==='frame'){
        if(typeof time==='number'){
          (window as any).__PARALLAX_EXPORT_TIME__=time;
          const cameraAtTime=(window as any).__PARALLAX_EXPORT_CAMERA__ as CameraTransform|undefined;
          if(cameraAtTime)applyCameraFraming(camera,cameraAtTime);
          applyCameraEffects(camera,time,cameraFxRef.current,cameraAtTime||cameraSettingsRef.current);
          const frameLayerTransforms=(window as any).__PARALLAX_EXPORT_LAYERS__ as Record<string,Transform>|undefined;
          layersRef.current.forEach(layer=>{
            const mesh=meshes.current.get(layer.id);if(!mesh)return;
            const animated=frameLayerTransforms?.[layer.id];
            const state=animated?{...layer,...animated}:layer;
            const uniforms=mesh.userData.motionUniforms;if(uniforms)uniforms.uMotionTime.value=time;
            const speed=Math.max(.05,state.motionSpeed??1);
            const phase=(parseInt(state.id.slice(0,5),36)||0)*.0007;
            const wave=time*speed+phase;
            const wind=windRef.current;
            const windPhase=wave*.28+phase;
            const motionX=Math.sin(wave)*(state.motionX??0)+Math.sin(windPhase)*wind.strength*.18*Math.cos(wind.direction);
            const motionY=Math.sin(wave*.72+.8)*(state.motionY??0)+Math.sin(windPhase*.8)*wind.strength*.10*Math.sin(wind.direction);
            const motionRotation=Math.sin(wave*.55)*(state.motionRotation??0);
            mesh.position.set(state.x+motionX,state.y+motionY,state.z);
            mesh.scale.set(state.scale*(state.scaleX??1),state.scale*(state.scaleY??1),state.scale*(state.scaleZ??1));
            const loopAngle=(time*(state.loopSpeed??1)*360)%360;const loopRad=THREE.MathUtils.degToRad(loopAngle);mesh.rotation.set(state.loopAxis==='vertical'?loopRad:0,state.loopAxis==='horizontal'?loopRad:0,THREE.MathUtils.degToRad(state.rotation+motionRotation)+(state.loopAxis==='spin'?loopRad:0));mesh.visible=state.visible&&(state.lyricStart===undefined||(time>=state.lyricStart&&time<state.lyricStart+(state.lyricDuration??3)));(mesh.material as THREE.MeshBasicMaterial).opacity=(state.opacity/100)*((state.loopOpacity??100)/100)*lyricAlpha(state,time);
          });
        }
        workRenderer.render(scene,camera);
      } else if (mode === 'restore' && host.current) {
        (window as any).__PARALLAX_EXPORT_LOCK__=false;
        delete (window as any).__PARALLAX_EXPORT_TIME__;
        delete (window as any).__PARALLAX_EXPORT_CAMERA__;
        const w = Math.max(1, host.current.clientWidth);
        const h = Math.max(1, host.current.clientHeight);
        workRenderer.setPixelRatio(1);
        workRenderer.setSize(w, h, false);
        previewRenderer.setSize(w, h);
        camera.aspect = w / h;
        applyCameraFraming(camera, cameraSettingsRef.current);
        applyCameraEffects(camera,0,cameraFxRef.current);
        previewRenderer.render(scene, camera);
      }
    };

    const resize = () => {
      if (!host.current) return;
      const w = Math.max(1, host.current.clientWidth), h = Math.max(1, host.current.clientHeight);
      camera.aspect = w / h;
      applyCameraFraming(camera,cameraSettingsRef.current);
      resizeCompositionFrame();
      // Match the visible output frame to the selected export ratio and keep a safe margin.
      const ratio=boardW/BOARD_H;
      const frameW=Math.min(w*.92,h*.92*ratio);
      const frameH=frameW/ratio;
      if(outputFrameRef.current){
        outputFrameRef.current.style.width=frameW+'px';
        outputFrameRef.current.style.height=frameH+'px';
      }
      previewRenderer.setSize(w, h);
      workRenderer.setSize(w, h, false);
    };
    const observer = new ResizeObserver(resize); observer.observe(host.current); resize();
    let frameId = 0;
    const motionClock = new THREE.Clock();
    const render = () => {
      frameId = requestAnimationFrame(render);
      // Export owns the scene while it renders deterministic frames. Do not let
      // the live RAF loop write layer transforms or motion uniforms concurrently.
      if ((window as any).__PARALLAX_EXPORT_LOCK__) return;
      const delta=Math.min(motionClock.getDelta(),.04);
      const exportLock=!!(window as any).__PARALLAX_EXPORT_LOCK__;
      const exportTime=(window as any).__PARALLAX_EXPORT_TIME__;
      const time=exportLock&&typeof exportTime==='number'?exportTime:motionClock.elapsedTime;
      meshes.current.forEach(mesh=>{const uniforms=mesh.userData.motionUniforms;if(uniforms)uniforms.uMotionTime.value=time;});
      const fx=atmosphereRef.current;
      const wind=windRef.current;
      cloudFx.points.visible=fx.clouds; mistFx.points.visible=fx.mist; dustFx.points.visible=fx.dust;
      const updateAtmosphere=(system:typeof cloudFx,rate:number,drift:number)=>{
        if(!playingRef.current)return;
        const attr=system.geometry.attributes.position as THREE.BufferAttribute;
        for(let i=0;i<system.count;i++){
          const x=attr.getX(i)+Math.cos(wind.direction)*wind.strength*drift*delta;
          let y=attr.getY(i)+system.speeds[i]*rate*delta;
          if(y>system.spreadY/2)y=-system.spreadY/2;
          let nx=x;if(nx>system.spreadX/2)nx=-system.spreadX/2;if(nx< -system.spreadX/2)nx=system.spreadX/2;
          attr.setXY(i,nx,y);
        }
        attr.needsUpdate=true;
      };
      updateAtmosphere(cloudFx,.10,.18); updateAtmosphere(mistFx,.035,.10); updateAtmosphere(dustFx,.12,.24);
      cloudFx.material.opacity=.12*fx.intensity; mistFx.material.opacity=.22*fx.intensity; dustFx.material.opacity=.72*fx.intensity;
      // One authoritative transform writer: apply the latest evaluated layer state
      // every frame, then add procedural motion as a temporary offset. This avoids
      // React's layer-sync effect and the RAF loop racing to write the same mesh.
      layersRef.current.forEach(layer => {
        const mesh = meshes.current.get(layer.id);
        if (!mesh) return;
        const motionUniforms=mesh.userData.motionUniforms;
        if(motionUniforms){
          motionUniforms.uMotionEnabled.value=layer.motionMap?1:0;
          motionUniforms.uMotionStrength.value=layer.motionStrength??.65;
          motionUniforms.uMotionSpeed.value=layer.motionFieldSpeed??1;
          if(!(window as any).__PARALLAX_EXPORT_LOCK__)motionUniforms.uMotionTime.value=time;
          const loadMotionTexture=(key:'motionMap'|'freezeMap',uniform:'uMotionMap'|'uFreezeMap')=>{
            const source=layer[key]||'';
            if(mesh.userData[key+'Source']===source)return;
            mesh.userData[key+'Source']=source;
            const previous=mesh.userData[key+'Texture'] as THREE.Texture|undefined;
            if(previous)previous.dispose();
            if(!source){motionUniforms[uniform].value=uniform==='uMotionMap'?new THREE.DataTexture(new Uint8Array([128,128,0,0]),1,1,THREE.RGBAFormat):new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1,THREE.RGBAFormat);motionUniforms[uniform].value.needsUpdate=true;return;}
            mesh.userData[key+'Ready']=false;
            new THREE.TextureLoader().load(source,texture=>{
              texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;texture.colorSpace=THREE.NoColorSpace;
              mesh.userData[key+'Texture']=texture;
              mesh.userData[key+'Ready']=true;
              const active=mesh.userData.motionUniforms;if(active)active[uniform].value=texture;
            },undefined,()=>{
              mesh.userData[key+'Ready']=false;
              console.error('Parallax motion texture failed to load:',key,layer.id);
            });
          };
          loadMotionTexture('motionMap','uMotionMap');loadMotionTexture('freezeMap','uFreezeMap');
        }
        const isPlaying = playingRef.current || exportLock;
        const speed = Math.max(0.05, layer.motionSpeed ?? 1);
        const phase = (parseInt(layer.id.slice(0, 5), 36) || 0) * 0.0007;
        const wave = time * speed + phase;
        const wind=windRef.current;
        const windPhase=wave*0.28+phase;
        const motionX = isPlaying ? Math.sin(wave) * (layer.motionX ?? 0) + Math.sin(windPhase)*wind.strength*0.18*Math.cos(wind.direction) : 0;
        const motionY = isPlaying ? Math.sin(wave * 0.72 + 0.8) * (layer.motionY ?? 0) + Math.sin(windPhase*0.8)*wind.strength*0.10*Math.sin(wind.direction) : 0;
        const motionRotation = isPlaying ? Math.sin(wave * 0.55) * (layer.motionRotation ?? 0) : 0;
        mesh.position.set(layer.x + motionX, layer.y + motionY, layer.z);
        mesh.scale.set(layer.scale*(layer.scaleX??1),layer.scale*(layer.scaleY??1),layer.scale*(layer.scaleZ??1));
        const loopAngle=(isPlaying?(time*(layer.loopSpeed??1)*360)%360:0);
        const loopRad=THREE.MathUtils.degToRad(loopAngle);
        mesh.rotation.set(layer.loopAxis==='vertical'?loopRad:0,layer.loopAxis==='horizontal'?loopRad:0,THREE.MathUtils.degToRad(layer.rotation+motionRotation)+(layer.loopAxis==='spin'?loopRad:0));
        mesh.visible = layer.visible && (layer.lyricStart===undefined || (playheadRef.current>=layer.lyricStart && playheadRef.current<layer.lyricStart+(layer.lyricDuration??3)));
        (mesh.material as THREE.MeshBasicMaterial).opacity=(layer.opacity/100)*((layer.loopOpacity??100)/100)*lyricAlpha(layer,playheadRef.current);
        mesh.renderOrder = Math.round((layer.z + 8) * 100);
      });
      applyCameraFraming(camera,cameraSettingsRef.current);
      applyCameraEffects(camera,time,cameraFxRef.current);
      if(depthOfFieldRef.current){
        // Layer-local blur preserves the original colour pipeline and only softens layers
        // outside the selected focus plane. No full-frame post-processing pass is used.
        const visibleLayers=layersRef.current.filter(layer=>layer.visible);
        const focusLayer=visibleLayers.find(layer=>layer.id===selectedId)
          ??visibleLayers.find(layer=>layer.slot===4)
          ??visibleLayers.find(layer=>layer.slot===3);
        const viewDirection=camera.getWorldDirection(new THREE.Vector3());
        const focusMesh=focusLayer?meshes.current.get(focusLayer.id):undefined;
        const focusPoint=focusMesh?.position.clone() ?? new THREE.Vector3(0,0,0);
        const focusDepth=dofAutoFocusRef.current
          ? camera.position.clone().sub(focusPoint).dot(viewDirection)
          : dofFocusDistanceRef.current;
        const aperture=THREE.MathUtils.clamp(dofApertureRef.current,0,0.003);
        visibleLayers.forEach(layer=>{
          const uniforms=meshes.current.get(layer.id)?.userData.fxUniforms;
          if(!uniforms?.uFxBlur) return;
          const mesh=meshes.current.get(layer.id)!;
          const layerDepth=camera.position.clone().sub(mesh.position).dot(viewDirection);
          const dofBlur=THREE.MathUtils.clamp(Math.abs(layerDepth-focusDepth)*aperture*100,0,0.85);
          uniforms.uFxBlur.value=Math.max(layer.fx?.blur??0,dofBlur);
        });
      }
      if (sceneUsesCustomGLSL() && usingWebGPUPreview) fallbackPreviewToWebGL();
      try { previewRenderer.render(scene,camera); }
      catch (error) {
        console.warn('Preview renderer failed; reverting to WebGL.', error);
        if (usingWebGPUPreview) fallbackPreviewToWebGL();
        else console.error('WebGL preview render failed:', error);
      }
    };
    maybeUpgradePreviewRef.current = maybeUpgradePreview;
    void maybeUpgradePreview();
    render();
    return () => {
      cancelAnimationFrame(frameId); observer.disconnect();
      delete (window as any).__PARALLAX_EXPORT_RENDER__;
      delete (window as any).__PARALLAX_WAIT_MOTION__;
      [cloudFx,mistFx,dustFx].forEach(fx=>{scene.remove(fx.points);fx.geometry.dispose();fx.material.dispose();});
      scene.remove(fabricGroup); fabricGeometry.dispose(); fabricMaterial.dispose(); surfaceGeometry.dispose(); surfaceMaterial.dispose(); camera.remove(board);
      meshes.current.forEach(mesh => {
        scene.remove(mesh); mesh.geometry.dispose();
        const material = mesh.material as THREE.MeshBasicMaterial;
        const video=mesh.userData.videoElement as HTMLVideoElement|undefined;if(video){video.pause();video.removeAttribute('src');video.load();}
        material.map?.dispose(); material.dispose();
      });
       meshes.current.clear(); frame.geometry.dispose(); (frame.material as THREE.Material).dispose();
      guideGeo.dispose(); guideMaterial.dispose(); skyMesh.geometry.dispose(); skyMaterial.dispose(); skyTexture.dispose(); starGeometry.dispose(); starMaterial.dispose();
      rendererDisposed = true;
      maybeUpgradePreviewRef.current = null;
      previewRenderer.dispose();
      workRenderer.dispose();
      previewRendererRef.current = null;
      workRendererRef.current = null;
      delete (window as any).__PARALLAX_WORK_CANVAS__;
      if (host.current?.contains(visibleCanvas)) host.current.removeChild(visibleCanvas);
    };
  }, [aspectRatio]);

  useEffect(() => {
    const canvas=document.querySelector('.viewport canvas') as HTMLCanvasElement|null;
    // The scene's own sky texture is kept on the Three.js scene, not the UI canvas.
    const scene=sceneRef.current; if(!scene) return;
    const sky=scene.children.find(o=>o.type==='Mesh' && o.position.z===-12) as THREE.Mesh|undefined;
    const material=sky?.material as THREE.MeshBasicMaterial|undefined;
    const texture=material?.map as THREE.CanvasTexture|undefined;
    const source=texture?.image as HTMLCanvasElement|undefined;
    const ctx=source?.getContext('2d'); if(!ctx||!texture||!material) return;
    const palettes:Record<EnvironmentPreset,[string,string,string,string]> = {
      divine:['#080d22','#182b52','#bd8065','#f1c68d'],
      sunset:['#25102e','#8c3151','#e77b53','#ffd18a'],
      night:['#030611','#0b1730','#17294c','#52618b'],
      storm:['#080d17','#202d3c','#48515b','#9a8e82'],
      temple:['#100d13','#342326','#80513c','#d5a45e'],
      cosmic:['#07051b','#24154c','#593b83','#d29bc1']
    };
    const colors=palettes[environment.preset];
    const gradient=ctx.createLinearGradient(0,0,0,1024);
    gradient.addColorStop(0,colors[0]); gradient.addColorStop(.48,colors[1]); gradient.addColorStop(.78,colors[2]); gradient.addColorStop(1,colors[3]);
    ctx.clearRect(0,0,512,1024); ctx.fillStyle=gradient; ctx.fillRect(0,0,512,1024);
    const glow=ctx.createRadialGradient(256,760,8,256,760,430);
    glow.addColorStop(0,colors[3]); glow.addColorStop(1,'transparent');
    ctx.globalAlpha=environment.horizon*.65; ctx.fillStyle=glow; ctx.fillRect(0,0,512,1024); ctx.globalAlpha=1;
    if(environment.preset==='cosmic'){
      for(let i=0;i<18;i++){const x=(i*137)%512,y=130+(i*193)%650;const g=ctx.createRadialGradient(x,y,2,x,y,90);g.addColorStop(0,'rgba(164,112,255,.24)');g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(x-90,y-90,180,180);}
    }
    texture.needsUpdate=true; material.opacity=environment.intensity; material.transparent=environment.intensity<1;
    const starPoints=scene.getObjectByName('environment-stars') as THREE.Points|undefined;
    if(starPoints) starPoints.visible=environment.stars && ['night','storm','cosmic','divine'].includes(environment.preset);
    if(starPoints) (starPoints.material as THREE.PointsMaterial).opacity=environment.preset==='storm'?.22:.75;
    const fabric=scene.getObjectByName('environment-geometric-fabric') as THREE.Group|undefined;
    if(fabric){fabric.visible=environment.fabric;fabric.scale.setScalar(environment.fabricScale);const lines=fabric.children[0] as THREE.LineSegments;const lm=lines.material as THREE.LineBasicMaterial;lm.opacity=environment.fabricOpacity;lm.color.setRGB(.28+environment.fabricGlow*.42,.22+environment.fabricGlow*.34,.48+environment.fabricGlow*.42);const sm=(fabric.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial;sm.opacity=environment.fabricOpacity*.48;}
  }, [environment]);
  useEffect(() => { const camera=cameraRef.current; if(!camera) return; applyCameraFraming(camera,cameraTransform); }, [cameraTransform,aspectRatio]);

  useEffect(() => {
    const scene = sceneRef.current; if (!scene) return;
    const active = new Set(layers.map(layer => layer.id));
    meshes.current.forEach((mesh, id) => {
      if (!active.has(id)) {
        scene.remove(mesh); mesh.geometry.dispose();
        const material = mesh.material as THREE.MeshBasicMaterial;
        const video=mesh.userData.videoElement as HTMLVideoElement|undefined;
        if(video){video.pause();video.removeAttribute('src');video.load();}
        material.map?.dispose(); material.dispose(); meshes.current.delete(id);
      }
    });
    layers.forEach(layer => {
      let mesh = meshes.current.get(layer.id);
      if (!mesh) {
        const material = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
        material.onBeforeCompile=(shader)=>{
          Object.assign(shader.uniforms,{uFxFilter:{value:0},uFxAmount:{value:1},uFxBrightness:{value:1},uFxContrast:{value:1},uFxSaturation:{value:1},uFxWarmth:{value:0},uFxGlow:{value:0},uFxBlur:{value:0},uFxGrain:{value:0},uFxVignette:{value:0},uFxGlitch:{value:0},uFxRgb:{value:0},uMotionMap:{value:new THREE.DataTexture(new Uint8Array([128,128,0,0]),1,1,THREE.RGBAFormat)},uFreezeMap:{value:new THREE.DataTexture(new Uint8Array([0,0,0,0]),1,1,THREE.RGBAFormat)},uMotionTime:{value:0},uMotionStrength:{value:0},uMotionSpeed:{value:1},uMotionEnabled:{value:0}});
          mesh!.userData.fxUniforms=shader.uniforms;
          mesh!.userData.motionUniforms=shader.uniforms;
          shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform sampler2D uMotionMap; uniform sampler2D uFreezeMap; uniform float uMotionTime,uMotionStrength,uMotionSpeed,uMotionEnabled;');
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>');

          shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D uMotionMap; uniform sampler2D uFreezeMap; uniform float uMotionTime,uMotionStrength,uMotionSpeed,uMotionEnabled; uniform int uFxFilter; uniform float uFxAmount,uFxBrightness,uFxContrast,uFxSaturation,uFxWarmth,uFxGlow,uFxBlur,uFxGrain,uFxVignette,uFxGlitch,uFxRgb;');
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', `
#include <map_fragment>
#ifdef USE_MAP
  vec2 fxUv=vMapUv;\n  if(uMotionEnabled>0.5){vec4 mf=texture2D(uMotionMap,vMapUv);float frozen=texture2D(uFreezeMap,vMapUv).r;vec2 dir=(mf.rg-vec2(.5))*2.0;dir.y=-dir.y;float dl=length(dir);dir=dl>.08?dir/dl:vec2(0.0,1.0);float mask=smoothstep(.025,.22,mf.b)*(1.0-smoothstep(.08,.85,frozen));float phase=uMotionTime*uMotionSpeed*1.35-dot(vMapUv,dir)*18.0;float travel=(sin(phase)*.5);fxUv-=dir*mask*travel*clamp(uMotionStrength,0.0,1.0)*.028;}
  if(uFxGlitch>0.001) fxUv.x+=sin(gl_FragCoord.y*.11)*uFxGlitch*.018;
  vec4 fxSample=texture2D(map,fxUv);
  if(uFxBlur>0.001){vec2 px=vec2(uFxBlur*.006);fxSample=(fxSample+texture2D(map,fxUv+vec2(px.x,0.0))+texture2D(map,fxUv-vec2(px.x,0.0))+texture2D(map,fxUv+vec2(0.0,px.y))+texture2D(map,fxUv-vec2(0.0,px.y)))/5.0;}
  if(uFxRgb>0.001){float rr=texture2D(map,fxUv+vec2(uFxRgb*.012,0.0)).r;float bb=texture2D(map,fxUv-vec2(uFxRgb*.012,0.0)).b;fxSample.rgb=vec3(rr,fxSample.g,bb);}
  diffuseColor.rgb=fxSample.rgb;
#endif
  vec3 fxColor=diffuseColor.rgb;
  float fxLum=dot(fxColor,vec3(.299,.587,.114));
  vec3 fxFiltered=fxColor;
  if(uFxFilter==1)fxFiltered=mix(fxColor,vec3(fxLum),.48);
  if(uFxFilter==2)fxFiltered=mix(fxColor,vec3(dot(fxColor,vec3(.393,.769,.189)),dot(fxColor,vec3(.349,.686,.168)),dot(fxColor,vec3(.272,.534,.131))),.75);
  if(uFxFilter==3)fxFiltered=mix(fxColor,vec3(fxLum),.92);
  if(uFxFilter==4)fxFiltered*=vec3(1.12,1.02,.88);
  if(uFxFilter==5)fxFiltered*=vec3(.88,1.02,1.14);
  if(uFxFilter==6)fxFiltered*=vec3(1.08,.92,.78);
  if(uFxFilter==7)fxFiltered=mix(fxColor,vec3(fxLum*.88),.32);
  if(uFxFilter==8)fxFiltered=mix(fxColor,fxColor*vec3(.84,1.03,1.18),.7);
  fxColor=mix(fxColor,fxFiltered,clamp(uFxAmount,0.0,1.0));
  fxColor=(fxColor-vec3(.5))*uFxContrast+vec3(.5);
  fxColor*=uFxBrightness;
  float satLum=dot(fxColor,vec3(.299,.587,.114));
  fxColor=mix(vec3(satLum),fxColor,uFxSaturation);
  fxColor+=vec3(uFxWarmth*.12,uFxWarmth*.025,-uFxWarmth*.12);
  fxColor+=max(vec3(0.0),fxColor-vec3(.72))*uFxGlow*.8;
#ifdef USE_MAP
  float vignette=1.0-uFxVignette*smoothstep(.25,.78,length(vMapUv-vec2(.5)));
  fxColor*=vignette;
#endif
  float noise=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
  fxColor+=noise*uFxGrain*.10;
  diffuseColor.rgb=fxColor;
`);
        };
        material.customProgramCacheKey=()=> 'parallax-layer-fx-v1';
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(boardW, BOARD_H, 128, 128), material);
        mesh.userData.layerId = layer.id;
        scene.add(mesh);
        meshes.current.set(layer.id, mesh);
      }
      if (mesh.userData.sourceUrl !== layer.url) {
        mesh.userData.sourceUrl = layer.url;
        const material = mesh.material as THREE.MeshBasicMaterial;
        const oldVideo=mesh.userData.videoElement as HTMLVideoElement|undefined;
        if(oldVideo){oldVideo.pause();oldVideo.removeAttribute('src');oldVideo.load();delete mesh.userData.videoElement;}
        material.map?.dispose();
        if(layer.isVideo){
          const video=document.createElement('video');video.src=layer.url;video.muted=true;video.loop=true;video.playsInline=true;video.preload='auto';video.crossOrigin='anonymous';
          mesh.userData.videoElement=video;
          const texture=new THREE.VideoTexture(video);texture.colorSpace=THREE.SRGBColorSpace;texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;material.map=texture;material.needsUpdate=true;
          const fitVideo=()=>{if(!meshes.current.has(layer.id)||mesh!.userData.sourceUrl!==layer.url)return;const aspect=(video.videoWidth||16)/(video.videoHeight||9);const boardAspect=boardW/BOARD_H;const fitW=aspect>boardAspect?boardW:BOARD_H*aspect;const fitH=aspect>boardAspect?boardW/aspect:BOARD_H;mesh!.geometry.dispose();mesh!.geometry=new THREE.PlaneGeometry(fitW,fitH);};
          video.addEventListener('loadedmetadata',fitVideo,{once:true});
          if(video.readyState>=1)fitVideo();
          if(playingRef.current){const start=()=>{video.currentTime=Math.min(playheadRef.current,Number.isFinite(video.duration)?video.duration:playheadRef.current);void video.play().catch(()=>{});};if(video.readyState>=2)start();else video.addEventListener('canplay',start,{once:true});}
        }else new THREE.TextureLoader().load(layer.url, texture => {
          if (!meshes.current.has(layer.id) || mesh!.userData.sourceUrl !== layer.url) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.generateMipmaps = true;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.anisotropy = workRendererRef.current?.capabilities.getMaxAnisotropy() ?? 1;
          material.map = texture;
          material.needsUpdate = true;
          const image = texture.image as HTMLImageElement;
          const imageAspect = image.width / Math.max(1, image.height);
          const boardAspect = boardW / BOARD_H;
          const fitW = imageAspect > boardAspect ? boardW : BOARD_H * imageAspect;
          const fitH = imageAspect > boardAspect ? boardW / imageAspect : BOARD_H;
          mesh!.geometry.dispose();
          mesh!.geometry = new THREE.PlaneGeometry(fitW, fitH);
        });
      }
      const currentMaterial=mesh.material as THREE.MeshBasicMaterial;
      const media=currentMaterial.map?.image as HTMLImageElement|undefined;
      const video=mesh.userData.videoElement as HTMLVideoElement|undefined;
      const mediaWidth=video?.videoWidth||media?.width||0, mediaHeight=video?.videoHeight||media?.height||0;
      if(mediaWidth>0&&mediaHeight>0){const mediaAspect=mediaWidth/mediaHeight,boardAspect=boardW/BOARD_H;const fitW=mediaAspect>boardAspect?boardW:BOARD_H*mediaAspect;const fitH=mediaAspect>boardAspect?boardW/mediaAspect:BOARD_H;const geometry=mesh.geometry as THREE.PlaneGeometry;const params=(geometry.parameters||{}) as {width?:number;height?:number};if(Math.abs((params.width||0)-fitW)>.001||Math.abs((params.height||0)-fitH)>.001){mesh.geometry.dispose();mesh.geometry=new THREE.PlaneGeometry(fitW,fitH,56,56);}}
      // Mesh transforms are written only by the RAF render loop above. Keep this
      // React effect responsible for geometry, texture and material synchronization.
      const fx={...DEFAULT_LAYER_FX,...(layer.fx||{})},uniforms=mesh.userData.fxUniforms;

      if(uniforms){
        const ids:Record<string,number>={none:0,cinematic:1,vintage:2,monochrome:3,warm:4,cool:5,teal:6,faded:7,dreamy:8};
        uniforms.uFxFilter.value=ids[fx.filter]??0;uniforms.uFxAmount.value=fx.filterAmount;
        uniforms.uFxBrightness.value=fx.brightness*(layer.loopBrightness??1);uniforms.uFxContrast.value=fx.contrast;uniforms.uFxSaturation.value=fx.saturation;
        uniforms.uFxWarmth.value=fx.warmth;uniforms.uFxGlow.value=Math.max(fx.glow,layer.loopGlow??0);uniforms.uFxBlur.value=fx.blur;
        uniforms.uFxGrain.value=fx.grain;uniforms.uFxVignette.value=fx.vignette;uniforms.uFxGlitch.value=fx.glitch;uniforms.uFxRgb.value=fx.rgbSplit;
      }
      (mesh.material as THREE.MeshBasicMaterial).opacity = layer.opacity / 100;
    });
  }, [layers,aspectRatio]);
 
  useEffect(() => {
    void maybeUpgradePreviewRef.current?.();
  }, [layers]);

  useEffect(()=>{meshes.current.forEach(mesh=>{const video=mesh.userData.videoElement as HTMLVideoElement|undefined;if(!video)return;if(playing){void video.play().catch(()=>{});}else{video.pause();if(Number.isFinite(video.duration)&&video.duration>0){const target=Math.min(playhead,video.duration);if(Math.abs(video.currentTime-target)>.08){try{video.currentTime=target;}catch{}}}}});},[playing,playhead]);

  const pointerToWorld = (e: React.PointerEvent, planeZ = 0) => {
    const rect = host.current!.getBoundingClientRect();
    const camera = cameraRef.current!;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const raycaster=new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(nx,ny),camera);
    const point=raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),-planeZ),new THREE.Vector3());
    return point ? {x:point.x,y:point.y} : {x:0,y:0};
  };
  const down = (e: React.PointerEvent) => {
    if (!cameraRef.current || !host.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(activePointers.current.size >= 2){
      drag.current=null;
      const pts=[...activePointers.current.values()];
      pinchStart.current={distance:Math.max(1,Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)),zoom:cameraSettingsRef.current.zoom};
      return;
    }
    const rect=host.current.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX-rect.left)/rect.width)*2-1,-((e.clientY-rect.top)/rect.height)*2+1),cameraRef.current);
    const hits = ray.intersectObjects([...meshes.current.values()].filter(m => m.visible), false);
    const layer=hits.length ? layersRef.current.find(item=>item.id===hits[0].object.userData.layerId) : undefined;
    if(layer){
      onSelect(layer.id);
      if(!layer.locked){
        const point=pointerToWorld(e,layer.z);
        drag.current={kind:'layer',id:layer.id,startX:point.x,startY:point.y,originX:layer.x,originY:layer.y,planeZ:layer.z,moved:false};
        return;
      }
    }
    // Empty canvas (or a locked layer) pans the camera instead of doing nothing.
    drag.current={kind:'pan',startClientX:e.clientX,startClientY:e.clientY,originX:cameraSettingsRef.current.x,originY:cameraSettingsRef.current.y,moved:false};
  };
  const move = (e: React.PointerEvent) => {
    const active=activePointers.current;
    if(active.has(e.pointerId))active.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(active.size>=2){
      const pts=[...active.values()];
      const distance=Math.max(1,Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y));
      const start=pinchStart.current;
      if(start)onCameraZoom(THREE.MathUtils.clamp(start.zoom*(distance/start.distance),.5,2.5));
      return;
    }
    const d=drag.current; if(!d||!host.current)return;
    if(d.kind==='layer'){
      const point=pointerToWorld(e,d.planeZ);
      const x=d.originX+point.x-d.startX, y=d.originY+point.y-d.startY;
      d.moved=true;
      const mesh=meshes.current.get(d.id);
      if(mesh){mesh.position.x=x;mesh.position.y=y;}
      moveRef.current(d.id,x,y);
    }else{
      const camera=cameraRef.current;
      if(!camera)return;
      const rect=host.current.getBoundingClientRect();
      const worldPerPixel=(2*Math.max(.5,camera.position.length())*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))/Math.max(1,rect.height);
      const dx=e.clientX-d.startClientX, dy=e.clientY-d.startClientY;
      d.moved=true;
      onCameraPan({x:d.originX-dx*worldPerPixel,y:d.originY+dy*worldPerPixel});
    }
  };
  const finishPointer=(e:React.PointerEvent)=>{
    activePointers.current.delete(e.pointerId);
    if(activePointers.current.size<2)pinchStart.current=null;
    if(activePointers.current.size===1){
      // Keep the remaining finger in pan mode after a pinch; do not clear it below.
      const remaining=[...activePointers.current.values()][0];
      drag.current={kind:'pan',startClientX:remaining.x,startClientY:remaining.y,originX:cameraSettingsRef.current.x,originY:cameraSettingsRef.current.y,moved:false};
      return;
    }
    if(drag.current?.kind==='layer'&&drag.current.moved)onMoveEnd();
    drag.current=null;
  };
  return <div className="viewport" ref={host} onPointerDown={down} onPointerMove={move} onPointerUp={finishPointer} onPointerCancel={finishPointer}>
    {layers.length === 0 && <div className="empty-scene"><div className="empty-icon"><ImageIcon size={26}/></div><strong>Your canvas is empty</strong><span>Import artwork to begin building your 2.5D scene.</span></div>}
    <div className="viewport-badge"><span className="live-dot"/> {aspectRatio} COMPOSITION</div>
    <div className="composition-output-frame" ref={outputFrameRef} aria-hidden="true">
      <span className="frame-third frame-third-v frame-third-v1"/><span className="frame-third frame-third-v frame-third-v2"/>
      <span className="frame-third frame-third-h frame-third-h1"/><span className="frame-third frame-third-h frame-third-h2"/>
      <i className="frame-corner frame-corner-tl"/><i className="frame-corner frame-corner-tr"/><i className="frame-corner frame-corner-bl"/><i className="frame-corner frame-corner-br"/>
      <span className="frame-center-dot"/>
    </div>
    <button type="button" className="viewport-reset-camera" title="Reset camera" aria-label="Reset camera" onClick={onCameraReset}><RotateCcw size={15} aria-hidden="true"/></button>
    <div className="viewport-actions" aria-label="Canvas view controls">
      <button type="button" className="fit-composition-btn" title="Fit the full output frame inside the preview" aria-label="Fit composition" onClick={onCameraReset}><Scan size={14}/><span>FIT</span></button>
      <button title="Zoom in" aria-label="Zoom in" onClick={() => onCameraZoom(Math.min(2.5,cameraTransform.zoom+0.15))}><ZoomIn size={16}/></button>
      <button title="Zoom out" aria-label="Zoom out" onClick={() => onCameraZoom(Math.max(.5,cameraTransform.zoom-0.15))}><ZoomOut size={16}/></button>
    </div>
  </div>;
}

export default function App() {
  const [layers, setLayers] = useState<Layer[]>([]);
  const [aiSplitLoading,setAiSplitLoading]=useState('');
  const [aiSplitBusy,setAiSplitBusy]=useState(false);
  const [splitMode,setSplitMode]=useState<'auto'|'quality'>('auto');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [motionClipboard,setMotionClipboard] = useState<{sourceId:string;sourceName:string;points:{time:number;transform:Transform}[]}|null>(null);
  const [motionStatus,setMotionStatus] = useState('');
  const [lyricsOpen,setLyricsOpen]=useState(false);
  const [lyricsDraft,setLyricsDraft]=useState('');
  const [lyricsFont,setLyricsFont]=useState('Georgia');
  const [lyricsSize,setLyricsSize]=useState(88);
  const [lyricsColor,setLyricsColor]=useState('#fff1d6');
  const [lyricsLineDuration,setLyricsLineDuration]=useState(2.8);
  const [lyricsGap,setLyricsGap]=useState(.25);
  const [tab, setTab] = useState<'layers'|'properties'|'environment'|'animation'|'fx'|'loop'>('layers');
  const [fxSubTab,setFxSubTab]=useState<'effects'|'filters'|'motion'>('effects');
  const [projectName, setProjectName] = useState('Untitled Scene');
  const [maskLayerId, setMaskLayerId] = useState<string | null>(null);
  const [motionStudioLayerId,setMotionStudioLayerId]=useState<string|null>(null);
  const [duration, setDuration] = useState(10);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const lyricDragRef=useRef<any>(null);
  const [windStrength, setWindStrength] = useState(0);
  const [windDirection, setWindDirection] = useState(0);
  const [atmosphere, setAtmosphere] = useState({clouds:false,mist:false,dust:false,intensity:1});
  const [environment,setEnvironment] = useState<EnvironmentSettings>({preset:'divine',intensity:1,horizon:0.35,stars:true,fabric:true,fabricScale:1,fabricOpacity:0.28,fabricGlow:0.55});
  const [keyframes, setKeyframes] = useState<Keyframe[]>([]);
  const [cameraTransform, setCameraTransform] = useState<CameraTransform>({x:0,y:0,zoom:1,z:20,roll:0});
  const [cameraFx,setCameraFx]=useState({dolly:false,dollyAmount:1.25,shake:false,shakeIntensity:.5,focus:false,focusZ:0,focusBlur:.65});
  const [depthOfField,setDepthOfField]=useState(false);
  const [dofAperture,setDofAperture]=useState(.00035);
  const [dofAutoFocus,setDofAutoFocus]=useState(true);
  const [dofFocusDistance,setDofFocusDistance]=useState(20);
  const cameraTransformRef = useRef<CameraTransform>(cameraTransform);
  cameraTransformRef.current = cameraTransform;
  const [aspectRatio,setAspectRatio]=useState('9:16');
  const [exportResolution,setExportResolution]=useState<'1080p'|'2K'|'4K'>('1080p');
  const [renderingImage,setRenderingImage]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [exportProgress,setExportProgress]=useState('');
  const [selectedKeyframeId,setSelectedKeyframeId]=useState<string|null>(null);
  const [liveEditTime, setLiveEditTime] = useState<number | null>(null);
  const [hydrated,setHydrated]=useState(false);
  const [autosaveEnabled,setAutosaveEnabled]=useState(true);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [libraryOpen,setLibraryOpen]=useState(false);
  const [historyVersion,setHistoryVersion]=useState(0);
  const undoStack=useRef<EditorSnapshot[]>([]);
  const redoStack=useRef<EditorSnapshot[]>([]);
  const historyTimer=useRef<number|null>(null);
  const autosaveTimer=useRef<number|null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const slotFileRef = useRef<HTMLInputElement>(null);
  const [pendingSlot,setPendingSlot] = useState<number|null>(null);
  const projectFileRef = useRef<HTMLInputElement>(null);

  const snapshotEditor=():EditorSnapshot=>({layers:layers.map(layer=>({...layer})),selectedId,projectName,duration,keyframes:keyframes.map(frame=>({...frame,layers:{...frame.layers},camera:{...frame.camera}})),cameraTransform:{...cameraTransform},aspectRatio});
  const recordHistory=()=>{
    if(historyTimer.current!==null)return;
    const previous=snapshotEditor();
    historyTimer.current=window.setTimeout(()=>{undoStack.current=[...undoStack.current,previous].slice(-40);redoStack.current=[];historyTimer.current=null;setHistoryVersion(v=>v+1);},650);
  };
  const applySnapshot=(snapshot:EditorSnapshot)=>{
    setLayers(snapshot.layers.map(layer=>({...layer})));setSelectedId(snapshot.selectedId);setProjectName(snapshot.projectName);setDuration(snapshot.duration);setKeyframes(snapshot.keyframes.map(frame=>({...frame,layers:{...frame.layers},camera:{...frame.camera}})));setCameraTransform({...snapshot.cameraTransform});setAspectRatio(snapshot.aspectRatio||'9:16');setPlaying(false);setPlayhead(0);setLiveEditTime(null);
  };
  const undo=()=>{
    if(historyTimer.current!==null){window.clearTimeout(historyTimer.current);historyTimer.current=null;}
    const previous=undoStack.current.pop();if(!previous)return;
    redoStack.current.push(snapshotEditor());applySnapshot(previous);setHistoryVersion(v=>v+1);
  };
  const redo=()=>{
    if(historyTimer.current!==null){window.clearTimeout(historyTimer.current);historyTimer.current=null;}
    const next=redoStack.current.pop();if(!next)return;
    undoStack.current.push(snapshotEditor());applySnapshot(next);setHistoryVersion(v=>v+1);
  };
  useEffect(()=>{
    let active=true;
    readRecovery().then(payload=>{
      if(!active||!payload||!Array.isArray(payload.layers))return;
      const restored:Layer[]=payload.layers.map((item:any)=>{const {blob,...meta}=item;if(!(blob instanceof Blob))throw new Error('Recovery image data is unavailable');return {...meta,url:URL.createObjectURL(blob)};});
      if(active){setLayers(restored);setSelectedId(payload.selectedId??restored[0]?.id??null);setProjectName(payload.projectName||'Untitled Scene');setDuration(Number.isFinite(payload.duration)?payload.duration:10);setKeyframes(Array.isArray(payload.keyframes)?payload.keyframes:[]);setCameraTransform(payload.cameraTransform||{x:0,y:0,zoom:1,z:20,roll:0});setAspectRatio(payload.aspectRatio&&ASPECT_RATIOS[payload.aspectRatio]?payload.aspectRatio:'9:16');}
    }).catch(()=>{}).finally(()=>{if(active)setHydrated(true);});
    return()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!hydrated||!autosaveEnabled)return;
    if(autosaveTimer.current!==null)window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current=window.setTimeout(()=>{void persistRecovery(snapshotEditor()).catch(()=>{});},900);
    return()=>{if(autosaveTimer.current!==null)window.clearTimeout(autosaveTimer.current);};
  },[hydrated,autosaveEnabled,layers,selectedId,projectName,duration,keyframes,cameraTransform,aspectRatio]);
  const animatedLayers = layers.map(layer => {
    if (!keyframes.length || (liveEditTime !== null && Math.abs(playhead-liveEditTime)<0.02)) return layer;
    const frames=[...keyframes].sort((a,b)=>a.time-b.time);
    const before=[...frames].reverse().find(frame=>frame.time<=playhead) ?? frames[0];
    const after=frames.find(frame=>frame.time>=playhead) ?? frames[frames.length-1];
    const a=before.layers[layer.id], b=after.layers[layer.id];
    if(!a && !b) return layer; if(!a) return {...layer,...b}; if(!b) return {...layer,...a};
    const span=after.time-before.time, raw=span<=0?0:Math.max(0,Math.min(1,(playhead-before.time)/span));
    const t=raw*raw*(3-2*raw); // smoothstep easing avoids abrupt starts/stops
    const mix=(key:'x'|'y'|'z'|'scale'|'rotation'|'opacity')=>a[key]+(b[key]-a[key])*t;
    const rotationDelta=THREE.MathUtils.euclideanModulo(b.rotation-a.rotation+180,360)-180;
    return {...layer,x:mix('x'),y:mix('y'),z:mix('z'),scale:mix('scale'),scaleX:(a.scaleX??1)+((b.scaleX??1)-(a.scaleX??1))*t,scaleY:(a.scaleY??1)+((b.scaleY??1)-(a.scaleY??1))*t,scaleZ:(a.scaleZ??1)+((b.scaleZ??1)-(a.scaleZ??1))*t,rotation:a.rotation+rotationDelta*t,opacity:mix('opacity')};
  });
  const selected = animatedLayers.find(layer => layer.id === selectedId) ?? layers.find(layer => layer.id === selectedId) ?? null;
  const animatedCamera = (() => {
    if(!keyframes.length || (liveEditTime !== null && Math.abs(playhead-liveEditTime)<0.02)) return cameraTransform;
    const frames=[...keyframes].sort((a,b)=>a.time-b.time);
    const before=[...frames].reverse().find(frame=>frame.time<=playhead) ?? frames[0];
    const after=frames.find(frame=>frame.time>=playhead) ?? frames[frames.length-1];
    const span=after.time-before.time, raw=span<=0?0:Math.max(0,Math.min(1,(playhead-before.time)/span));
    const t=raw*raw*(3-2*raw);
    return {x:before.camera.x+(after.camera.x-before.camera.x)*t,y:before.camera.y+(after.camera.y-before.camera.y)*t,zoom:before.camera.zoom+(after.camera.zoom-before.camera.zoom)*t,z:(before.camera.z??20)+((after.camera.z??20)-(before.camera.z??20))*t,roll:(before.camera.roll??0)+((after.camera.roll??0)-(before.camera.roll??0))*t,yaw:(before.camera.yaw??0)+((after.camera.yaw??0)-(before.camera.yaw??0))*t,pitch:(before.camera.pitch??0)+((after.camera.pitch??0)-(before.camera.pitch??0))*t,dollyZoom:(before.camera.dollyZoom??20)+((after.camera.dollyZoom??20)-(before.camera.dollyZoom??20))*t};
  })();
  const makeFrame = (time:number, layerSnapshot:Layer[]=animatedLayers, cameraSnapshot:CameraTransform=animatedCamera):Keyframe => ({
    id:uid(),time:Number(time.toFixed(2)),
    layers:Object.fromEntries(layerSnapshot.map(layer=>[layer.id,{x:layer.x,y:layer.y,z:layer.z,scale:layer.scale,scaleX:layer.scaleX??1,scaleY:layer.scaleY??1,scaleZ:layer.scaleZ??1,rotation:layer.rotation,opacity:layer.opacity}])),
    camera:{...cameraSnapshot}
  });
  const writeKeyframe = (frame:Keyframe) => setKeyframes(prev=>[...prev.filter(item=>Math.abs(item.time-frame.time)>0.015),frame].sort((a,b)=>a.time-b.time));
  const addKeyframe = () => { recordHistory(); const frame=makeFrame(playhead,animatedLayers,animatedCamera); setKeyframes(prev=>[...prev.filter(item=>Math.abs(item.time-frame.time)>0.015),frame].sort((x,y)=>x.time-y.time)); setSelectedKeyframeId(frame.id); setLiveEditTime(null); setPlaying(false); };
  const selectedKeyframe = keyframes.find(frame=>frame.id===selectedKeyframeId) ?? null;
  const selectedFx:LayerFx={...DEFAULT_LAYER_FX,...(selected?.fx||{})};
  const updateSelectedFx=(patch:Partial<LayerFx>)=>{if(selected)updateSelected({fx:{...DEFAULT_LAYER_FX,...(selected.fx||{}),...patch}});};
  const applyLayerAnimationPreset=(preset:'fade'|'zoom'|'slide'|'float'|'rotate'|'pulse'|'shake')=>{
    if(!selected)return;recordHistory();
    const startTime=Math.min(Math.max(0,playhead),Math.max(0,duration-1));
    const endTime=Math.min(duration,startTime+Math.min(2,Math.max(.5,duration-startTime)));
    const base:Transform={x:selected.x,y:selected.y,z:selected.z,scale:selected.scale,scaleX:selected.scaleX??1,scaleY:selected.scaleY??1,scaleZ:selected.scaleZ??1,rotation:selected.rotation,opacity:selected.opacity};
    const from={...base},to={...base};
    if(preset==='fade'){from.opacity=0;to.opacity=base.opacity;}
    if(preset==='zoom'){from.scale=base.scale*.65;to.scale=base.scale;}
    if(preset==='slide'){from.x=base.x-1.25;to.x=base.x;}
    if(preset==='float'){from.y=base.y-.35;to.y=base.y+.35;}
    if(preset==='rotate'){from.rotation=base.rotation-22;to.rotation=base.rotation+22;}
    if(preset==='pulse'){from.scale=base.scale*.82;to.scale=base.scale*1.12;}
    if(preset==='shake'){from.rotation=base.rotation-7;to.rotation=base.rotation+7;}
    const first=makeFrame(startTime,animatedLayers,animatedCamera),last=makeFrame(endTime,animatedLayers,animatedCamera);
    first.layers={[selected.id]:from};last.layers={[selected.id]:to};
    setKeyframes(prev=>{const merge=(frame:Keyframe)=>{const old=prev.find(item=>Math.abs(item.time-frame.time)<.015);return old?{...old,layers:{...old.layers,[selected.id]:frame.layers[selected.id]}}:frame;};return [...prev.filter(item=>Math.abs(item.time-first.time)>.015&&Math.abs(item.time-last.time)>.015),merge(first),merge(last)].sort((x,y)=>x.time-y.time);});
    setSelectedKeyframeId(last.id);setPlayhead(startTime);setPlaying(false);setLiveEditTime(null);
  };
  const deleteSelectedKeyframe = () => { const target=selectedKeyframe ?? [...keyframes].sort((a,b)=>Math.abs(a.time-playhead)-Math.abs(b.time-playhead))[0] ?? null; if(!target)return; recordHistory(); setKeyframes(prev=>prev.filter(frame=>frame.id!==target.id)); setSelectedKeyframeId(null); };
  const playbackStart = useRef(0);
  useEffect(()=>{ if(tab==='properties') document.querySelector('.properties-panel')?.scrollTo({top:0,behavior:'smooth'}); },[tab,selectedId]);
  useEffect(()=>{ if(!playing)return; playbackStart.current=playhead; let raf=0,last=0,elapsed=0,lastUiUpdate=0; const tick=(now:number)=>{if(!last)last=now;elapsed+=Math.min(.05,(now-last)/1000);last=now;const next=Math.min(duration,playbackStart.current+elapsed);if(now-lastUiUpdate>=1000/30||next>=duration){lastUiUpdate=now;setPlayhead(next);}if(next>=duration){setPlaying(false);return;}raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);return()=>cancelAnimationFrame(raf);},[playing,duration]);

  // Place new artwork at the centre of the currently visible composition, on its own Z plane.
  // The camera looks toward (animatedCamera.x, animatedCamera.y, 0); account for orbit so
  // the centre-screen ray still intersects the new layer at its actual depth.
  const getLayerSpawnPosition = (z:number) => {
    const yaw=THREE.MathUtils.degToRad(animatedCamera.yaw??0);
    const pitch=THREE.MathUtils.degToRad(THREE.MathUtils.clamp(animatedCamera.pitch??0,-80,80));
    const cosYaw=Math.max(0.15,Math.cos(yaw));
    return {
      x:animatedCamera.x - z*Math.tan(yaw),
      y:animatedCamera.y + z*Math.tan(pitch)/cosYaw
    };
  };

  const beginLyricDrag=(e:any,layer:Layer,mode:'move'|'left'|'right')=>{e.preventDefault();e.stopPropagation();recordHistory();setPlaying(false);setSelectedId(layer.id);setTab('animation');const rail=e.currentTarget.closest('.lyrics-track-rail') as HTMLElement;const rect=rail.getBoundingClientRect();lyricDragRef.current={id:layer.id,mode,startX:e.clientX,originalStart:layer.lyricStart??0,originalDuration:layer.lyricDuration??lyricsLineDuration,railWidth:rect.width};e.currentTarget.setPointerCapture(e.pointerId);};
  const lyricDragRafRef=useRef<number|null>(null);
  const lyricPendingXRef=useRef<number|null>(null);
  const applyLyricDrag=()=>{const drag=lyricDragRef.current,x=lyricPendingXRef.current;if(!drag||x===null)return;lyricPendingXRef.current=null;const delta=(x-drag.startX)/Math.max(1,drag.railWidth)*duration;setLayers(prev=>{const index=prev.findIndex(layer=>layer.id===drag.id);if(index<0)return prev;const layer=prev[index];let start=drag.originalStart,d=drag.originalDuration;if(drag.mode==='move')start=Math.max(0,Math.min(duration-d,drag.originalStart+delta));if(drag.mode==='left'){const end=drag.originalStart+drag.originalDuration;start=Math.max(0,Math.min(end-.25,drag.originalStart+delta));d=end-start;}if(drag.mode==='right')d=Math.max(.25,Math.min(duration-drag.originalStart,drag.originalDuration+delta));const next=prev.slice();next[index]={...layer,lyricStart:start,lyricDuration:d};return next;});};
  const moveLyricDrag=(e:any)=>{if(!lyricDragRef.current||!e.buttons)return;lyricPendingXRef.current=e.clientX;if(lyricDragRafRef.current===null)lyricDragRafRef.current=requestAnimationFrame(()=>{lyricDragRafRef.current=null;applyLyricDrag();});};
  const endLyricDrag=()=>{if(lyricDragRafRef.current!==null){cancelAnimationFrame(lyricDragRafRef.current);lyricDragRafRef.current=null;}applyLyricDrag();lyricDragRef.current=null;lyricPendingXRef.current=null;};
  const addLyricsToScene=()=>{
    const lines=lyricsDraft.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    if(!lines.length)return;
    recordHistory();
    const base=Math.max(playhead,...layers.filter(layer=>layer.lyricStart!==undefined).map(layer=>(layer.lyricStart??0)+(layer.lyricDuration??lyricsLineDuration)+lyricsGap));
    const made:Layer[]=lines.map((line,index)=>{
      const start=base+index*(lyricsLineDuration+lyricsGap);
      const font=lyricsFont,size=lyricsSize,color=lyricsColor;
      const textUrl=renderTextArtwork(line,font,size,color,true,false,'center','#000000',0,{shadowColor:'#000000',shadowBlur:12,verticalAlign:'middle'});
      const z=layers.length*.02+index*.001;
      return {id:uid(),name:'Lyric '+String(index+1).padStart(2,'0'),fileName:'lyric-line.png',url:textUrl,...getLayerSpawnPosition(z),z,scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1,textContent:line,textFont:font,textSize:size,textColor:color,textBold:true,textItalic:false,textAlign:'center',textStroke:'#000000',textStrokeWidth:0,textLetterSpacing:0,textLineSpacing:1.18,textShadowColor:'#000000',textShadowBlur:12,textShadowY:0,textBackground:'#080a12',textBackgroundOpacity:0,textBackgroundPadding:28,textBackgroundRadius:18,textVerticalAlign:'middle',textUppercase:false,lyricStart:start,lyricDuration:lyricsLineDuration} as Layer;
    });
    setLayers(prev=>[...prev,...made]);setSelectedId(made[0]?.id??null);setTab('layers');setLyricsOpen(false);setPlayhead(base);setDuration(v=>Math.max(v,base+lines.length*(lyricsLineDuration+lyricsGap)));
  };
  const addTextLayer = () => {
    recordHistory();
    const text='Your Text';
    const font='Arial', size=96, color='#ffffff';
    const layer:Layer={id:uid(),name:'Text',fileName:'text-layer.png',url:renderTextArtwork(text,font,size,color,true,false,'center','#000000',0),...getLayerSpawnPosition(layers.length*.02),z:layers.length*.02,scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1,textContent:text,textFont:font,textSize:size,textColor:color,textBold:true,textItalic:false,textAlign:'center',textStroke:'#000000',textStrokeWidth:0,textLetterSpacing:0,textLineSpacing:1.18,textShadowColor:'#000000',textShadowBlur:0,textShadowY:0,textBackground:'#080a12',textBackgroundOpacity:0,textBackgroundPadding:28,textBackgroundRadius:18,textVerticalAlign:'middle',textUppercase:false};
    setLayers(prev=>[...prev,layer]);setSelectedId(layer.id);setTab('properties');
  };
  const updateTextLayer = (patch:Partial<Layer>) => {
    if(!selected?.textContent && selected?.textContent!=='')return;
    const next={...selected,...patch};
    const url=renderTextArtwork(next.textContent??'Text',next.textFont??'Arial',next.textSize??96,next.textColor??'#ffffff',next.textBold??false,next.textItalic??false,next.textAlign??'center',next.textStroke??'#000000',next.textStrokeWidth??0,{letterSpacing:next.textLetterSpacing??0,lineSpacing:next.textLineSpacing??1.18,shadowColor:next.textShadowColor??'#000000',shadowBlur:next.textShadowBlur??0,shadowY:next.textShadowY??0,background:next.textBackground??'#080a12',backgroundOpacity:next.textBackgroundOpacity??0,backgroundPadding:next.textBackgroundPadding??28,backgroundRadius:next.textBackgroundRadius??18,verticalAlign:next.textVerticalAlign??'middle',uppercase:next.textUppercase??false});
    updateLayer(selected.id,{...patch,url});
  };
  const runAISplit = async () => {
    // Android Chrome may ignore click/change on a detached file input.
    // Mount it briefly so the native picker reliably returns the chosen file.
    setAiSplitLoading('Choose an image…');
    const input=document.createElement('input');
    input.type='file';
    input.accept='image/*';
    input.setAttribute('aria-label','Choose image for AI Split');
    input.style.position='fixed';
    input.style.left='-10000px';
    input.style.top='0';
    document.body.appendChild(input);
    const cleanupPicker=()=>{if(input.parentNode)input.parentNode.removeChild(input);};
    input.addEventListener('cancel',cleanupPicker,{once:true});
    input.onchange=async()=>{
      console.log('2. File selected');
      cleanupPicker();
      const file=input.files?.[0];
      if(!file)return;
      if(!file.type.startsWith('image/')){setAiSplitLoading('Please choose an image.');return;}
      let sourceUrl:string|undefined;
      let cleanImgURL:string|undefined;
      try{
        sourceUrl=URL.createObjectURL(file);
        const image=new Image();
        image.src=sourceUrl;
        await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('Could not read the selected image.'));});
        if(image.naturalWidth>1280&&splitMode==='auto'){
          setAiSplitLoading('HD image detected. Switch to Quality Mode for a 2-layer split, or use Auto for 6-layer with quality loss.');
          return;
        }
        setAiSplitLoading('Loading AI model…');
        const moduleUrl='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm';
        const {pipeline,env}=await import(/* @vite-ignore */ moduleUrl);
        env.allowLocalModels=false;
        env.allowRemoteModels=true;
        env.remoteHost='https://huggingface.co/';
        env.useBrowserCache=true;
        env.backends.onnx.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
        const reportProgress=(modelName:string)=>(progress:any)=>{
          const rawStatus=String(progress?.status??'downloading');
          const loaded=Number(progress?.loaded),total=Number(progress?.total);
          const percent=Number.isFinite(loaded)&&Number.isFinite(total)&&total>0?' '+Math.round(loaded/total*100)+'%':'';
          if(rawStatus==='ready'){
            console.log('[AI Split] '+modelName+' model file ready');
            setAiSplitLoading('Model ready: '+modelName+' · preparing AI…');
            return;
          }
          console.log('[AI Split] '+modelName+' progress:',rawStatus,loaded,total);
          setAiSplitLoading(modelName+' · '+rawStatus+percent);
        };
        let depthEstimator:any=null;
        if(splitMode==='auto'){
          setAiSplitLoading('Loading depth model…');
          depthEstimator=await pipeline('depth-estimation','Xenova/depth-anything-small-hf',{
            dtype:'q8',revision:'main',progress_callback:reportProgress('Depth')
          });
          console.log('[AI Split] depth model loaded');
        }
        setAiSplitLoading('Loading RMBG model…');
        const bgRemover=await pipeline('image-segmentation','briaai/RMBG-1.4',{
          dtype:'q8',revision:'main',progress_callback:reportProgress('RMBG')
        });
        console.log('[AI Split] RMBG model loaded');
        setAiSplitLoading('Removing the foreground subject…');
        const personSegments=await bgRemover(sourceUrl);
        console.log('[AI Split] RMBG inference complete');
        const personSegment=(Array.isArray(personSegments)?personSegments:[personSegments])[0];
        const personMaskRaw=personSegment?.mask;
        if(!personMaskRaw?.data||!personMaskRaw.width||!personMaskRaw.height)throw new Error('RMBG-1.4 did not return a valid foreground alpha mask. Please retry.');

        const personMaskCanvas=document.createElement('canvas');
        personMaskCanvas.width=personMaskRaw.width;personMaskCanvas.height=personMaskRaw.height;
        const personMaskCtx=personMaskCanvas.getContext('2d',{willReadFrequently:true});
        if(!personMaskCtx)throw new Error('Could not prepare the RMBG foreground mask.');
        const personMaskImage=personMaskCtx.createImageData(personMaskCanvas.width,personMaskCanvas.height);
        for(let i=0;i<personMaskRaw.width*personMaskRaw.height;i++){
          const rawValue=Number(personMaskRaw.data[i]);
          const alpha=Math.max(0,Math.min(255,Math.round(rawValue<=1?rawValue*255:rawValue)));
          const p=i*4;
          personMaskImage.data[p]=255;personMaskImage.data[p+1]=255;personMaskImage.data[p+2]=255;
          personMaskImage.data[p+3]=alpha;
        }
        personMaskCtx.putImageData(personMaskImage,0,0);

        let additions:Layer[]=[];
        if(splitMode==='quality'){
          setAiSplitLoading('Creating full-resolution 2-layer quality split…');
          const w=image.naturalWidth,h=image.naturalHeight;
          const originalCanvas=document.createElement('canvas');originalCanvas.width=w;originalCanvas.height=h;
          const originalCtx=originalCanvas.getContext('2d');
          if(!originalCtx)throw new Error('Could not create original-resolution canvas.');
          originalCtx.drawImage(image,0,0,w,h);
          const backgroundCanvas=document.createElement('canvas');backgroundCanvas.width=w;backgroundCanvas.height=h;
          const backgroundCtx=backgroundCanvas.getContext('2d');
          if(!backgroundCtx)throw new Error('Could not create quality background layer.');
          backgroundCtx.drawImage(image,0,0,w,h);
          const fullMaskCanvas=document.createElement('canvas');fullMaskCanvas.width=w;fullMaskCanvas.height=h;
          const fullMaskCtx=fullMaskCanvas.getContext('2d');
          if(!fullMaskCtx)throw new Error('Could not upscale foreground mask.');
          fullMaskCtx.drawImage(personMaskCanvas,0,0,w,h);
          backgroundCtx.globalCompositeOperation='destination-out';
          backgroundCtx.drawImage(fullMaskCanvas,0,0,w,h);
          backgroundCtx.globalCompositeOperation='source-over';
          const foregroundCanvas=document.createElement('canvas');foregroundCanvas.width=w;foregroundCanvas.height=h;
          const foregroundCtx=foregroundCanvas.getContext('2d');
          if(!foregroundCtx)throw new Error('Could not create foreground layer.');
          foregroundCtx.drawImage(image,0,0,w,h);
          foregroundCtx.globalCompositeOperation='destination-in';
          foregroundCtx.drawImage(fullMaskCanvas,0,0,w,h);
          foregroundCtx.globalCompositeOperation='source-over';
          const toPngBlob=(canvas:HTMLCanvasElement,label:string)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG encoding failed for '+label+'.')),'image/png'));
          const [backgroundBlob,foregroundBlob]=await Promise.all([toPngBlob(backgroundCanvas,'quality background'),toPngBlob(foregroundCanvas,'quality foreground')]);
          const layerZ=[-6,4];
          additions=[
            {id:uid(),name:'Quality · Background',fileName:file.name+' · background',url:URL.createObjectURL(backgroundBlob),...getLayerSpawnPosition(layerZ[0]),z:layerZ[0],scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1},
            {id:uid(),name:'Quality · Foreground',fileName:file.name+' · foreground',url:URL.createObjectURL(foregroundBlob),...getLayerSpawnPosition(layerZ[1]),z:layerZ[1],scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1}
          ];
          console.log('[AI Split] quality mode additions:',additions);
        }else{
        // Build a clean-plate approximation before depth estimation: remove
        // the subject from the original and fill its masked area with blurred
        // surrounding image pixels. The original remains untouched for layer 6.
        const inpaintPerson=async(originalFile:File,maskCanvas:HTMLCanvasElement):Promise<Blob>=>{
          const original=new Image();
          const originalUrl=URL.createObjectURL(originalFile);
          try {
            original.src=originalUrl;
            await new Promise<void>((resolve,reject)=>{original.onload=()=>resolve();original.onerror=()=>reject(new Error('Could not load source image for inpainting.'));});
            const w=original.naturalWidth,h=original.naturalHeight;
            const base=document.createElement('canvas');base.width=w;base.height=h;
            const baseCtx=base.getContext('2d');
            if(!baseCtx)throw new Error('Could not create inpaint canvas.');
            baseCtx.drawImage(original,0,0,w,h);
            const mask=document.createElement('canvas');mask.width=w;mask.height=h;
            const maskCtx=mask.getContext('2d');
            if(!maskCtx)throw new Error('Could not create inpaint mask.');
            maskCtx.drawImage(maskCanvas,0,0,w,h);
            const blurred=document.createElement('canvas');blurred.width=w;blurred.height=h;
            const blurredCtx=blurred.getContext('2d');
            if(!blurredCtx)throw new Error('Could not create blurred background.');
            blurredCtx.filter='blur(22px)';
            blurredCtx.drawImage(original,0,0,w,h);
            blurredCtx.filter='none';
            // Restrict the blurred fill to the foreground mask only.
            blurredCtx.globalCompositeOperation='destination-in';
            blurredCtx.drawImage(mask,0,0,w,h);
            blurredCtx.globalCompositeOperation='source-over';
            baseCtx.drawImage(blurred,0,0,w,h);
            return await new Promise<Blob>((resolve,reject)=>base.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not encode clean plate.')),'image/png'));
          } finally {
            URL.revokeObjectURL(originalUrl);
          }
        };
        setAiSplitLoading('Inpainting subject before depth estimation…');
        const cleanImgBlob=await inpaintPerson(file,personMaskCanvas);
        cleanImgURL=URL.createObjectURL(cleanImgBlob);
        const cleanImage=new Image();
        cleanImage.src=cleanImgURL;
        await new Promise<void>((resolve,reject)=>{cleanImage.onload=()=>resolve();cleanImage.onerror=()=>reject(new Error('Could not load inpainted clean plate.'));});
          setAiSplitLoading('Estimating depth from clean background…');
          console.log('[AI Split] starting depth inference on clean plate');
          const depthResult=await depthEstimator(cleanImgURL);
          console.log('[AI Split] clean-plate depth inference complete');
          const depthRawImage=depthResult?.depth;
          if(!depthRawImage?.data||!depthRawImage.width||!depthRawImage.height)throw new Error('The depth model did not return a valid clean-plate depth image.');


        const sliceWithCleanPlate=async():Promise<Layer[]>=>{
          try {
          if(!depthRawImage||!personMaskRaw)throw new Error('Model returned null');
          console.log('slice start, depth:',depthRawImage.width,depthRawImage.height);
          console.log('mask:',personMaskRaw?.width,personMaskRaw?.height);
          const depthValues=depthRawImage.data as ArrayLike<number>;
          const depthWidth=Number(depthRawImage.width),depthHeight=Number(depthRawImage.height);
          let min=Infinity,max=-Infinity;
          for(let i=0;i<depthValues.length;i++){
            const value=Number(depthValues[i]);
            if(Number.isFinite(value)){min=Math.min(min,value);max=Math.max(max,value);}
          }
          if(!Number.isFinite(min)||!Number.isFinite(max)||max-min<1e-8)throw new Error('The depth map has no usable depth range.');
          // Keep working canvases at the original image resolution.
          const sourceCanvas=document.createElement('canvas');
          sourceCanvas.width=image.naturalWidth;sourceCanvas.height=image.naturalHeight;
          const sourceCtx=sourceCanvas.getContext('2d',{willReadFrequently:true});
          if(!sourceCtx)throw new Error('Could not prepare the source image.');
          sourceCtx.drawImage(image,0,0,sourceCanvas.width,sourceCanvas.height);
          const sourcePixels=sourceCtx.getImageData(0,0,sourceCanvas.width,sourceCanvas.height).data;
          const cleanPlateCanvas=document.createElement('canvas');
          cleanPlateCanvas.width=sourceCanvas.width;cleanPlateCanvas.height=sourceCanvas.height;
          const cleanPlateCtx=cleanPlateCanvas.getContext('2d',{willReadFrequently:true});
          if(!cleanPlateCtx)throw new Error('Could not prepare clean-plate pixels.');
          cleanPlateCtx.drawImage(cleanImage,0,0,cleanPlateCanvas.width,cleanPlateCanvas.height);
          const cleanPlatePixels=cleanPlateCtx.getImageData(0,0,cleanPlateCanvas.width,cleanPlateCanvas.height).data;
          const sourceWidth=image.naturalWidth,sourceHeight=image.naturalHeight;

          // Upscale depth values directly into a source-resolution canvas.
          const depthCanvas=document.createElement('canvas');
          depthCanvas.width=sourceWidth;depthCanvas.height=sourceHeight;
          const depthCtx=depthCanvas.getContext('2d',{willReadFrequently:true});
          if(!depthCtx)throw new Error('Could not create the source-resolution depth map.');
          const depthImage=depthCtx.createImageData(sourceWidth,sourceHeight);
          for(let y=0;y<sourceHeight;y++){
            const sy=Math.min(depthHeight-1,Math.floor(y*depthHeight/sourceHeight));
            for(let x=0;x<sourceWidth;x++){
              const sx=Math.min(depthWidth-1,Math.floor(x*depthWidth/sourceWidth));
              const value=Number(depthValues[sy*depthWidth+sx]);
              const normalized=Math.max(0,Math.min(255,Math.round((value-min)/(max-min)*255)));
              const p=(y*sourceWidth+x)*4;
              depthImage.data[p]=normalized;depthImage.data[p+1]=normalized;depthImage.data[p+2]=normalized;depthImage.data[p+3]=255;
            }
          }
          depthCtx.putImageData(depthImage,0,0);
          const depthPixels=depthCtx.getImageData(0,0,sourceWidth,sourceHeight).data;

          // Upscale RMBG alpha to source size; preserve it for the foreground.
          const fullMaskCanvas=document.createElement('canvas');
          fullMaskCanvas.width=sourceWidth;fullMaskCanvas.height=sourceHeight;
          const fullMaskCtx=fullMaskCanvas.getContext('2d',{willReadFrequently:true});
          if(!fullMaskCtx)throw new Error('Could not upscale the RMBG mask.');
          const fullMaskImage=fullMaskCtx.createImageData(sourceWidth,sourceHeight);
          for(let y=0;y<sourceHeight;y++){
            const sy=Math.min(personMaskRaw.height-1,Math.floor(y*personMaskRaw.height/sourceHeight));
            for(let x=0;x<sourceWidth;x++){
              const sx=Math.min(personMaskRaw.width-1,Math.floor(x*personMaskRaw.width/sourceWidth));
              const rawValue=Number(personMaskRaw.data[sy*personMaskRaw.width+sx]);
              const alpha=Math.max(0,Math.min(255,Math.round(rawValue<=1?rawValue*255:rawValue)));
              const p=(y*sourceWidth+x)*4;
              fullMaskImage.data[p]=255;fullMaskImage.data[p+1]=255;fullMaskImage.data[p+2]=255;fullMaskImage.data[p+3]=alpha;
            }
          }
          fullMaskCtx.putImageData(fullMaskImage,0,0);
          const personAlpha=fullMaskCtx.getImageData(0,0,sourceWidth,sourceHeight).data;

          // Expand the mask edge by about 8 source pixels to remove the RMBG halo.
          const dilatedMaskCanvas=document.createElement('canvas');
          dilatedMaskCanvas.width=sourceWidth;dilatedMaskCanvas.height=sourceHeight;
          const dilatedMaskCtx=dilatedMaskCanvas.getContext('2d',{willReadFrequently:true});
          if(!dilatedMaskCtx)throw new Error('Could not create the expanded foreground mask.');
          dilatedMaskCtx.filter='blur(4px)';
          dilatedMaskCtx.drawImage(fullMaskCanvas,0,0);
          dilatedMaskCtx.filter='none';
          const dilatedMaskPixels=dilatedMaskCtx.getImageData(0,0,sourceWidth,sourceHeight).data;
          const dilatedMask=new Uint8Array(sourceWidth*sourceHeight);
          for(let i=0;i<dilatedMask.length;i++)dilatedMask[i]=dilatedMaskPixels[i*4+3];

          const thresholds=[0,55,110,165,220,255];
          const layerZ=[-6,-3.5,-1.5,0,2,4];
          const created:Layer[]=[];

          // Layers 1–5 contain background only. Any pixel with foreground
          // confidence >= 10 is excluded, removing the person from every depth slice.
          for(let i=0;i<5;i++){
            setAiSplitLoading('Slicing background layer '+(i+1)+' of 6…');
            const lower=thresholds[i],upper=thresholds[i+1];
            const canvas=document.createElement('canvas');
            canvas.width=sourceCanvas.width;canvas.height=sourceCanvas.height;
            const ctx=canvas.getContext('2d',{willReadFrequently:true});
            if(!ctx)throw new Error('Could not create background layer '+(i+1)+'.');
            const output=ctx.createImageData(canvas.width,canvas.height);
            for(let p=0;p<sourcePixels.length;p+=4){
              const depth=depthPixels[p];
              const matches=depth>=lower&&(i===4?depth<=upper:depth<upper);
              output.data[p]=cleanPlatePixels[p];output.data[p+1]=cleanPlatePixels[p+1];output.data[p+2]=cleanPlatePixels[p+2];
              output.data[p+3]=matches?sourcePixels[p+3]:0;
            }
            ctx.putImageData(output,0,0);
            const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('PNG encoding failed for background layer '+(i+1)+'.')),'image/png'));
            const z=layerZ[i];
            created.push({id:uid(),name:'AI Depth '+(i+1),fileName:file.name+' · background '+(i+1),url:URL.createObjectURL(blob),...getLayerSpawnPosition(z),z,scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1});
          }

          // Layer 6 is the original foreground with RMBG's soft alpha applied directly.
          setAiSplitLoading('Creating foreground cutout · layer 6 of 6…');
          const subjectCanvas=document.createElement('canvas');
          subjectCanvas.width=sourceCanvas.width;subjectCanvas.height=sourceCanvas.height;
          const subjectCtx=subjectCanvas.getContext('2d',{willReadFrequently:true});
          if(!subjectCtx)throw new Error('Could not create the foreground cutout.');
          const subjectImage=subjectCtx.createImageData(subjectCanvas.width,subjectCanvas.height);
          for(let p=0;p<sourcePixels.length;p+=4){
            subjectImage.data[p]=sourcePixels[p];subjectImage.data[p+1]=sourcePixels[p+1];subjectImage.data[p+2]=sourcePixels[p+2];
            subjectImage.data[p+3]=Math.round(sourcePixels[p+3]*personAlpha[p+3]/255);
          }
          subjectCtx.putImageData(subjectImage,0,0);
          const subjectBlob=await new Promise<Blob>((resolve,reject)=>subjectCanvas.toBlob(value=>value?resolve(value):reject(new Error('PNG encoding failed for foreground layer.')),'image/png'));
          const subjectZ=layerZ[5];
          created.push({id:uid(),name:'AI Depth 6 · Foreground',fileName:file.name+' · RMBG foreground',url:URL.createObjectURL(subjectBlob),...getLayerSpawnPosition(subjectZ),z:subjectZ,scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1});
          console.log('additions built:',created.length,created);
          if(created.length===0)throw new Error('additions empty');
          console.log('[AI Split] sliceWithCleanPlate created:',created);
          return created;
          } catch(error) {
            console.error('sliceWithCleanPlate CRASHED:',error);
            setAiSplitLoading('Split failed: '+(error instanceof Error?error.message:String(error)));
            throw error;
          }
        };

undCanvas.getContext('2d');
          if(!backgroundCtx)throw new Error('Could not create quality background layer.');
          backgroundCtx.drawImage(image,0,0,w,h);
          const fullMaskCanvas=document.createElement('canvas');fullMaskCanvas.width=w;fullMaskCanvas.height=h;
          const fullMaskCtx=fullMaskCanvas.getContext('2d');
          if(!fullMaskCtx)throw new Error('Could not upscale foreground mask.');
          fullMaskCtx.drawImage(personMaskCanvas,0,0,w,h);
          backgroundCtx.globalCompositeOperation='destination-out';
          backgroundCtx.drawImage(fullMaskCanvas,0,0,w,h);
          backgroundCtx.globalCompositeOperation='source-over';
          const foregroundCanvas=document.createElement('canvas');foregroundCanvas.width=w;foregroundCanvas.height=h;
          const foregroundCtx=foregroundCanvas.getContext('2d');
          if(!foregroundCtx)throw new Error('Could not create foreground layer.');
          foregroundCtx.drawImage(image,0,0,w,h);
          foregroundCtx.globalCompositeOperation='destination-in';
          foregroundCtx.drawImage(fullMaskCanvas,0,0,w,h);
          foregroundCtx.globalCompositeOperation='source-over';
          const toPngBlob=(canvas:HTMLCanvasElement,label:string)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG encoding failed for '+label+'.')),'image/png'));
          const [backgroundBlob,foregroundBlob]=await Promise.all([toPngBlob(backgroundCanvas,'quality background'),toPngBlob(foregroundCanvas,'quality foreground')]);
          const layerZ=[-6,4];
          additions=[
            {id:uid(),name:'Quality · Background',fileName:file.name+' · background',url:URL.createObjectURL(backgroundBlob),...getLayerSpawnPosition(layerZ[0]),z:layerZ[0],scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1},
            {id:uid(),name:'Quality · Foreground',fileName:file.name+' · foreground',url:URL.createObjectURL(foregroundBlob),...getLayerSpawnPosition(layerZ[1]),z:layerZ[1],scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1}
          ];
          console.log('[AI Split] quality mode additions:',additions);
        }else{
        // Build a clean-plate approximation before depth estimation: remove
        // the subject from the original and fill its masked area with blurred
        // surrounding image pixels. The original remains untouched for layer 6.
        const inpaintPerson=async(originalFile:File,maskCanvas:HTMLCanvasElement):Promise<Blob>=>{
          const original=new Image();
          const originalUrl=URL.createObjectURL(originalFile);
          try {
            original.src=originalUrl;
            await new Promise<void>((resolve,reject)=>{original.onload=()=>resolve();original.onerror=()=>reject(new Error('Could not load source image for inpainting.'));});
            const w=original.naturalWidth,h=original.naturalHeight;
            const base=document.createElement('canvas');base.width=w;base.height=h;
            const baseCtx=base.getContext('2d');
            if(!baseCtx)throw new Error('Could not create inpaint canvas.');
            baseCtx.drawImage(original,0,0,w,h);
            const mask=document.createElement('canvas');mask.width=w;mask.height=h;
            const maskCtx=mask.getContext('2d');
            if(!maskCtx)throw new Error('Could not create inpaint mask.');
            maskCtx.drawImage(maskCanvas,0,0,w,h);
            const blurred=document.createElement('canvas');blurred.width=w;blurred.height=h;
            const blurredCtx=blurred.getContext('2d');
            if(!blurredCtx)throw new Error('Could not create blurred background.');
            blurredCtx.filter='blur(22px)';
            blurredCtx.drawImage(original,0,0,w,h);
            blurredCtx.filter='none';
            // Restrict the blurred fill to the foreground mask only.
            blurredCtx.globalCompositeOperation='destination-in';
            blurredCtx.drawImage(mask,0,0,w,h);
            blurredCtx.globalCompositeOperation='source-over';
            baseCtx.drawImage(blurred,0,0,w,h);
            return await new Promise<Blob>((resolve,reject)=>base.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not encode clean plate.')),'image/png'));
          } finally {
            URL.revokeObjectURL(originalUrl);
          }
        };
        setAiSplitLoading('Inpainting subject before depth estimation…');
        const cleanImgBlob=await inpaintPerson(file,personMaskCanvas);
        cleanImgURL=URL.createObjectURL(cleanImgBlob);
        const cleanImage=new Image();
        cleanImage.src=cleanImgURL;
        await new Promise<void>((resolve,reject)=>{cleanImage.onload=()=>resolve();cleanImage.onerror=()=>reject(new Error('Could not load inpainted clean plate.'));});
          setAiSplitLoading('Estimating depth from clean background…');
          console.log('[AI Split] starting depth inference on clean plate');
          const depthResult=await depthEstimator(cleanImgURL);
          console.log('[AI Split] clean-plate depth inference complete');
          const depthRawImage=depthResult?.depth;
          if(!depthRawImage?.data||!depthRawImage.width||!depthRawImage.height)throw new Error('The depth model did not return a valid clean-plate depth image.');


        const sliceWithCleanPlate=async():Promise<Layer[]>=>{
          try {
          if(!depthRawImage||!personMaskRaw)throw new Error('Model returned null');
          console.log('slice start, depth:',depthRawImage.width,depthRawImage.height);
          console.log('mask:',personMaskRaw?.width,personMaskRaw?.height);
          const depthValues=depthRawImage.data as ArrayLike<number>;
          const depthWidth=Number(depthRawImage.width),depthHeight=Number(depthRawImage.height);
          let min=Infinity,max=-Infinity;
          for(let i=0;i<depthValues.length;i++){
            const value=Number(depthValues[i]);
            if(Number.isFinite(value)){min=Math.min(min,value);max=Math.max(max,value);}
          }
          if(!Number.isFinite(min)||!Number.isFinite(max)||max-min<1e-8)throw new Error('The depth map has no usable depth range.');
          // Keep working canvases at the original image resolution.
          const sourceCanvas=document.createElement('canvas');
          sourceCanvas.width=image.naturalWidth;sourceCanvas.height=image.naturalHeight;
          const sourceCtx=sourceCanvas.getContext('2d',{willReadFrequently:true});
          if(!sourceCtx)throw new Error('Could not prepare the source image.');
          sourceCtx.drawImage(image,0,0,sourceCanvas.width,sourceCanvas.height);
          const sourcePixels=sourceCtx.getImageData(0,0,sourceCanvas.width,sourceCanvas.height).data;
          const cleanPlateCanvas=document.createElement('canvas');
          cleanPlateCanvas.width=sourceCanvas.width;cleanPlateCanvas.height=sourceCanvas.height;
          const cleanPlateCtx=cleanPlateCanvas.getContext('2d',{willReadFrequently:true});
          if(!cleanPlateCtx)throw new Error('Could not prepare clean-plate pixels.');
          cleanPlateCtx.drawImage(cleanImage,0,0,cleanPlateCanvas.width,cleanPlateCanvas.height);
          const cleanPlatePixels=cleanPlateCtx.getImageData(0,0,cleanPlateCanvas.width,cleanPlateCanvas.height).data;
          const sourceWidth=image.naturalWidth,sourceHeight=image.naturalHeight;

          // Upscale depth values directly into a source-resolution canvas.
          const depthCanvas=document.createElement('canvas');
          depthCanvas.width=sourceWidth;depthCanvas.height=sourceHeight;
          const depthCtx=depthCanvas.getContext('2d',{willReadFrequently:true});
          if(!depthCtx)throw new Error('Could not create the source-resolution depth map.');
          const depthImage=depthCtx.createImageData(sourceWidth,sourceHeight);
          for(let y=0;y<sourceHeight;y++){
            const sy=Math.min(depthHeight-1,Math.floor(y*depthHeight/sourceHeight));
            for(let x=0;x<sourceWidth;x++){
              const sx=Math.min(depthWidth-1,Math.floor(x*depthWidth/sourceWidth));
              const value=Number(depthValues[sy*depthWidth+sx]);
              const normalized=Math.max(0,Math.min(255,Math.round((value-min)/(max-min)*255)));
              const p=(y*sourceWidth+x)*4;
              depthImage.data[p]=normalized;depthImage.data[p+1]=normalized;depthImage.data[p+2]=normalized;depthImage.data[p+3]=255;
            }
          }
          depthCtx.putImageData(depthImage,0,0);
          const depthPixels=depthCtx.getImageData(0,0,sourceWidth,sourceHeight).data;

          // Upscale RMBG alpha to source size; preserve it for the foreground.
          const fullMaskCanvas=document.createElement('canvas');
          fullMaskCanvas.width=sourceWidth;fullMaskCanvas.height=sourceHeight;
          const fullMaskCtx=fullMaskCanvas.getContext('2d',{willReadFrequently:true});
          if(!fullMaskCtx)throw new Error('Could not upscale the RMBG mask.');
          const fullMaskImage=fullMaskCtx.createImageData(sourceWidth,sourceHeight);
          for(let y=0;y<sourceHeight;y++){
            const sy=Math.min(personMaskRaw.height-1,Math.floor(y*personMaskRaw.height/sourceHeight));
            for(let x=0;x<sourceWidth;x++){
              const sx=Math.min(personMaskRaw.width-1,Math.floor(x*personMaskRaw.width/sourceWidth));
              const rawValue=Number(personMaskRaw.data[sy*personMaskRaw.width+sx]);
              const alpha=Math.max(0,Math.min(255,Math.round(rawValue<=1?rawValue*255:rawValue)));
              const p=(y*sourceWidth+x)*4;
              fullMaskImage.data[p]=255;fullMaskImage.data[p+1]=255;fullMaskImage.data[p+2]=255;fullMaskImage.data[p+3]=alpha;
            }
          }
          fullMaskCtx.putImageData(fullMaskImage,0,0);
          const personAlpha=fullMaskCtx.getImageData(0,0,sourceWidth,sourceHeight).data;

          // Expand the mask edge by about 8 source pixels to remove the RMBG halo.
          const dilatedMaskCanvas=document.createElement('canvas');
          dilatedMaskCanvas.width=sourceWidth;dilatedMaskCanvas.height=sourceHeight;
          const dilatedMaskCtx=dilatedMaskCanvas.getContext('2d',{willReadFrequently:true});
          if(!dilatedMaskCtx)throw new Error('Could not create the expanded foreground mask.');
          dilatedMaskCtx.filter='blur(4px)';
          dilatedMaskCtx.drawImage(fullMaskCanvas,0,0);
          dilatedMaskCtx.filter='none';
          const dilatedMaskPixels=dilatedMaskCtx.getImageData(0,0,sourceWidth,sourceHeight).data;
          const dilatedMask=new Uint8Array(sourceWidth*sourceHeight);
          for(let i=0;i<dilatedMask.length;i++)dilatedMask[i]=dilatedMaskPixels[i*4+3];

          const thresholds=[0,55,110,165,220,255];
          const layerZ=[-6,-3.5,-1.5,0,2,4];
          const created:Layer[]=[];

          // Layers 1–5 contain background only. Any pixel with foreground
          // confidence >= 10 is excluded, removing the person from every depth slice.
          for(let i=0;i<5;i++){
            setAiSplitLoading('Slicing background layer '+(i+1)+' of 6…');
            const lower=thresholds[i],upper=thresholds[i+1];
            const canvas=document.createElement('canvas');
            canvas.width=sourceCanvas.width;canvas.height=sourceCanvas.height;
            const ctx=canvas.getContext('2d',{willReadFrequently:true});
            if(!ctx)throw new Error('Could not create background layer '+(i+1)+'.');
            const output=ctx.createImageData(canvas.width,canvas.height);
            for(let p=0;p<sourcePixels.length;p+=4){
              const depth=depthPixels[p];
              const matches=depth>=lower&&(i===4?depth<=upper:depth<upper);
              output.data[p]=cleanPlatePixels[p];output.data[p+1]=cleanPlatePixels[p+1];output.data[p+2]=cleanPlatePixels[p+2];
              output.data[p+3]=matches?sourcePixels[p+3]:0;
            }
            ctx.putImageData(output,0,0);
            const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('PNG encoding failed for background layer '+(i+1)+'.')),'image/png'));
            const z=layerZ[i];
            created.push({id:uid(),name:'AI Depth '+(i+1),fileName:file.name+' · background '+(i+1),url:URL.createObjectURL(blob),...getLayerSpawnPosition(z),z,scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1});
          }

          // Layer 6 is the original foreground with RMBG's soft alpha applied directly.
          setAiSplitLoading('Creating foreground cutout · layer 6 of 6…');
          const subjectCanvas=document.createElement('canvas');
          subjectCanvas.width=sourceCanvas.width;subjectCanvas.height=sourceCanvas.height;
          const subjectCtx=subjectCanvas.getContext('2d',{willReadFrequently:true});
          if(!subjectCtx)throw new Error('Could not create the foreground cutout.');
          const subjectImage=subjectCtx.createImageData(subjectCanvas.width,subjectCanvas.height);
          for(let p=0;p<sourcePixels.length;p+=4){
            subjectImage.data[p]=sourcePixels[p];subjectImage.data[p+1]=sourcePixels[p+1];subjectImage.data[p+2]=sourcePixels[p+2];
            subjectImage.data[p+3]=Math.round(sourcePixels[p+3]*personAlpha[p+3]/255);
          }
          subjectCtx.putImageData(subjectImage,0,0);
          const subjectBlob=await new Promise<Blob>((resolve,reject)=>subjectCanvas.toBlob(value=>value?resolve(value):reject(new Error('PNG encoding failed for foreground layer.')),'image/png'));
          const subjectZ=layerZ[5];
          created.push({id:uid(),name:'AI Depth 6 · Foreground',fileName:file.name+' · RMBG foreground',url:URL.createObjectURL(subjectBlob),...getLayerSpawnPosition(subjectZ),z:subjectZ,scale:1,rotation:0,visible:true,locked:false,opacity:100,width:0,height:0,motionX:0,motionY:0,motionRotation:0,motionSpeed:1});
          console.log('additions built:',created.length,created);
          if(created.length===0)throw new Error('additions empty');
          console.log('[AI Split] sliceWithCleanPlate created:',created);
          return created;
          } catch(error) {
            console.error('sliceWithCleanPlate CRASHED:',error);
            setAiSplitLoading('Split failed: '+(error instanceof Error?error.message:String(error)));
            throw error;
          }
        };

        }

        // Await the complete six-layer generation before mutating editor state.
        console.log('3. Before sliceWithCleanPlate');
        const additions:Layer[]=await sliceWithCleanPlate();
        console.log('additions:',additions);
        console.log('[AI Split] additions:',additions);
        const expectedLayers=splitMode==='quality'?2:6;
        if(!Array.isArray(additions)||additions.length!==expectedLayers) {
          throw new Error('AI Split generated '+(additions?.length??0)+' layers; expected '+expectedLayers+'.');
        }
        for(const [index,layer] of additions.entries()) {
          if(!layer.id||typeof layer.url!=='string'||!layer.url.startsWith('blob:')||typeof layer.z!=='number'||typeof layer.visible!=='boolean') {
            throw new Error('Generated layer '+(index+1)+' is missing required Layer fields or a valid image URL.');
          }
        }
        recordHistory();
        setLayers(prev=>{
          const next=[...prev,...additions];
          console.log('[AI Split] setLayers:',{before:prev.length,added:additions.length,after:next.length});
          return next;
        });
        console.log('4. After setLayers called');
        setSelectedId(additions[splitMode==='quality'?1:3]?.id??additions[0]?.id??null);
        setTab('properties');
        setAiSplitLoading('AI Split complete · '+expectedLayers+' layers added.');
      }catch(error){
        console.error('AI Split failed:',error);
        setAiSplitLoading('AI Split failed: '+(error instanceof Error?error.message:String(error)));
      }finally{
        if(sourceUrl)URL.revokeObjectURL(sourceUrl);
        if(cleanImgURL)URL.revokeObjectURL(cleanImgURL);
      }
    };
    console.log('1. AI Split clicked');
    input.click();
  };
  const importFiles = (files: FileList | null) => {
    if(files?.length)recordHistory();
    if (!files) return;
    const additions: Layer[] = Array.from(files).filter(file => file.type.startsWith('image/') || file.type.startsWith('video/')).map(file => ({
      id: uid(), name: (() => { const base=file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g,' ').trim(); return /^file[_\s-]*[a-f0-9]{12,}$/i.test(base) ? 'Image ' + (layers.length + 1) : (base || 'Image ' + (layers.length + 1)); })(), fileName: file.name,
      url: URL.createObjectURL(file), isVideo:file.type.startsWith('video/'), ...getLayerSpawnPosition(layers.length * 0.02), z: layers.length * 0.02,
      scale: 1, rotation: 0, visible: true, locked: false, opacity: 100, width: 0, height: 0,
      motionX: 0, motionY: 0, motionRotation: 0, motionSpeed: 1
    }));
    setLayers(prev => [...prev, ...additions]);
    if (additions[0]) { setSelectedId(additions[0].id); setTab('properties'); }
  };
  const uploadToSlot = (slot:number, file:File) => {
    if(!file.type.startsWith('image/') && !file.type.startsWith('video/')) return;
    recordHistory();
    const slotDepth=[-6,-3.5,-1.5,0,2,4][slot-1];
    const old=layers.find(layer=>layer.slot===slot);
    const base=file.name.replace(/\\.[^.]+$/, '').replace(/[_-]+/g,' ').trim();
    const layer:Layer={
      id:uid(),slot,name:base||('Layer '+slot),fileName:file.name,url:URL.createObjectURL(file),
      isVideo:file.type.startsWith('video/'),...getLayerSpawnPosition(slotDepth),z:slotDepth,scale:1,rotation:0,
      visible:true,locked:false,opacity:100,width:0,height:0,
      motionX:0,motionY:0,motionRotation:0,motionSpeed:1
    };
    setLayers(prev=>[...prev.filter(item=>item.slot!==slot),layer]);
    setSelectedId(layer.id);
    setTab('properties');
  };
  const updateLayer = (id: string, patch: Partial<Layer>) => {
    recordHistory();
    setLiveEditTime(playhead);
    const evaluated = animatedLayers.find(layer => layer.id === id);
    setLayers(prev => prev.map(layer => layer.id === id ? {...layer,...(evaluated ?? {}),...patch} : layer));
  };
  const updateLoopLive=(patch:Partial<Layer>)=>{if(!selectedId)return;setLayers(prev=>prev.map(layer=>layer.id===selectedId?{...layer,...patch}:layer));};
  const updateSelected = (patch: Partial<Layer>) => { if (selectedId) updateLayer(selectedId,patch); };
  const evaluateLayerTransformAt = (layerId:string,time:number):Transform|null => {
    const points=[...keyframes].filter(frame=>frame.layers[layerId]).sort((a,b)=>a.time-b.time);
    if(!points.length)return null;
    const before=[...points].reverse().find(frame=>frame.time<=time)??points[0];
    const after=points.find(frame=>frame.time>=time)??points[points.length-1];
    const a=before.layers[layerId],b=after.layers[layerId],span=after.time-before.time;
    const raw=span<=0?0:Math.max(0,Math.min(1,(time-before.time)/span)),t=raw*raw*(3-2*raw);
    const rotationDelta=THREE.MathUtils.euclideanModulo(b.rotation-a.rotation+180,360)-180;
    return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,scale:a.scale+(b.scale-a.scale)*t,rotation:a.rotation+rotationDelta*t,opacity:a.opacity+(b.opacity-a.opacity)*t};
  };
  const copySelectedMotion = () => {
    if(!selected)return;
    const points=[...keyframes].filter(frame=>frame.layers[selected.id]).sort((a,b)=>a.time-b.time).map(frame=>({time:frame.time,transform:{...frame.layers[selected.id]}}));
    if(points.length<2){setMotionStatus('Add at least two keyframes for this layer first.');return;}
    setMotionClipboard({sourceId:selected.id,sourceName:selected.name,points});
    setMotionStatus(`Copied ${points.length} timeline keyframes.`);
  };
  const pasteMotionToLayers = (targetIds:string[]) => {
    if(!motionClipboard||!targetIds.length)return;
    const points=motionClipboard.points,base=points[0].transform;
    const targets=targetIds.filter(id=>id!==motionClipboard.sourceId&&layers.some(layer=>layer.id===id));
    if(!targets.length){setMotionStatus('Select a different destination layer.');return;}
    recordHistory();
    const next=[...keyframes];
    for(const id of targets){
      const layer=layers.find(item=>item.id===id)!;
      const dest=evaluateLayerTransformAt(id,points[0].time)??{x:layer.x,y:layer.y,z:layer.z,scale:layer.scale,rotation:layer.rotation,opacity:layer.opacity};
      for(const point of points){
        const src=point.transform,rot=THREE.MathUtils.euclideanModulo(src.rotation-base.rotation+180,360)-180;
        const value:Transform={x:dest.x+src.x-base.x,y:dest.y+src.y-base.y,z:dest.z+src.z-base.z,scale:Math.max(.01,dest.scale*(src.scale/Math.max(.01,base.scale))),rotation:dest.rotation+rot,opacity:THREE.MathUtils.clamp(dest.opacity+src.opacity-base.opacity,0,100)};
        const index=next.findIndex(frame=>Math.abs(frame.time-point.time)<=.015);
        if(index>=0)next[index]={...next[index],layers:{...next[index].layers,[id]:value}};
        else {
          const scene=layers.map(item=>({...item,...(evaluateLayerTransformAt(item.id,point.time)??{})}));
          const frame=makeFrame(point.time,scene,animatedCamera);
          next.push({...frame,layers:{...frame.layers,[id]:value}});
        }
      }
    }
    setKeyframes(next.sort((a,b)=>a.time-b.time));
    setMotionStatus(`Pasted ${points.length} keyframes to ${targets.length} layer(s). Starting positions preserved.`);
  };
  const setSelectedDepth = (z:number) => { if(!selectedId)return; recordHistory(); const next=layers.map(layer=>layer.id===selectedId?{...layer,z}:layer); setLayers(next); const existing=keyframes.find(frame=>Math.abs(frame.time-playhead)<=0.015); if(existing){const frame=makeFrame(existing.time,next,cameraTransform);frame.id=existing.id;writeKeyframe(frame);} };
  const beginCameraEdit = () => {
    recordHistory();
    // Start from the evaluated camera at the playhead, then keep every drag update in a ref.
    const start={...animatedCamera};
    cameraTransformRef.current=start;
    setCameraTransform(start);
    setLiveEditTime(playhead);
  };
  const updateCamera = (patch:Partial<CameraTransform>) => {
    const next={...cameraTransformRef.current,...patch};
    cameraTransformRef.current=next;
    setLiveEditTime(playhead);
    setCameraTransform(next);
  };
  const updateDollyZoom = (z:number) => {
    updateCamera({dollyZoom:THREE.MathUtils.clamp(z,5,30)});
  };
  // Editing a property must never create a keyframe implicitly.
  // Only update a keyframe when the playhead is already on an existing marker.
  const commitCurrentKeyframe = () => {
    const existing=keyframes.find(frame=>Math.abs(frame.time-playhead)<=0.015);
    if(existing){
      // Camera controls share the scene keyframe. Preserve every layer track
      // while committing the current camera values, including Dolly Zoom.
      const edited=selectedId?layers.find(layer=>layer.id===selectedId):null;
      const transform:Transform|undefined=edited?{x:edited.x,y:edited.y,z:edited.z,scale:edited.scale,rotation:edited.rotation,opacity:edited.opacity}:undefined;
      setKeyframes(prev=>prev.map(frame=>frame.id===existing.id
        ? {...frame,camera:{...cameraTransformRef.current},layers:transform&&selectedId?{...frame.layers,[selectedId]:transform}:frame.layers}
        : frame));
    }
    // Keep a manual edit active at this playhead when it is not on a keyframe.
    setLiveEditTime(existing ? null : playhead);
  };
  const applyMask = (id: string, blob: Blob) => {
    recordHistory();
    const oldLayer = layers.find(layer => layer.id === id);
    if (!oldLayer) return;
    const url = URL.createObjectURL(blob);
    setLayers(prev => prev.map(layer => layer.id === id
      ? { ...layer, url, fileName: layer.name + '-masked.png' }
      : layer));
    setMaskLayerId(null);
  };
  const removeLayer = (id: string) => {
    recordHistory();
    setLayers(prev => prev.filter(layer=>layer.id!==id));
    setKeyframes(prev => prev.map(frame => { const nextLayers={...frame.layers}; delete nextLayers[id]; return {...frame,layers:nextLayers}; }));
    if(selectedId===id) setSelectedId(null);
  };
  const duplicateLayer = (layer: Layer) => {
    recordHistory();
    const copy={...layer,id:uid(),name:layer.name+' copy',z:layer.z+0.08};
    setLayers(prev=>[...prev,copy]); setSelectedId(copy.id);
  };
  const captureLibraryScene = async () => {
    const imageLayers = await Promise.all(layers.map(async layer => {
      const response = await fetch(layer.url);
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      const { url, ...metadata } = layer;
      return { ...metadata, dataUrl };
    }));
    return { format:'PARALLAX_2_5', version:3, projectName, duration, keyframes, cameraTransform, aspectRatio, layers:imageLayers };
  };
  const saveProject = async () => {
    try {
      const imageLayers = await Promise.all(layers.map(async layer => {
        const response = await fetch(layer.url);
        const blob = await response.blob();
        const dataUrl = await new Promise<string>((resolve,reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        const { url, ...metadata } = layer;
        return { ...metadata, dataUrl };
      }));
      const payload = { format: 'PARALLAX_2_5', version: 3, projectName, duration, keyframes, cameraTransform, aspectRatio, layers: imageLayers };
      const blob = new Blob([JSON.stringify(payload)], {type:'application/json'});
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = (projectName.trim() || 'parallax-project').replace(/[^a-z0-9-_]+/gi,'-') + '.parallax.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      alert('Could not save this project. Try removing very large images and saving again.');
    }
  };
  const renderHighQualityImage = async () => {
    const sourceCanvas=(window as any).__PARALLAX_WORK_CANVAS__ as HTMLCanvasElement|null;
    if(!sourceCanvas){alert('The scene preview is not ready yet.');return;}
    const ratio=ASPECT_RATIOS[aspectRatio]??(9/16);
    const scale=exportResolution==='4K'?2:exportResolution==='2K'?4/3:1;
    const align16=(v:number)=>Math.max(16,Math.floor(v/16)*16);
    let width:number,height:number;
    if(Math.abs(ratio-1)<.001){width=height=align16(1080*scale);}
    else if(ratio>1){width=align16(1920*scale);height=align16(width/ratio);}
    else {width=align16(1080*scale);height=align16(width/ratio);}
    const render=(window as any).__PARALLAX_EXPORT_RENDER__ as ((mode:'start'|'restore'|'frame',width?:number,height?:number,ratio?:number,time?:number)=>void)|undefined;
    if(!render){alert('High-resolution scene renderer is not ready.');return;}
    setRenderingImage(true);setPlaying(false);
    try{
      const waitMotion=(window as any).__PARALLAX_WAIT_MOTION__ as (()=>Promise<void>)|undefined;
      if(waitMotion)await waitMotion();
      await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
      render('start',width,height,ratio);
      render('frame',undefined,undefined,undefined,playhead);
      // Wait for the GPU to finish the high-resolution frame before readback.
      const gl=sourceCanvas.getContext('webgl2')||sourceCanvas.getContext('webgl');
      gl?.finish();
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      const blob:Blob=await new Promise((resolve,reject)=>sourceCanvas.toBlob(value=>value?resolve(value):reject(new Error('PNG rendering returned an empty image.')),'image/png'));
      if(!blob.size)throw new Error('The PNG image is empty.');
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;
      link.download=(projectName.trim()||'parallax-scene').replace(/[^a-z0-9-_]+/gi,'-')+`-${exportResolution}.png`;
      document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),10000);
      alert(`PNG image rendered at ${width} × ${height}.`);
    }catch(error){
      console.error('PARALLAX PNG render failed:',error);
      alert(error instanceof Error?'Image render failed: '+error.message:'Image render failed. Please try again.');
    }finally{
      try{render('restore');}catch{/* keep editor available */}
      setRenderingImage(false);
    }
  };
  const exportVideo = async () => {
    const sourceCanvas = (window as any).__PARALLAX_WORK_CANVAS__ as HTMLCanvasElement | null;
    if (!sourceCanvas) { alert('The WebGL export renderer is not ready yet.'); return; }
    if (keyframes.length < 2) { alert('Add at least two keyframes at different times before exporting a video.'); return; }
    const fps = 30;
    const totalFrames = Math.max(1, Math.ceil(duration * fps));
    const exportRatio = ASPECT_RATIOS[aspectRatio] ?? (9/16);
    const resolutionScale = exportResolution === '4K' ? 2 : exportResolution === '2K' ? 4/3 : 1;
    const portraitShortEdge = 1080 * resolutionScale;
    const landscapeLongEdge = 1920 * resolutionScale;
    const align16 = (value:number) => Math.max(16, Math.floor(value / 16) * 16);
    let width:number, height:number;
    if (Math.abs(exportRatio - 1) < 0.001) width = height = align16(1080 * resolutionScale);
    else if (exportRatio > 1) { width = align16(landscapeLongEdge); height = align16(landscapeLongEdge / exportRatio); }
    else { width = align16(portraitShortEdge); height = align16(portraitShortEdge / exportRatio); }

    let ffmpeg:any=null;
    let progressListener:((event:{progress:number})=>void)|null=null;
    const writtenFiles:string[]=[];
    setExporting(true);
    setExportProgress('Preparing WebGL frame renderer…');
    setPlaying(false);
    try {
      const exportRender = (window as any).__PARALLAX_EXPORT_RENDER__ as ((mode:'start'|'restore'|'frame',width?:number,height?:number,ratio?:number,time?:number)=>void)|undefined;
      if (!exportRender) throw new Error('High-resolution WebGL renderer is not available.');
      const waitMotion=(window as any).__PARALLAX_WAIT_MOTION__ as (()=>Promise<void>)|undefined;
      if(waitMotion) await waitMotion();

      setExportProgress('Loading FFmpeg engine…');
      const runtime=await loadFFmpegRuntime();
      ffmpeg=runtime.ffmpeg;
      progressListener=({progress})=>setExportProgress('Encoding MP4… '+Math.round(Math.max(0,Math.min(1,progress))*100)+'%');
      ffmpeg.on('progress',progressListener);

      exportRender('start',width,height,exportRatio);
      const sortedFrames=[...keyframes].sort((a,b)=>a.time-b.time);
      const updateCameraAtTime=(time:number) => {
        const before=[...sortedFrames].reverse().find(frame=>frame.time<=time)??sortedFrames[0];
        const after=sortedFrames.find(frame=>frame.time>=time)??sortedFrames[sortedFrames.length-1];
        const span=after.time-before.time;
        const raw=span<=0?0:Math.max(0,Math.min(1,(time-before.time)/span));
        const t=raw*raw*(3-2*raw);
        const a=before.camera,b=after.camera;
        const cameraAtTime:CameraTransform={
          x:a.x+(b.x-a.x)*t,
          y:a.y+(b.y-a.y)*t,
          zoom:a.zoom+(b.zoom-a.zoom)*t,
          z:(a.z??20)+((b.z??20)-(a.z??20))*t,
          roll:(a.roll??0)+((b.roll??0)-(a.roll??0))*t,
          yaw:(a.yaw??0)+((b.yaw??0)-(a.yaw??0))*t,
          pitch:(a.pitch??0)+((b.pitch??0)-(a.pitch??0))*t,
          dollyZoom:(a.dollyZoom??20)+((b.dollyZoom??20)-(a.dollyZoom??20))*t
        };
        (window as any).__PARALLAX_EXPORT_CAMERA__=cameraAtTime;
        (window as any).__PARALLAX_EXPORT_CAMERA_TIME__=time;
      };
      const updateLayersAtTime=(time:number) => {
        const before=[...sortedFrames].reverse().find(frame=>frame.time<=time)??sortedFrames[0];
        const after=sortedFrames.find(frame=>frame.time>=time)??sortedFrames[sortedFrames.length-1];
        const span=after.time-before.time;
        const raw=span<=0?0:Math.max(0,Math.min(1,(time-before.time)/span));
        const ease=(value:number)=>value*value*(3-2*value);
        const eased=ease(raw);
        const transforms:Record<string,Transform>={};
        layers.forEach(layer=>{
          const a=before.layers[layer.id],b=after.layers[layer.id];
          if(!a&&!b)return;
          if(!a){transforms[layer.id]=b;return;}
          if(!b){transforms[layer.id]=a;return;}
          const rotationDelta=THREE.MathUtils.euclideanModulo(b.rotation-a.rotation+180,360)-180;
          transforms[layer.id]={
            x:a.x+(b.x-a.x)*eased,
            y:a.y+(b.y-a.y)*eased,
            z:a.z+(b.z-a.z)*eased,
            scale:a.scale+(b.scale-a.scale)*eased,
            scaleX:(a.scaleX??1)+((b.scaleX??1)-(a.scaleX??1))*eased,
            scaleY:(a.scaleY??1)+((b.scaleY??1)-(a.scaleY??1))*eased,
            scaleZ:(a.scaleZ??1)+((b.scaleZ??1)-(a.scaleZ??1))*eased,
            rotation:a.rotation+rotationDelta*eased,
            opacity:a.opacity+(b.opacity-a.opacity)*eased
          };
        });
        (window as any).__PARALLAX_EXPORT_LAYERS__=transforms;
      };

      for(let frameIndex=0;frameIndex<totalFrames;frameIndex++){
        const time=frameIndex/fps;
        updateCameraAtTime(time);
        updateLayersAtTime(time);
        exportRender('frame',undefined,undefined,undefined,time);
        const gl=sourceCanvas.getContext('webgl2')||sourceCanvas.getContext('webgl');
        gl?.finish();
        const frameBlob:Blob=await new Promise((resolve,reject)=>{
          sourceCanvas.toBlob(blob=>blob&&blob.size?resolve(blob):reject(new Error('PNG frame '+frameIndex+' could not be read from the WebGL work canvas.')),'image/png');
        });
        const filename='frame'+String(frameIndex).padStart(5,'0')+'.png';
        await ffmpeg.writeFile(filename,await runtime.fetchFile(frameBlob));
        writtenFiles.push(filename);
        if(frameIndex%3===0||frameIndex===totalFrames-1){
          setExportProgress('Rendering frames '+(frameIndex+1)+' / '+totalFrames);
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }

      setExportProgress('Encoding H.264 MP4…');
      const exitCode=await ffmpeg.exec([
        '-framerate','30',
        '-start_number','0',
        '-i','frame%05d.png',
        '-frames:v',String(totalFrames),
        '-c:v','libx264',
        '-preset','ultrafast',
        '-crf','18',
        '-pix_fmt','yuv420p',
        '-movflags','+faststart',
        'output.mp4'
      ]);
      if(exitCode!==0)throw new Error('FFmpeg could not encode the MP4 (exit code '+exitCode+').');
      const output=await ffmpeg.readFile('output.mp4');
      const videoBlob=new Blob([output],{type:'video/mp4'});
      if(!videoBlob.size)throw new Error('FFmpeg produced an empty MP4 file.');
      const url=URL.createObjectURL(videoBlob);
      const link=document.createElement('a');
      link.href=url;
      link.download=(projectName.trim()||'parallax-scene').replace(/[^a-z0-9-_]+/gi,'-')+'.mp4';
      document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),10000);
      setExportProgress('MP4 export complete.');
    } catch(error) {
      console.error('PARALLAX FFmpeg MP4 export failed:',error);
      alert(error instanceof Error?'MP4 export failed: '+error.message:'MP4 export failed. Please try again.');
    } finally {
      if(ffmpeg&&progressListener)ffmpeg.off('progress',progressListener);
      if(ffmpeg){
        for(const filename of writtenFiles){try{await ffmpeg.deleteFile(filename);}catch{/* already removed */}}
        try{await ffmpeg.deleteFile('output.mp4');}catch{/* no output on failed export */}
      }
      try{((window as any).__PARALLAX_EXPORT_RENDER__ as ((mode:'restore')=>void)|undefined)?.('restore');}catch{/* keep the editor usable */}
      delete (window as any).__PARALLAX_EXPORT_LAYERS__;
      delete (window as any).__PARALLAX_EXPORT_CAMERA_TIME__;
      setExporting(false);
      setPlayhead(0);
      setTimeout(()=>setExportProgress(''),2500);
    }
  };
  const loadProject = async (file: File) => {
    try {
      const payload = JSON.parse(await file.text());
      if (payload.format !== 'PARALLAX_2_5' || !Array.isArray(payload.layers)) throw new Error('This is not a PARALLAX project file.');
      recordHistory();
      const idMap=new Map<string,string>();
      const restored: Layer[] = payload.layers.map((item: any) => {
        if (typeof item.dataUrl !== 'string' || typeof item.name !== 'string') throw new Error('Project contains an invalid media layer.');
        const [header, encoded] = item.dataUrl.split(',');
        const mime = header.match(/data:(.*?);base64/)?.[1] || 'image/png';
        const binary = atob(encoded);
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], {type:mime}));
        const {dataUrl, ...metadata} = item;
        const newId=String(metadata.id||uid());idMap.set(String(item.id),newId);
        return {...metadata, url, id:newId, visible:item.visible !== false, locked:!!item.locked};
      });
      layers.forEach(layer => URL.revokeObjectURL(layer.url));
      setLayers(restored);
      setKeyframes(Array.isArray(payload.keyframes) ? payload.keyframes.map((frame:any)=>({...frame,layers:Object.fromEntries(Object.entries(frame.layers||{}).map(([oldId,value])=>[idMap.get(String(oldId))||String(oldId),value]))})) : []);
      setDuration(Number.isFinite(payload.duration) ? Math.max(1,Math.min(120,payload.duration)) : 10);
      setCameraTransform(payload.cameraTransform && Number.isFinite(payload.cameraTransform.zoom) ? {...payload.cameraTransform,z:Number.isFinite(payload.cameraTransform.z)?payload.cameraTransform.z:20} : {x:0,y:0,zoom:1,z:20});
      setAspectRatio(payload.aspectRatio&&ASPECT_RATIOS[payload.aspectRatio]?payload.aspectRatio:'9:16');
      setPlayhead(0); setPlaying(false);
      setSelectedId(restored[0]?.id ?? null);
      setProjectName(typeof payload.projectName === 'string' ? payload.projectName : 'Imported Scene');
      setTab('layers');
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not open this project file.');
    }
  };

  return <main className="app-shell">
    {lyricsOpen&&<div className="lyrics-modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setLyricsOpen(false);}}><section className="lyrics-modal" role="dialog" aria-modal="true" aria-label="Lyrics Adder"><header><div><b><ListMusic size={17}/> LYRICS ADDER</b><small>Add sequential lyric layers directly to this 2.5D scene</small></div><button onClick={()=>setLyricsOpen(false)} aria-label="Close">×</button></header><textarea value={lyricsDraft} onChange={e=>setLyricsDraft(e.target.value)} rows={7} placeholder={'Paste lyrics here — one line per row…\nEach line becomes its own scene layer.'}/><div className="lyrics-modal-grid"><label>Font<select value={lyricsFont} onChange={e=>setLyricsFont(e.target.value)}><option>Georgia</option><option>Arial</option><option>Times New Roman</option><option>Trebuchet MS</option><option>Impact</option><option>Verdana</option></select></label><label>Font size <b>{lyricsSize}</b><input type="range" min="36" max="150" step="2" value={lyricsSize} onChange={e=>setLyricsSize(+e.target.value)}/></label><label>Text colour<input type="color" value={lyricsColor} onChange={e=>setLyricsColor(e.target.value)}/></label><label>Line duration <b>{lyricsLineDuration.toFixed(1)}s</b><input type="range" min="1" max="8" step=".1" value={lyricsLineDuration} onChange={e=>setLyricsLineDuration(+e.target.value)}/></label><label>Gap between lines <b>{lyricsGap.toFixed(1)}s</b><input type="range" min="0" max="2" step=".1" value={lyricsGap} onChange={e=>setLyricsGap(+e.target.value)}/></label></div><footer><span>{lyricsDraft.split(/\r?\n/).filter(line=>line.trim()).length} separate scene layers</span><button onClick={addLyricsToScene} disabled={!lyricsDraft.trim()}><Plus size={15}/> Add lyrics to scene</button></footer></section></div>}

    <header className="topbar">
      <div className="brand"><div className="brand-mark">P</div><div><b>PARALLAX</b><small>2.5 CINEMATIC STUDIO</small></div></div>
      <div className="project-title"><input value={projectName} onChange={e=>setProjectName(e.target.value)} aria-label="Project name"/><span className="saved-dot"/><small>SESSION</small></div>
      <div className="top-actions"><button className="icon-btn" title="Open PARALLAX project" onClick={()=>projectFileRef.current?.click()}><FolderOpen size={17}/></button><button className="icon-btn" title="Open content library" aria-label="Open content library" onClick={()=>setLibraryOpen(true)}><Layers3 size={17}/></button><button className="icon-btn" title="Save project JSON" onClick={saveProject}><Download size={17}/></button><button className="icon-btn mobile-hidden" title="Undo" aria-label="Undo" disabled={undoStack.current.length===0} onClick={undo}><Undo2 size={17}/></button><button className="icon-btn mobile-hidden" title="Redo" aria-label="Redo" disabled={redoStack.current.length===0} onClick={redo}><Redo2 size={17}/></button><label className="format-control export-resolution-control"><span>EXPORT</span><select className="format-select" value={exportResolution} onChange={e=>setExportResolution(e.target.value as '1080p'|'2K'|'4K')} aria-label="Export resolution"><option value="1080p">1080p</option><option value="2K">2K</option><option value="4K">4K</option></select></label><button className="export-btn image-render-btn" onClick={renderHighQualityImage} disabled={renderingImage} title={`Render PNG at ${exportResolution}`}><ImageIcon size={15}/>{renderingImage?'Rendering…':'Render Image'}</button><button className="export-btn" onClick={exportVideo} disabled={exporting||renderingImage} title={`Export MP4 at ${exportResolution}`}><Film size={15}/>{exporting?'Exporting…':'Export Video'}</button></div>
    </header>
    {exporting && <div role="status" aria-live="polite" style={{position:'fixed',zIndex:10000,top:72,left:'50%',transform:'translateX(-50%)',maxWidth:'calc(100vw - 24px)',padding:'10px 16px',borderRadius:12,background:'#171923',border:'1px solid #514b72',color:'#f4f0ff',fontSize:13,boxShadow:'0 8px 28px rgba(0,0,0,.35)',whiteSpace:'nowrap'}}>{exportProgress}</div>}
    <div className="workspace">
      <aside className="left-rail">
        <button className="rail-item active" onClick={()=>setTab('layers')} title="Return to scene layers"><Move3D/><span>Scene</span></button>
        <button className="rail-item" onClick={()=>setTab('layers')}><Layers3/><span>Layers</span></button>
        <button className="rail-item" onClick={()=>fileRef.current?.click()}><ImageIcon/><span>Media</span></button>
        <button className="rail-item" onClick={()=>setTab('properties')}><SlidersHorizontal/><span>Adjust</span></button>
        <button className={'rail-item '+(tab==='fx'?'active':'')} onClick={()=>setTab('fx')}><Sparkles/><span>FX</span></button>
        <button className={'rail-item '+(tab==='environment'?'active':'')} onClick={()=>setTab('environment')}><Waves/><span>World</span></button>
        <div className="rail-bottom"><button className="rail-item" onClick={()=>setSettingsOpen(true)}><Settings2/><span>Settings</span></button></div>
      </aside>
      <section className="editor-main">
        <div className="scene-toolbar"><div><span className="eyebrow">SCENE EDITOR</span><strong>Composition</strong></div><div className="toolbar-right"><button type="button" className="wide-secondary text-add-button" onClick={addTextLayer}>＋ Add Text</button><button type="button" className="wide-secondary lyrics-add-button" onClick={()=>setLyricsOpen(true)}><ListMusic size={14}/> Lyrics Adder</button><label className="format-control"><span>FORMAT</span><select className="format-select" value={aspectRatio} onChange={e=>{recordHistory();setAspectRatio(e.target.value);setCameraTransform(v=>({...v,x:0,y:0,z:20,zoom:1,roll:0}));}} aria-label="Composition aspect ratio">{Object.keys(ASPECT_RATIOS).map(r=><option key={r} value={r}>{r} {r==='9:16'?'Portrait':r==='16:9'?'Landscape':r==='1:1'?'Square':r==='4:5'?'Portrait':'Portrait'}</option>)}</select></label><button type="button" className="fit-toolbar-btn" title="Fit composition to canvas" onClick={()=>{const reset={x:0,y:0,zoom:1,z:20,roll:0,yaw:0,pitch:0,dollyZoom:20};cameraTransformRef.current=reset;setCameraTransform(reset);setLiveEditTime(null);}}><Scan size={14}/><span>FIT</span></button><button className="small-icon" title="Full preview" aria-label="Open full preview" onClick={()=>{const el=document.querySelector(".viewport") as HTMLElement|null;if(!el)return;const request=el.requestFullscreen||((el as any).webkitRequestFullscreen);if(request)request.call(el);else alert("Full-screen preview is not supported by this browser.");}}><Maximize2 size={15}/></button></div></div>
        <Viewport aspectRatio={aspectRatio} layers={animatedLayers} selectedId={selectedId} onSelect={id=>{setSelectedId(id);setTab('properties');}} onMove={(id,x,y)=>updateLayer(id,{x,y})} onMoveEnd={commitCurrentKeyframe} onCameraZoom={zoom=>updateCamera({zoom})} onCameraPan={patch=>updateCamera(patch)} onCameraReset={()=>{const reset={x:0,y:0,zoom:1,z:20,roll:0,yaw:0,pitch:0};cameraTransformRef.current=reset;setCameraTransform(reset);setLiveEditTime(null);}} cameraTransform={animatedCamera} playing={playing} playhead={playhead} windStrength={windStrength} windDirection={windDirection} atmosphere={atmosphere} environment={environment} cameraFx={cameraFx} depthOfField={depthOfField} dofAperture={dofAperture} dofAutoFocus={dofAutoFocus} dofFocusDistance={dofFocusDistance}/>
        <div className="six-layer-dock" aria-label="Six individual scene layer upload slots">
          <div className="six-layer-heading"><b>SCENE DEPTH</b><span>Upload one asset into each layer</span></div>
          <div className="six-layer-buttons">
            {(['Background','Far','Mid','Main','Near','Front'] as const).map((label,index)=>{
              const slot=index+1, item=layers.find(layer=>layer.slot===slot);
              return <button type="button" key={slot} className={'six-layer-slot '+(item?'filled ':'')+(item?.id===selectedId?'active':'')} onClick={()=>{setPendingSlot(slot);slotFileRef.current?.click();}} title={item?label+' · '+item.name+' · tap to replace':'Upload '+label+' layer'}>
                <span className="slot-number">{slot}</span><span className="slot-copy"><b>{label}</b><small>{item?item.name:'＋ Upload'}</small></span><span className="slot-depth">Z {[-6,-3.5,-1.5,0,2,4][index].toFixed(1)}</span>
              </button>;
            })}
          </div>
        </div>
<div className="timeline-panel" aria-label="Animation timeline">
  <div className="timeline-top">
   <div className="timeline-controls">
    <button className="play-btn" onClick={()=>{if(playhead>=duration)setPlayhead(0);setPlaying(v=>!v);}} title={playing?"Pause":"Play"}>{playing?<Pause size={15}/>:<Play size={15} fill="currentColor"/>}</button>
    <button className="timeline-icon" onClick={()=>{setPlaying(false);setPlayhead(0);}} title="Go to start"><SkipBack size={15}/></button>
    <span className="time-readout">{playhead.toFixed(2)}s <i>/</i> {duration.toFixed(1)}s</span>
   </div>
   <div className="timeline-actions">
    <button className="keyframe-btn" onClick={addKeyframe} title="Save the current scene state at this time"><KeyRound size={14}/> + KEYFRAME</button>
    <button className="keyframe-delete-btn" disabled={!keyframes.length} onClick={deleteSelectedKeyframe} title="Delete selected keyframe"><Trash2 size={13}/> DELETE</button>
    <label className="timeline-duration">DURATION <select value={duration} onChange={e=>{recordHistory();setDuration(+e.target.value);setPlayhead(p=>Math.min(p,+e.target.value));setPlaying(false);}}>{[5,10,15,20,30,45,60,90,120].map(v=><option key={v} value={v}>{v}s</option>)}</select></label>
   </div>
  </div>
  <div className="timeline-ruler"><span>0s</span><span>{(duration*.25).toFixed(1)}s</span><span>{(duration*.5).toFixed(1)}s</span><span>{(duration*.75).toFixed(1)}s</span><span>{duration}s</span></div>
  <div className="timeline-scrub">
   <input aria-label="Timeline playhead" type="range" min="0" max={duration} step="0.01" value={playhead} onChange={e=>{setPlaying(false);setPlayhead(+e.target.value);}}/>
   <div className="keyframe-markers">{keyframes.map(frame=><button key={frame.id} className={selectedKeyframeId===frame.id?"selected":""} aria-label={"Select keyframe at "+frame.time.toFixed(2)+" seconds"} title={"Keyframe at "+frame.time.toFixed(2)+"s"} style={{left:(frame.time/duration*100)+"%"}} onClick={()=>{setPlaying(false);setSelectedKeyframeId(frame.id);setPlayhead(frame.time);}}/>)}</div>
  </div>
  <div className="timeline-bottom"><span><CircleDot size={11}/> {keyframes.length} saved</span><span>30 FPS · Smooth motion</span></div>
 </div>
       </section>
      <aside className="inspector">
        <div className="inspector-tabs"><button className={tab==='layers'?'chosen':''} onClick={()=>setTab('layers')}><Layers3 size={15}/> Layers</button><button className={tab==='properties'?'chosen':''} onClick={()=>setTab('properties')}><SlidersHorizontal size={15}/> Properties</button><button className={tab==='animation'?'chosen':''} onClick={()=>setTab('animation')}><Film size={15}/> Animate</button><button className={tab==='fx'?'chosen':''} onClick={()=>setTab('fx')}><Sparkles size={15}/> FX</button><button className={tab==='loop'?'chosen':''} onClick={()=>setTab('loop')}><RotateCcw size={15}/> Loop</button><button className={tab==='environment'?'chosen':''} onClick={()=>setTab('environment')}><Waves size={15}/> World</button></div>
        {tab==='loop' ? <div className="properties-panel loop-panel">
          <div className="panel-heading"><div><span className="eyebrow">CONTINUOUS MOTION</span><strong>Infinite Loop</strong></div><span className="animation-duration">LOOP</span></div>
          {!selected ? <div className="layer-empty"><RotateCcw size={22}/><b>Select a layer first</b><span>Loop animation applies independently to the selected scene layer.</span><button onClick={()=>setTab('layers')}>Choose layer</button></div> : <>
            <div className="fx-target-row"><span className="track-kind image"><RotateCcw size={13}/></span><div><b>{selected.name}</b><small>Repeats continuously while the scene plays</small></div><button type="button" onClick={()=>{recordHistory();updateSelected({loopAxis:'none',loopSpeed:1,loopBrightness:1,loopGlow:0,loopOpacity:100});}}>Reset</button></div>
            <div className="loop-axis-grid">{([['none','Off'],['horizontal','Horizontal 360°'],['vertical','Vertical 360°'],['spin','2D Spin']] as const).map(([value,label])=><button type="button" key={value} className={(selected.loopAxis??'none')===value?'active':''} onClick={()=>{recordHistory();updateSelected({loopAxis:value});}}>{label}</button>)}</div>
            <div className="loop-controls">
              <label className="fx-slider"><span>Loop speed</span><b>{(selected.loopSpeed??1).toFixed(1)}×</b><input type="range" min=".1" max="3" step=".05" value={selected.loopSpeed??1} onPointerDown={()=>recordHistory()} onChange={e=>updateLoopLive({loopSpeed:+e.target.value})}/></label>
              <label className="fx-slider"><span>Brightness</span><b>{Math.round((selected.loopBrightness??1)*100)}%</b><input type="range" min=".5" max="2" step=".01" value={selected.loopBrightness??1} onPointerDown={()=>recordHistory()} onChange={e=>updateLoopLive({loopBrightness:+e.target.value})}/></label>
              <label className="fx-slider"><span>Glow</span><b>{Math.round((selected.loopGlow??0)*100)}%</b><input type="range" min="0" max="1" step=".01" value={selected.loopGlow??0} onPointerDown={()=>recordHistory()} onChange={e=>updateLoopLive({loopGlow:+e.target.value})}/></label>
              <label className="fx-slider"><span>Opacity</span><b>{Math.round(selected.loopOpacity??100)}%</b><input type="range" min="0" max="100" step="1" value={selected.loopOpacity??100} onPointerDown={()=>recordHistory()} onChange={e=>updateLoopLive({loopOpacity:+e.target.value})}/></label>
            </div>
            <p className="loop-help">Loops have no end point. They continue for the full scene duration and are included in image/video rendering.</p>
          </>}
        </div> : tab==='fx' ? <div className="properties-panel fx-panel">
          <div className="panel-heading"><div><span className="eyebrow">SELECTED LAYER ONLY</span><strong>FX Studio</strong></div><span className="fx-active-badge">{selected?selected.name:'NO LAYER'}</span></div>
          <div className="fx-subtabs"><button className={fxSubTab==='effects'?'active':''} onClick={()=>setFxSubTab('effects')}>Effects</button><button className={fxSubTab==='filters'?'active':''} onClick={()=>setFxSubTab('filters')}>Filters</button><button className={fxSubTab==='motion'?'active':''} onClick={()=>setFxSubTab('motion')}>Motion</button></div>
           <div className="camera-control-card">
             <button type="button" className="wide-secondary" onClick={()=>{setAiSplitLoading('');void runAISplit();}} disabled={aiSplitBusy}>✨ AI Split · 1 → 6 Layers</button>
             {aiSplitLoading&&<small className="fx-note" role="status">{aiSplitLoading}</small>}
           </div>
           <div className="camera-control-card"><label className="environment-check"><input type="checkbox" checked={depthOfField} onChange={e=>setDepthOfField(e.target.checked)}/> <b>Depth of Field</b></label><label className="environment-check"><input type="checkbox" checked={dofAutoFocus} onChange={e=>setDofAutoFocus(e.target.checked)} disabled={!depthOfField}/> Auto-focus main subject</label><label className="fx-slider"><span>Focus distance</span><b>{dofAutoFocus?'AUTO':dofFocusDistance.toFixed(1)}</b><input type="range" min="1" max="60" step="0.1" value={dofFocusDistance} onChange={e=>setDofFocusDistance(+e.target.value)} disabled={!depthOfField||dofAutoFocus}/></label><label className="fx-slider"><span>Aperture · blur strength</span><b>{dofAperture.toFixed(4)}</b><input type="range" min="0.0001" max="0.0030" step="0.0001" value={dofAperture} onChange={e=>setDofAperture(+e.target.value)} disabled={!depthOfField}/></label><small className="fx-note">Auto-focus follows the selected layer, then Main or Mid. Live preview only.</small></div>
          {!selected ? <div className="layer-empty"><Sparkles size={22}/><b>Select a layer first</b><span>FX controls apply only to the selected layer.</span><button onClick={()=>setTab('layers')}>Choose layer</button></div> : <>
            <div className="fx-target-row"><span className="track-kind image"><Sparkles size={13}/></span><div><b>{selected.name}</b><small>Independent layer settings</small></div><button type="button" onClick={()=>updateSelected({fx:{...DEFAULT_LAYER_FX}})}>Reset FX</button></div>
            {fxSubTab==='effects' ? <div className="fx-control-list">
              {([['Glow','glow'],['Soft Blur','blur'],['Film Grain','grain'],['Vignette','vignette'],['Glitch','glitch'],['RGB Split','rgbSplit']] as [string,'glow'|'blur'|'grain'|'vignette'|'glitch'|'rgbSplit'][]).map(([label,key])=><label className="fx-slider" key={key}><span>{label}</span><b>{Math.round(selectedFx[key]*100)}%</b><input type="range" min="0" max="1" step=".01" value={selectedFx[key]} onChange={e=>updateSelectedFx({[key]:+e.target.value})}/></label>)}
              <div className="fx-note">Effects are stacked on this layer and included in video export.</div>
            </div> : fxSubTab==='filters' ? <div className="fx-filter-grid">
              {([['none','Original'],['cinematic','Cinematic'],['vintage','Vintage'],['monochrome','B&W'],['warm','Warm'],['cool','Cool'],['teal','Teal & Orange'],['faded','Faded Film'],['dreamy','Dreamy']] as [string,string][]).map(([id,label])=><button type="button" key={id} className={selectedFx.filter===id?'active':''} onClick={()=>updateSelectedFx({filter:id})}><span className={'filter-swatch filter-'+id}/>{label}</button>)}
              <label className="fx-slider fx-filter-intensity"><span>Filter intensity</span><b>{Math.round(selectedFx.filterAmount*100)}%</b><input type="range" min="0" max="1" step=".01" value={selectedFx.filterAmount} onChange={e=>updateSelectedFx({filterAmount:+e.target.value})}/></label>
              {([['Brightness','brightness',.4,1.8,.01],['Contrast','contrast',.5,1.8,.01],['Saturation','saturation',0,2,.01],['Warmth','warmth',-1,1,.01]] as [string,'brightness'|'contrast'|'saturation'|'warmth',number,number,number][]).map(([label,key,min,max,step])=><label className="fx-slider" key={key}><span>{label}</span><b>{selectedFx[key].toFixed(2)}</b><input type="range" min={min} max={max} step={step} value={selectedFx[key]} onChange={e=>updateSelectedFx({[key]:+e.target.value})}/></label>)}
            </div> : <div className="fx-motion-panel">
              <button type="button" className="motion-adder-launch" onClick={()=>setMotionStudioLayerId(selected.id)}><ArrowUpRight size={16}/><span><b>Open Motion Adder</b><small>Paint direction · freeze areas · live deformation</small></span><span>OPEN</span></button>
              {selected.motionMap&&<div className="fx-note">Directional motion is active on this layer. Use the Motion Adder to edit its field.</div>}
              <div className="fx-preset-grid">{([['fade','Fade In'],['zoom','Zoom'],['slide','Slide In'],['float','Float'],['rotate','Slow Rotate'],['pulse','Pulse'],['shake','Shake']] as ['fade'|'zoom'|'slide'|'float'|'rotate'|'pulse'|'shake',string][]).map(([id,label])=><button type="button" key={id} onClick={()=>applyLayerAnimationPreset(id)}><span>{label}</span><small>ADD KEYFRAMES</small></button>)}</div>
              <div className="fx-note">Presets add real start/end keyframes to {selected.name}; other layer tracks stay untouched.</div>
              <label className="fx-slider"><span>Layer drift X</span><b>{(selected.motionX??0).toFixed(2)}</b><input type="range" min="0" max=".8" step=".01" value={selected.motionX??0} onChange={e=>updateSelected({motionX:+e.target.value})}/></label>
              <label className="fx-slider"><span>Layer drift Y</span><b>{(selected.motionY??0).toFixed(2)}</b><input type="range" min="0" max=".8" step=".01" value={selected.motionY??0} onChange={e=>updateSelected({motionY:+e.target.value})}/></label>
              <label className="fx-slider"><span>Motion speed</span><b>{(selected.motionSpeed??1).toFixed(1)}×</b><input type="range" min=".2" max="3" step=".1" value={selected.motionSpeed??1} onChange={e=>updateSelected({motionSpeed:+e.target.value})}/></label>
            </div>}
          </>}
        </div> : tab==='animation' ? <div className="properties-panel layer-animation-editor">
          <div className="panel-heading"><div><span className="eyebrow">LAYER WORKSPACE</span><strong>Layer Animation</strong></div><span className="animation-duration">{duration.toFixed(1)}s</span></div>
          <div className="animation-selected">
            <span className={'track-kind '+(selected?.isVideo?'video':'image')}>{selected?.isVideo?<Film size={14}/>:<ImageIcon size={14}/>}</span>
            <div><b>{selected?.name??'No layer selected'}</b><small>{selected ? 'Editing independent layer motion' : 'Choose a layer to animate'}</small></div>
            <button type="button" disabled={!selected} onClick={addKeyframe}><Plus size={14}/> Keyframe</button>
          </div>
          <div className="animation-transport">
            <button type="button" className="play-btn" onClick={()=>{if(playhead>=duration)setPlayhead(0);setPlaying(v=>!v);}}>{playing?<Pause size={14}/>:<Play size={14}/>}</button>
            <span>{playhead.toFixed(2)}s</span>
            <input aria-label="Layer animation playhead" type="range" min="0" max={duration} step=".01" value={playhead} onChange={e=>{setPlaying(false);setPlayhead(+e.target.value);setLiveEditTime(null);}}/>
            <span>{duration}s</span>
          </div>
          <div className="animation-track-title"><b>ANIMATION TRACKS</b><small>Tap a layer · drag timeline to scrub</small></div>
          <div className="animation-track-list">
            {[...layers].reverse().map(layer=>{
              const points=keyframes.filter(frame=>frame.layers[layer.id]).sort((x,y)=>x.time-y.time);
              return <div className={'animation-track-row '+(selectedId===layer.id?'active':'')} key={layer.id}>
                <button type="button" className="animation-track-label" onClick={()=>setSelectedId(layer.id)}><span className={'track-kind '+(layer.isVideo?'video':'image')}>{layer.isVideo?<Film size={12}/>:<ImageIcon size={12}/>}</span><b>{layer.name}</b></button>
                <div className="animation-track-rail" onPointerDown={e=>{const rect=e.currentTarget.getBoundingClientRect();const seek=()=>{const x=Math.max(0,Math.min(rect.width,e.clientX-rect.left));setPlayhead(x/rect.width*duration);setPlaying(false);setLiveEditTime(null);};(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);seek();}} onPointerMove={e=>{if(e.buttons!==1)return;const rect=e.currentTarget.getBoundingClientRect();setPlayhead(Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))*duration);setPlaying(false);setLiveEditTime(null);}}>
                  {points.map(frame=><button type="button" key={frame.id} className={'animation-key '+(selectedKeyframeId===frame.id?'selected':'')} style={{left:(frame.time/duration*100)+'%'}} title={frame.time.toFixed(2)+'s'} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();setSelectedId(layer.id);setSelectedKeyframeId(frame.id);setPlayhead(frame.time);setPlaying(false);}}/>)}<span className="animation-playhead" style={{left:(playhead/duration*100)+'%'}}/>
                </div>
              </div>;
            })}
            {!layers.length&&<div className="layer-track-empty">Import artwork to create animation tracks.</div>}
            {layers.some(layer=>layer.lyricStart!==undefined)&&<div className="lyrics-track-section"><div className="lyrics-track-heading"><b><ListMusic size={13}/> LYRICS TRACK</b><small>Drag clips to move · drag edges to trim</small></div>{[...layers].filter(layer=>layer.lyricStart!==undefined).sort((a,b)=>(a.lyricStart??0)-(b.lyricStart??0)).map(layer=><div className={'lyrics-track-row '+(selectedId===layer.id?'active':'')} key={'lyric-track-'+layer.id}><button type="button" className="lyrics-track-label" onClick={()=>{setSelectedId(layer.id);setPlayhead(layer.lyricStart??0);setPlaying(false);}} title={layer.textContent||layer.name}><b>{layer.name}</b><small>{(layer.lyricStart??0).toFixed(1)}s · {(layer.lyricDuration??3).toFixed(1)}s</small></button><div className="lyrics-track-rail" onPointerMove={moveLyricDrag} onPointerUp={endLyricDrag} onPointerCancel={endLyricDrag} onPointerDown={e=>{const rect=e.currentTarget.getBoundingClientRect();setPlayhead(Math.max(0,Math.min(duration,(e.clientX-rect.left)/rect.width*duration)));setPlaying(false);}}><div className="lyrics-track-clip" style={{left:((layer.lyricStart??0)/duration*100)+'%',width:(Math.max(.25,layer.lyricDuration??3)/duration*100)+'%'}} onPointerDown={e=>beginLyricDrag(e,layer,'move')} onClick={()=>{setSelectedId(layer.id);setPlayhead(layer.lyricStart??0);}} title={layer.textContent||layer.name}><span className="lyrics-trim-handle left" onPointerDown={e=>beginLyricDrag(e,layer,'left')}/><span className="lyrics-clip-text">{layer.textContent||layer.name}</span><span className="lyrics-trim-handle right" onPointerDown={e=>beginLyricDrag(e,layer,'right')}/></div><span className="lyrics-track-playhead" style={{left:(playhead/duration*100)+'%'}}/></div></div>)}</div>}
          </div>
          {selected ? <div className="animation-property-group">
            <div className="animation-track-title"><b>{selected.name.toUpperCase()} · TRANSFORM</b><small>Set the value, then add a keyframe</small></div>
            {([['Position X','x',-3,3,.01],['Position Y','y',-5,5,.01],['Depth Z','z',-8,8,.05],['Scale','scale',.1,3,.01],['Scale X','scaleX',.1,3,.01],['Scale Y','scaleY',.1,3,.01],['Scale Z','scaleZ',.1,3,.01],['Rotation','rotation',-180,180,1],['Opacity','opacity',0,100,1]] as [string,'x'|'y'|'z'|'scale'|'scaleX'|'scaleY'|'scaleZ'|'rotation'|'opacity',number,number,number][]).map(([label,key,min,max,step])=>{const value=key==='scaleX'?(selected.scaleX??1):key==='scaleY'?(selected.scaleY??1):key==='scaleZ'?(selected.scaleZ??1):selected[key];return <label key={key}>{label}<b>{key==='opacity'?Math.round(value)+'%':key.startsWith('scale')?value.toFixed(2)+'×':value.toFixed(2)}</b><input type="range" min={min} max={max} step={step} value={value} onChange={e=>updateSelected({[key]:+e.target.value})} onPointerUp={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>})}
            <div className="animation-actions"><button type="button" onClick={addKeyframe}><KeyRound size={13}/> Add / Update Keyframe</button><button type="button" disabled={!keyframes.some(frame=>frame.layers[selected.id])} onClick={()=>{const target=[...keyframes].filter(frame=>frame.layers[selected.id]).sort((x,y)=>Math.abs(x.time-playhead)-Math.abs(y.time-playhead))[0];if(target){setSelectedKeyframeId(target.id);setPlayhead(target.time);setPlaying(false);}}}>Nearest Keyframe</button></div>
          </div>:null}
          <div className="animation-footer"><span>{keyframes.filter(frame=>selected?!!frame.layers[selected.id]:false).length} layer keyframes</span><span>Scene timeline remains independent</span></div>
        </div> : tab==='environment' ? <div className="properties-panel environment-panel">
          <div className="panel-heading"><div><span className="eyebrow">PROCEDURAL WORLD</span><strong>Environment</strong></div></div>
          <div className="environment-presets">{([['divine','Divine'],['sunset','Sunset'],['night','Night'],['storm','Storm'],['temple','Temple'],['cosmic','Cosmic']] as [EnvironmentPreset,string][]).map(([id,label])=><button key={id} className={environment.preset===id?'selected':''} onClick={()=>setEnvironment(v=>({...v,preset:id}))}>{label}</button>)}</div>
          <label>Sky intensity <b>{environment.intensity.toFixed(1)}×</b><input type="range" min="0.2" max="2" step=".05" value={environment.intensity} onChange={e=>setEnvironment(v=>({...v,intensity:+e.target.value}))}/></label>
          <label>Horizon glow <b>{Math.round(environment.horizon*100)}%</b><input type="range" min="0" max="1" step=".01" value={environment.horizon} onChange={e=>setEnvironment(v=>({...v,horizon:+e.target.value}))}/></label>
          <label className="environment-check"><input type="checkbox" checked={environment.stars} onChange={e=>setEnvironment(v=>({...v,stars:e.target.checked}))}/> Show stars</label>
          <div className="world-divider"><span>GEOMETRIC FABRIC</span><label className="environment-check"><input type="checkbox" checked={environment.fabric} onChange={e=>setEnvironment(v=>({...v,fabric:e.target.checked}))}/> Enable 3D fabric field</label></div>
          <label>Fabric scale <b>{environment.fabricScale.toFixed(2)}×</b><input type="range" min="0.45" max="2.2" step=".05" value={environment.fabricScale} onChange={e=>setEnvironment(v=>({...v,fabricScale:+e.target.value}))}/></label>
          <label>Fabric opacity <b>{Math.round(environment.fabricOpacity*100)}%</b><input type="range" min="0" max="0.8" step=".01" value={environment.fabricOpacity} onChange={e=>setEnvironment(v=>({...v,fabricOpacity:+e.target.value}))}/></label>
          <label>Fabric glow <b>{Math.round(environment.fabricGlow*100)}%</b><input type="range" min="0" max="1" step=".01" value={environment.fabricGlow} onChange={e=>setEnvironment(v=>({...v,fabricGlow:+e.target.value}))}/></label>
          <p className="environment-note">A connected 3D terrain grid with rolling peaks, valleys, cross-lines and alternating triangular topology — not a flat repeating pattern. Adjust visibility, scale, opacity and glow.</p>
        </div> : tab==='layers' ? <div className="layer-panel">
          <div className="panel-heading"><div><span className="eyebrow">SCENE CONTENT</span><strong>Layers <em>{layers.length}</em></strong></div><button className="add-btn" onClick={()=>fileRef.current?.click()}><Plus size={15}/> Add</button></div>
          {layers.length===0 ? <div className="layer-empty"><Layers3 size={22}/><b>No layers yet</b><span>Import transparent PNGs, artwork or video clips.</span><button onClick={()=>fileRef.current?.click()}><Upload size={14}/> Import artwork</button></div> :
            <div className="layer-list">{[...layers].reverse().map(layer=><div className={'layer-row '+(selectedId===layer.id?'selected':'')} key={layer.id} onClick={()=>{setSelectedId(layer.id);setTab('properties');}}>
              <div className="layer-thumb">{layer.isVideo?<Film size={18}/>:<img src={layer.url} alt=""/>}</div><div className="layer-info"><b>{layer.name}</b><small>{layer.isVideo?'VIDEO · ':'IMAGE · '}Z {layer.z.toFixed(2)} · {layer.locked?'Locked':'Editable'}</small></div>
              <button title="Toggle visibility" onClick={e=>{e.stopPropagation();updateLayer(layer.id,{visible:!layer.visible});}}>{layer.visible?<Eye size={15}/>:<EyeOff size={15}/>}</button>
              <button title="Lock layer" onClick={e=>{e.stopPropagation();updateLayer(layer.id,{locked:!layer.locked});}}>{layer.locked?<Lock size={14}/>:<Unlock size={14}/>}</button><button className="layer-delete-btn" title={'Delete '+layer.name} aria-label={'Delete '+layer.name} onClick={e=>{e.stopPropagation();removeLayer(layer.id);}}><Trash2 size={14}/></button>
            </div>)}</div>}
        </div> : <div className="properties-panel">{selected ? <>
          <div className="panel-heading"><div><span className="eyebrow">SELECTED LAYER</span><strong>{selected.name}</strong></div><button className="danger-icon" title="Delete layer" onClick={()=>removeLayer(selected.id)}><Trash2 size={16}/></button></div>
          <label className="layer-name-field">Layer name<input type="text" value={selected.name} maxLength={64} onChange={e=>updateSelected({name:e.target.value})} placeholder="Name this layer"/></label>
          {selected.textContent!==undefined && <section className="text-editor-card lyrics-designer">
            <div className="world-divider"><span>LYRICS DESIGNER</span></div>
            <div className="lyrics-presets">
              <button type="button" onClick={()=>updateTextLayer({textFont:'Georgia',textSize:100,textColor:'#f7e7ce',textBold:false,textItalic:false,textAlign:'center',textLetterSpacing:1.2,textLineSpacing:1.28,textShadowBlur:3,textShadowY:2,textBackgroundOpacity:0,textUppercase:false})}>Cinematic</button>
              <button type="button" onClick={()=>updateTextLayer({textFont:'Arial',textSize:88,textColor:'#ffffff',textBold:true,textItalic:false,textAlign:'center',textLetterSpacing:2,textLineSpacing:1.12,textShadowBlur:0,textBackgroundOpacity:0,textUppercase:true})}>Bold</button>
              <button type="button" onClick={()=>updateTextLayer({textFont:'Georgia',textSize:92,textColor:'#f2d7a0',textBold:false,textItalic:true,textAlign:'center',textLetterSpacing:.4,textLineSpacing:1.35,textShadowBlur:5,textShadowY:2,textBackgroundOpacity:.2,textUppercase:false})}>Romantic</button>
              <button type="button" onClick={()=>updateTextLayer({textFont:'Courier New',textSize:78,textColor:'#e6e8f0',textBold:false,textItalic:false,textAlign:'left',textLetterSpacing:1.5,textLineSpacing:1.2,textShadowBlur:0,textBackgroundOpacity:.55,textBackground:'#080a12',textUppercase:false})}>Minimal</button>
            </div>
            <label>Lyrics / text<textarea rows={5} value={selected.textContent} onChange={e=>updateTextLayer({textContent:e.target.value})} placeholder="Write each lyric line on a new line"/></label>
            <div className="lyrics-control-grid">
              <label>Typeface<select value={selected.textFont??'Arial'} onChange={e=>updateTextLayer({textFont:e.target.value})}><option>Arial</option><option>Georgia</option><option>Times New Roman</option><option>Verdana</option><option>Trebuchet MS</option><option>Courier New</option><option>Impact</option><option>serif</option><option>sans-serif</option><option>monospace</option><option>cursive</option></select></label>
              <label>Alignment<select value={selected.textAlign??'center'} onChange={e=>updateTextLayer({textAlign:e.target.value as 'left'|'center'|'right'})}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
            </div>
            <label>Size <b>{selected.textSize??96}px</b><input type="range" min="24" max="180" step="2" value={selected.textSize??96} onChange={e=>updateTextLayer({textSize:+e.target.value})}/></label>
            <div className="text-style-row"><button type="button" className={selected.textBold?'selected':''} onClick={()=>updateTextLayer({textBold:!selected.textBold})}><b>B</b></button><button type="button" className={selected.textItalic?'selected':''} onClick={()=>updateTextLayer({textItalic:!selected.textItalic})}><i>I</i></button><button type="button" className={selected.textUppercase?'selected':''} onClick={()=>updateTextLayer({textUppercase:!selected.textUppercase})}>AA</button><input aria-label="Text colour" type="color" value={selected.textColor??'#ffffff'} onChange={e=>updateTextLayer({textColor:e.target.value})}/></div>
            <div className="lyrics-subheading">TYPE SPACING</div>
            <label>Letter spacing <b>{(selected.textLetterSpacing??0).toFixed(1)}</b><input type="range" min="-1" max="8" step=".1" value={selected.textLetterSpacing??0} onChange={e=>updateTextLayer({textLetterSpacing:+e.target.value})}/></label>
            <label>Line spacing <b>{(selected.textLineSpacing??1.18).toFixed(2)}×</b><input type="range" min=".8" max="2" step=".02" value={selected.textLineSpacing??1.18} onChange={e=>updateTextLayer({textLineSpacing:+e.target.value})}/></label>
            <div className="lyrics-subheading">DEPTH & FINISH</div>
            <div className="lyrics-control-grid">
              <label>Outline <input type="color" value={selected.textStroke??'#000000'} onChange={e=>updateTextLayer({textStroke:e.target.value})}/></label>
              <label>Shadow <input type="color" value={selected.textShadowColor??'#000000'} onChange={e=>updateTextLayer({textShadowColor:e.target.value})}/></label>
            </div>
            <label>Outline width <b>{selected.textStrokeWidth??0}</b><input type="range" min="0" max="12" step="1" value={selected.textStrokeWidth??0} onChange={e=>updateTextLayer({textStrokeWidth:+e.target.value})}/></label>
            <label>Shadow softness <b>{selected.textShadowBlur??0}</b><input type="range" min="0" max="32" step="1" value={selected.textShadowBlur??0} onChange={e=>updateTextLayer({textShadowBlur:+e.target.value})}/></label>
            <label>Shadow distance <b>{selected.textShadowY??0}</b><input type="range" min="-20" max="30" step="1" value={selected.textShadowY??0} onChange={e=>updateTextLayer({textShadowY:+e.target.value})}/></label>
            <div className="lyrics-subheading">BACKGROUND PLATE</div>
            <div className="lyrics-control-grid">
              <label>Plate colour <input type="color" value={selected.textBackground??'#080a12'} onChange={e=>updateTextLayer({textBackground:e.target.value})}/></label>
              <label>Vertical position<select value={selected.textVerticalAlign??'middle'} onChange={e=>updateTextLayer({textVerticalAlign:e.target.value as 'top'|'middle'|'bottom'})}><option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option></select></label>
            </div>
            <label>Plate opacity <b>{Math.round((selected.textBackgroundOpacity??0)*100)}%</b><input type="range" min="0" max="1" step=".02" value={selected.textBackgroundOpacity??0} onChange={e=>updateTextLayer({textBackgroundOpacity:+e.target.value})}/></label>
            <label>Plate padding <b>{selected.textBackgroundPadding??28}</b><input type="range" min="0" max="80" step="2" value={selected.textBackgroundPadding??28} onChange={e=>updateTextLayer({textBackgroundPadding:+e.target.value})}/></label>
            <label>Corner roundness <b>{selected.textBackgroundRadius??18}</b><input type="range" min="0" max="48" step="2" value={selected.textBackgroundRadius??18} onChange={e=>updateTextLayer({textBackgroundRadius:+e.target.value})}/></label>
          </section>}
          <p className="properties-hint">Transform and animation controls are in the Animate tab.</p>
          <div className="camera-control-card layer-motion-card"><div><Wind size={14}/> Scene wind <small>Global motion while playing</small></div>
            <label>Wind strength <b>{windStrength.toFixed(2)}</b><input type="range" min="0" max="1" step=".01" value={windStrength} onChange={e=>setWindStrength(+e.target.value)}/></label>
            <label>Wind direction <b>{Math.round(windDirection*180/Math.PI)}°</b><input type="range" min="-3.14" max="3.14" step=".01" value={windDirection} onChange={e=>setWindDirection(+e.target.value)}/></label>
          </div>
          <div className="camera-control-card layer-motion-card"><div><Waves size={14}/> Ambient layer motion <small>Preview while playing</small></div>
            <label>Horizontal drift <b>{(selected.motionX??0).toFixed(2)}</b><input type="range" min="0" max=".8" step=".01" value={selected.motionX??0} onChange={e=>updateSelected({motionX:+e.target.value})}/></label>
            <label>Vertical drift <b>{(selected.motionY??0).toFixed(2)}</b><input type="range" min="0" max=".8" step=".01" value={selected.motionY??0} onChange={e=>updateSelected({motionY:+e.target.value})}/></label>
            <label>Gentle rotation <b>{(selected.motionRotation??0).toFixed(1)}°</b><input type="range" min="0" max="12" step=".1" value={selected.motionRotation??0} onChange={e=>updateSelected({motionRotation:+e.target.value})}/></label>
            <label>Motion speed <b>{(selected.motionSpeed??1).toFixed(1)}×</b><input type="range" min=".2" max="3" step=".1" value={selected.motionSpeed??1} onChange={e=>updateSelected({motionSpeed:+e.target.value})}/></label>
            <button type="button" className="wide-secondary" onClick={()=>updateSelected({motionX:0,motionY:0,motionRotation:0,motionSpeed:1})}>Reset layer motion</button>
            <div className="motion-copy-box">
              <b>Motion transfer</b>
              <small>Copy the selected layer's timeline animation, select another layer, then paste. Its image and starting position are preserved.</small>
              <button type="button" className="wide-secondary" onClick={copySelectedMotion}>Copy motion · {keyframes.filter(frame=>frame.layers[selected.id]).length} keyframes</button>
              <button type="button" className="wide-secondary" disabled={!motionClipboard||motionClipboard.sourceId===selected.id} onClick={()=>pasteMotionToLayers([selected.id])}>Paste motion to this layer</button>
              <button type="button" className="wide-secondary" disabled={!motionClipboard||layers.every(layer=>layer.id===motionClipboard?.sourceId)} onClick={()=>pasteMotionToLayers(layers.filter(layer=>layer.id!==motionClipboard?.sourceId).map(layer=>layer.id))}>Paste to all other layers</button>
              {motionClipboard&&<small className="motion-clipboard-state">Clipboard: {motionClipboard.sourceName} · {motionClipboard.points.length} keyframes</small>}
              {motionStatus&&<small className="motion-clipboard-state" role="status">{motionStatus}</small>}
            </div>
          </div>
          <div className="camera-control-card"><div><Camera size={14}/> Camera framing</div>
            <label>Horizontal <b>{animatedCamera.x.toFixed(2)}</b><input type="range" min="-6" max="6" step=".02" value={animatedCamera.x} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({x:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
            <label>Vertical <b>{animatedCamera.y.toFixed(2)}</b><input type="range" min="-6" max="6" step=".02" value={animatedCamera.y} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({y:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
            <label>Camera zoom <b>{animatedCamera.zoom.toFixed(2)}×</b><input type="range" min=".25" max="5" step=".01" value={animatedCamera.zoom} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({zoom:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <label>Camera distance <b>{(animatedCamera.z??20).toFixed(1)}</b><input type="range" min="4" max="60" step=".1" value={animatedCamera.z??20} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({z:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <label>Dolly Zoom <b>{(animatedCamera.dollyZoom??20).toFixed(1)}</b><input type="range" min="5" max="30" step=".1" value={animatedCamera.dollyZoom??20} onPointerDown={beginCameraEdit} onChange={e=>updateDollyZoom(+e.target.value)} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <label>Camera pan X <b>{animatedCamera.x.toFixed(2)}</b><input type="range" min="-12" max="12" step=".02" value={animatedCamera.x} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({x:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <label>Camera pan Y <b>{animatedCamera.y.toFixed(2)}</b><input type="range" min="-12" max="12" step=".02" value={animatedCamera.y} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({y:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <label>Camera orbit · horizontal <b>{(animatedCamera.yaw??0).toFixed(0)}°</b><input type="range" min="-45" max="45" step=".5" value={animatedCamera.yaw??0} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({yaw:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <label>Camera orbit · vertical <b>{(animatedCamera.pitch??0).toFixed(0)}°</b><input type="range" min="-35" max="35" step=".5" value={animatedCamera.pitch??0} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({pitch:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <label>Camera roll <b>{(animatedCamera.roll??0).toFixed(0)}°</b><input type="range" min="-180" max="180" step="1" value={animatedCamera.roll??0} onPointerDown={beginCameraEdit} onChange={e=>updateCamera({roll:+e.target.value})} onPointerUp={commitCurrentKeyframe} onPointerCancel={commitCurrentKeyframe} onKeyUp={commitCurrentKeyframe}/></label>
             <button type="button" className="wide-secondary" onClick={()=>{recordHistory();cameraTransformRef.current={x:0,y:0,zoom:1,z:20,roll:0,yaw:0,pitch:0,dollyZoom:20};setCameraTransform(cameraTransformRef.current);setLiveEditTime(null);commitCurrentKeyframe();}}>Reset camera framing</button></div>
          <div className="camera-control-card"><div><Camera size={14}/> Camera FX</div>
            <label className="environment-check"><input type="checkbox" checked={cameraFx.dolly} onChange={e=>setCameraFx(v=>({...v,dolly:e.target.checked}))}/> Dolly zoom</label>
            <label>Dolly depth <b>{cameraFx.dollyAmount.toFixed(2)}×</b><input type="range" min=".5" max="2" step=".01" value={cameraFx.dollyAmount} onChange={e=>setCameraFx(v=>({...v,dollyAmount:+e.target.value}))}/></label>
            <label className="environment-check"><input type="checkbox" checked={cameraFx.shake} onChange={e=>setCameraFx(v=>({...v,shake:e.target.checked}))}/> Camera shake</label>
            <label>Shake intensity <b>{Math.round(cameraFx.shakeIntensity*100)}%</b><input type="range" min="0" max="1" step=".01" value={cameraFx.shakeIntensity} onChange={e=>setCameraFx(v=>({...v,shakeIntensity:+e.target.value}))}/></label>
            <label className="environment-check"><input type="checkbox" checked={cameraFx.focus} onChange={e=>setCameraFx(v=>({...v,focus:e.target.checked}))}/> Focus pull</label>
            <label>Focus depth <b>{cameraFx.focusZ.toFixed(1)}</b><input type="range" min="-8" max="8" step=".1" value={cameraFx.focusZ} onChange={e=>setCameraFx(v=>({...v,focusZ:+e.target.value}))}/></label>
            <label>Defocus blur <b>{Math.round(cameraFx.focusBlur*100)}%</b><input type="range" min="0" max="1" step=".01" value={cameraFx.focusBlur} onChange={e=>setCameraFx(v=>({...v,focusBlur:+e.target.value}))}/></label>
          </div>
          <button className="wide-secondary mask-open-btn" onClick={()=>setMaskLayerId(selected.id)}><Scan size={14}/> Open manual mask editor</button><button className="wide-secondary" onClick={()=>duplicateLayer(selected)}><Copy size={14}/> Duplicate layer</button>
        </> : <div className="layer-empty"><SlidersHorizontal size={22}/><b>No layer selected</b><span>Select a layer to edit its transforms.</span></div>}</div>}
        <div className="inspector-footer"><span className="live-dot"/> Drag layers in the canvas to reposition</div>
      </aside>
    </div>
    {settingsOpen && <div className="mask-overlay" role="dialog" aria-modal="true" aria-label="PARALLAX settings"><div className="mask-dialog settings-dialog"><div className="mask-header"><div><span className="eyebrow">WORKSPACE</span><strong>Settings</strong></div><button className="mask-close" onClick={()=>setSettingsOpen(false)} aria-label="Close settings">×</button></div><label className="environment-check"><input type="checkbox" checked={autosaveEnabled} onChange={e=>setAutosaveEnabled(e.target.checked)}/> Automatically save recovery copy on this device</label><p className="environment-note">Your scene and imported artwork are saved privately in this browser using IndexedDB. Autosave helps restore your work if the tab reloads.</p><button className="wide-secondary" onClick={()=>{void clearRecovery().then(()=>alert("Local recovery copy cleared." )).catch(()=>alert("Could not clear local recovery copy."));}}>Clear local recovery copy</button><div className="mask-footer"><span>PARALLAX 2.5 · Local workspace</span><button className="mask-apply" onClick={()=>setSettingsOpen(false)}>Done</button></div></div></div>}
    {motionStudioLayerId && layers.find(layer=>layer.id===motionStudioLayerId) && <MotionStudio
      src={layers.find(layer=>layer.id===motionStudioLayerId)!.url}
      name={layers.find(layer=>layer.id===motionStudioLayerId)!.name}
      initialMotion={layers.find(layer=>layer.id===motionStudioLayerId)!.motionMap}
      initialFreeze={layers.find(layer=>layer.id===motionStudioLayerId)!.freezeMap}
      initialSpeed={layers.find(layer=>layer.id===motionStudioLayerId)!.motionFieldSpeed??1}
      initialStrength={layers.find(layer=>layer.id===motionStudioLayerId)!.motionStrength??.65}
      onApply={(motionMap,freezeMap,speed,strength)=>{const targetId=motionStudioLayerId;if(!targetId||!motionMap||!freezeMap)return;recordHistory();setLiveEditTime(playhead);setLayers(prev=>prev.map(layer=>layer.id===targetId?{...layer,motionMap,freezeMap,motionFieldSpeed:speed,motionStrength:strength}:layer));setSelectedId(targetId);setMotionStudioLayerId(null);}}
      onClose={()=>setMotionStudioLayerId(null)}
    />}
    {maskLayerId && layers.find(layer=>layer.id===maskLayerId) && <MaskEditor src={layers.find(layer=>layer.id===maskLayerId)!.url} name={layers.find(layer=>layer.id===maskLayerId)!.name} onApply={blob=>applyMask(maskLayerId,blob)} onClose={()=>setMaskLayerId(null)}/>}
    <Library open={libraryOpen} onClose={()=>setLibraryOpen(false)} captureScene={captureLibraryScene} onOpenScene={(payload)=>{const file=new File([JSON.stringify(payload)],(payload.projectName||'saved-scene')+'.parallax.json',{type:'application/json'});void loadProject(file);setLibraryOpen(false);}}/>
    <input ref={fileRef} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple hidden onChange={e=>{importFiles(e.target.files);e.target.value='';}}/><input ref={slotFileRef} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" hidden onChange={e=>{const file=e.target.files?.[0];if(file&&pendingSlot!==null)uploadToSlot(pendingSlot,file);setPendingSlot(null);e.target.value='';}}/><input ref={projectFileRef} type="file" accept=".json,.parallax.json,application/json" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void loadProject(file);e.target.value='';}}/>
  </main>;
}