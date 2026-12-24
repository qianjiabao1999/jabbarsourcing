import * as T from 'three';

// 大店的内置商品在远处仍按原来的陈列坐标和外廓着色。近处只换显示网格，
// 不复制库存记录，不动自建模型、独立预览、导出或整店报价。
export function detailView(compact){
 const cells=new Map(),groups=new Map(),active=[];
 const zero=new T.Matrix4().makeScale(0,0,0),target=new T.Vector3(),dir=new T.Vector3();
 const budget=compact?210000:500000;
 let last=null;
 function register(mesh,items){
  mesh.frustumCulled=false;
  const a=mesh.instanceMatrix.array;
  items.forEach((item,i)=>{
   if(!item)return;
   const x=a[i*16+12],z=a[i*16+14],id=Math.floor(x/4)+':'+Math.floor(z/4);
   if(!cells.has(id))cells.set(id,[]);
   cells.get(id).push({mesh,i,item,x,z});
  });
 }
 function refresh(camera,inside,progress){
  if(!cells.size)return;
  const close=progress===1&&(inside||camera.right-camera.left<26);
  if(inside)target.copy(camera.position);
  else if(close){
   target.set(0,0,0).unproject(camera);camera.getWorldDirection(dir);
   target.addScaledVector(dir,(1-target.y)/dir.y);
  }
  const {x,z}=target;
  if(last&&last.close===close&&last.inside===inside&&(!close||Math.hypot(last.x-x,last.z-z)<.65))return;
  last={x,z,inside,close};
  for(const {mesh,i,pose} of active){
   mesh.setMatrixAt(i,pose);mesh.instanceMatrix.needsUpdate=true;
  }
  active.length=0;
  for(const list of groups.values())for(const obj of list)obj.count=0;
  if(!close)return;
  const options=[],sx=Math.floor(x/4),sz=Math.floor(z/4);
  for(let j=sz-2;j<=sz+2;j++)for(let i=sx-2;i<=sx+2;i++){
   for(const v of cells.get(i+':'+j)||[]){
    v.d=(v.x-x)**2+(v.z-z)**2;
    if(v.d<=36)options.push(v);
   }
  }
  let left=budget;
  for(const v of options.sort((a,b)=>a.d-b.d||a.i-b.i)){
   const {mesh,i,item}=v,par=mesh.parent;
   if(item.triangles>left)continue;
   const key=par.id+':'+item.parts[0].geometry.id;
   if(!groups.has(key))groups.set(key,item.parts.map(({geometry,material})=>{
    const obj=new T.InstancedMesh(geometry,material,128);
    obj.count=0;obj.frustumCulled=false;obj.userData.step=mesh.userData.step;
    par.add(obj);return obj;
   }));
   const list=groups.get(key);
   if(list[0].count>=128)continue;
   left-=item.triangles;
   v.pose??=new T.Matrix4();mesh.getMatrixAt(i,v.pose);
   for(const obj of list){
    obj.setMatrixAt(obj.count++,v.pose);obj.instanceMatrix.needsUpdate=true;
   }
   mesh.setMatrixAt(i,zero);mesh.instanceMatrix.needsUpdate=true;active.push(v);
   if(left<12||active.length>=768)break;
  }
 }
 return {register,refresh};
}
