window.KSLSpatial=(host,p,context={})=>{
if(!window.BABYLON||!Number.isFinite(p)||p<0||p>1)return false;
const B=window.BABYLON,canvas=document.createElement('canvas');canvas.className='spatial-canvas';canvas.style.cssText='width:100%;height:320px;touch-action:none;display:block';canvas.setAttribute('aria-label','Interactive matchup arena');host.prepend(canvas);
let engine,ro,io;try{
engine=new B.Engine(canvas,true);engine.setHardwareScalingLevel(Math.max(1,devicePixelRatio/1.5));const scene=new B.Scene(engine);scene.clearColor=new B.Color4(.008,.018,.013,1);
const camera=new B.ArcRotateCamera('arena camera',-Math.PI/2.4,.85,16,new B.Vector3(0,.8,0),scene);camera.lowerRadiusLimit=9;camera.upperRadiusLimit=28;camera.lowerBetaLimit=.25;camera.upperBetaLimit=1.45;camera.panningSensibility=0;camera.attachControl(canvas,false);
new B.HemisphericLight('ambient',new B.Vector3(0,1,0),scene).intensity=.85;const key=new B.DirectionalLight('key',new B.Vector3(-1,-2,1),scene);key.intensity=2;key.position.set(4,8,-4);
const mat=(n,c,e=0)=>{const m=new B.PBRMaterial(n,scene);m.albedoColor=B.Color3.FromHexString(c);m.roughness=.38;m.metallic=.25;m.emissiveColor=m.albedoColor.scale(e);return m};
const dark=mat('metal','#14251e'),green=mat('emerald','#40ff98',.65),silver=mat('silver','#b5d9cc',.2),floor=mat('surface','#174536');
const box=(n,w,h,d,x,y,z,m)=>{const a=B.MeshBuilder.CreateBox(n,{width:w,height:h,depth:d},scene);a.position.set(x,y,z);a.material=m;return a};
const line=(pts)=>{const a=B.MeshBuilder.CreateLines('marking',{points:pts.map(([x,z])=>new B.Vector3(x,.12,z))},scene);a.color=B.Color3.FromHexString('#85e9b4');return a};
const circle=(x,z,r)=>line(Array.from({length:65},(_,i)=>[x+r*Math.cos(i*Math.PI/32),z+r*Math.sin(i*Math.PI/32)]));
const sport=String(context.sport||new URLSearchParams(location.search).get('sport')||'').toLowerCase();const hockey=/hockey|nhl/.test(sport),football=/football|nfl/.test(sport),combat=/mma|ufc|pfl/.test(sport);
box('arena foundation',12,.45,7.5,0,-.3,0,dark);box('playing surface',11,.18,6,0,0,0,floor);
if(combat){line(Array.from({length:9},(_,i)=>[3*Math.cos(i*Math.PI/4),3*Math.sin(i*Math.PI/4)]));circle(0,0,1)}
else{line([[-5.4,-2.9],[5.4,-2.9],[5.4,2.9],[-5.4,2.9],[-5.4,-2.9]]);line([[0,-2.9],[0,2.9]]);
if(football){for(let x=-4.5;x<=4.5;x+=.9)line([[x,-2.9],[x,2.9]])}
else{circle(0,0,.8);for(const side of [-1,1]){const x=side*5.4;if(hockey){line([[side*1.8,-2.9],[side*1.8,2.9]]);circle(side*3.5,1.4,.65);circle(side*3.5,-1.4,.65);box('goal',.12,.65,1.1,x-side*.4,.4,0,silver)}else{line([[x,-.9],[side*3.4,-.9],[side*3.4,.9],[x,.9]]);circle(side*3.4,0,.9);box('backboard',.1,.65,1.15,x-side*.35,1.5,0,silver);const rim=B.MeshBuilder.CreateTorus('rim',{diameter:.48,thickness:.045},scene);rim.position.set(x-side*.65,1.2,0);rim.material=green}}}}
// Stadium seating, illuminated perimeter and team identity displays.
const rail=mat('arena rail','#294c3c',.15),seat=mat('seating','#172b24'),trim=mat('edge lighting','#40ff98',.8);
for(const side of [-1,1]){
 for(let tier=0;tier<4;tier++){const z=side*(3.45+tier*.48),y=.15+tier*.24;box('seating tier',11.8,.22,.44,0,y,z,seat);box('tier light',11.8,.035,.035,0,y+.13,z-side*.19,trim)}
 box('arena railing',11.8,.12,.08,0,1.2,side*5.1,rail);
 for(let x=-5;x<=5;x+=2){box('light support',.08,2.5,.08,x,1.2,side*5.2,rail);box('light fixture',.65,.12,.25,x,2.5,side*5.2,trim)}
}
const league=hockey?'NHL':football?'NFL':sport.includes('ncaab')?'NCAAB':sport.includes('wnba')?'WNBA':'NBA';
function emblem(name,x){
 if(!window.kslTeamIdentity||combat)return;
 const identity=window.kslTeamIdentity.team(league,name),img=identity.querySelector('img');if(!img)return;
 const pedestal=B.MeshBuilder.CreateCylinder('team emblem pedestal',{diameter:1.55,height:.24,tessellation:48},scene);pedestal.position.set(x,.25,-2);pedestal.material=dark;
 const rim=B.MeshBuilder.CreateTorus('emblem rim',{diameter:1.4,thickness:.045,tessellation:48},scene);rim.position.set(x,.39,-2);rim.material=green;
 let applied=false;const apply=()=>{if(applied||!img.getAttribute('src')||scene.isDisposed)return;applied=true;let mesh;const tex=new B.Texture(img.src,scene,false,true,undefined,undefined,()=>{mesh?.setEnabled(false)});tex.hasAlpha=true;const m=new B.StandardMaterial('team logo',scene);m.diffuseTexture=tex;m.emissiveTexture=tex;m.useAlphaFromDiffuseTexture=true;m.backFaceCulling=false;m.disableLighting=true;mesh=B.MeshBuilder.CreatePlane('team identity display',{size:1.45},scene);mesh.position.set(x,1.1,-2);mesh.billboardMode=B.Mesh.BILLBOARDMODE_Y;mesh.material=m;};
 if(img.getAttribute('src'))apply();else{const observer=new MutationObserver(()=>{if(img.getAttribute('src')){observer.disconnect();apply()}});observer.observe(img,{attributes:true,attributeFilter:['src']});scene.onDisposeObservable.add(()=>observer.disconnect())}
}
emblem(context.away,-3.7);emblem(context.home,3.7);
const plate=(name,value,x)=>{const t=new B.DynamicTexture('label',{width:512,height:256},scene,true);const c=t.getContext();c.fillStyle='#081b13';c.fillRect(0,0,512,256);c.strokeStyle='#40ff98';c.lineWidth=5;c.strokeRect(5,5,502,246);c.textAlign='center';c.fillStyle='#d6f8e7';c.font='bold 25px sans-serif';c.fillText(String(name).slice(0,30),256,70);c.fillStyle='#40ff98';c.font='bold 78px sans-serif';c.fillText(value,256,180);t.update();const m=new B.StandardMaterial('label material',scene);m.diffuseTexture=t;m.emissiveTexture=t;m.disableLighting=true;const a=B.MeshBuilder.CreatePlane('scoreboard',{width:3.1,height:1.55},scene);a.position.set(x,2.2,0);a.billboardMode=B.Mesh.BILLBOARDMODE_ALL;a.material=m};
plate(context.away||'AWAY',((1-p)*100).toFixed(1)+'%',-3.7);plate(context.home||'HOME',(p*100).toFixed(1)+'%',3.7);
for(const [x,v,m] of [[-3.7,1-p,silver],[3.7,p,green]]){box('probability base',2.2,.12,.65,x,.15,2.3,dark);box('probability fill',Math.max(.01,2.2*v),.15,.55,x-1.1+1.1*v,.24,2.3,m)}
let visible=true;io=new IntersectionObserver(([e])=>visible=e.isIntersecting);io.observe(canvas);ro=new ResizeObserver(()=>engine.resize());ro.observe(canvas);engine.runRenderLoop(()=>{if(!canvas.isConnected){io.disconnect();ro.disconnect();engine.dispose();return}if(visible&&!document.hidden)scene.render()});return true;
}catch(e){io?.disconnect();ro?.disconnect();engine?.dispose();canvas.remove();return false}};
