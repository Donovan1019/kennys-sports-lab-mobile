window.wbbAvatar=(host,p,t)=>window.KSLStage?.mount(host,p.displayName,({B,scene,canvas,button})=>{
 const V=B.Vector3,M=B.MeshBuilder
 const camera=new B.ArcRotateCamera('orbit',-Math.PI/2,1.43,3.6,new V(0,1,0),scene)
 camera.attachControl(canvas,true)
 camera.lowerRadiusLimit=2;camera.upperRadiusLimit=6
 camera.upperBetaLimit=1.7
 new B.HemisphericLight('fill',new V(0,1,-1),scene)
 new B.PointLight('rim',new V(-2,3,2),scene).intensity=4
 const root=new B.TransformNode('player',scene)
 root.scaling.y=Math.max(.9,Math.min(1.1,(Number(p.height)||72)/72))
 function material(hex){
  const m=new B.StandardMaterial(hex,scene)
  m.diffuseColor=B.Color3.FromHexString('#'+hex)
  m.specularColor=new B.Color3(.16,.16,.16)
  return m
 }
 const kit=material(/^[a-f0-9]{6}$/i.test(t.color)?t.color:'187153'),light=material('e7fff4'),skin=material('988074'),dark=material('192123')
 function place(o,v,m){o.parent=root;o.position=new V(...v);o.material=m;return o}
 function oval(v,x,y,z,m){return place(M.CreateSphere('shape',{diameterX:x,diameterY:y,diameterZ:z,segments:16},scene),v,m)}
 function limb(a,b,r,s,m){
  const d=new V(...b).subtract(new V(...a))
  const o=place(M.CreateCylinder('segment',{height:d.length(),diameterBottom:r,diameterTop:s},scene),a.map((x,i)=>(x+b[i])/2),m)
  o.rotationQuaternion=B.Quaternion.FromUnitVectorsToRef(V.Up(),d.normalize(),new B.Quaternion())
  return o
 }
 const floor=place(M.CreateCylinder('court',{diameter:1.42,height:.05},scene),[0,-.025,0],dark)
 place(M.CreateTorus('ring',{diameter:1.34,thickness:.018,tessellation:64},scene),[0,0,0],material('49fc9d'))
 limb([0,.94,0],[0,1.46,0],.32,.436,kit).scaling.z=.59
 oval([0,.95,0],.39,.24,.26,kit)
 limb([0,1.45,0],[0,1.61,0],.14,.115,skin)
 oval([0,1.69,0],.211,.274,.221,skin)
 oval([0,1.753,.027],.228,.18,.229,dark)
 oval([0,1.84,.1],.146,.132,.14,dark)
 oval([0,1.667,-.109],.029,.045,.029,skin)
 for(const i of [-1,1]){
  oval([.044*i,1.697,-.103],.026,.012,.01,dark)
  const knee=[i*.174,.52,-.106],ankle=[i*.232,.127,.028],elbow=[i*.324,1.153,-.034],hand=[i*.39,1.02,-.254]
  limb([i*.09,.9,0],knee,.19,.113,skin)
  limb([i*.09,.96,0],[i*.14,.692,-.062],.202,.214,kit)
  oval(knee,.123,.132,.123,skin)
  limb(knee,ankle,.119,.069,skin)
  limb(ankle,[i*.211,.259,-.017],.084,.1,light)
  oval([ankle[0],.075,-.028],.129,.14,.267,light).rotation.y=-i*.15
  const shoulder=[i*.197,1.4,0]
  oval(shoulder,.142,.149,.149,skin)
  limb(shoulder,elbow,.135,.086,skin)
  oval(elbow,.09,.09,.09,skin)
  limb(elbow,hand,.095,.06,skin)
  oval(hand,.077,.134,.082,skin)
 }
 oval([.392,.84,-.27],.253,.253,.253,material('ce632e'))
 const tex=new B.DynamicTexture('number',512,scene,false)
 tex.drawText(String(p.jersey??''),null,348,'bold 272px Arial','white','transparent',true)
 tex.hasAlpha=true
 const ink=material('ffffff');ink.diffuseTexture=tex;ink.useAlphaFromDiffuseTexture=true
 place(M.CreatePlane('jersey',{size:.215},scene),[0,1.285,-.129],ink)
 button('Front',()=>camera.alpha=-Math.PI/2)
 button('Side',()=>camera.alpha=0)
 button('Back',()=>camera.alpha=Math.PI/2)
 return ratio=>camera.radius=Math.max(2.92,1.55/ratio)
},'avatarerror')
