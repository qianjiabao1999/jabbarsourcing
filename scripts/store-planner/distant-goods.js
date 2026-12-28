import * as T from 'three';

// 只处理软件渲染下大店预览的微小商品。空间分块后按视距选择原几何或同位置、同色的远景。
// 不改写实例矩阵，近景精模仍能按原索引替换。导图、视频、商品库和 GLB 不用远景。
export function distantGoods(resources){
 const cells=new Map(),edge=8;
 // 每个远景体 4 个坐标、4 份 RGB 和 12 个索引。额外顶点/索引数组按最坏情况限制在约 32 MiB。
 let remaining=300000;
 const tint=new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
 resources.add(tint);
 function bin(parent,x,z){
  if(!remaining)return null;
  remaining--;
  const i=Math.floor(x/edge),j=Math.floor(z/edge),key=parent.id+':'+i+':'+j;
  if(!cells.has(key))cells.set(key,{key,parent,meshes:[],x:(i+.5)*edge,z:(j+.5)*edge});
  return cells.get(key);
 }
 function finish(){
  for(const cell of cells.values()){
   const count=cell.meshes.reduce((n,m)=>n+m.count,0);
   const p=new Float32Array(12*count),c=new Uint8Array(p.length);
   const indices=count<16384?new Uint16Array(12*count):new Uint32Array(12*count);
   // 用原变换的四个不相邻外廓角合并成同色四面体，保留每件商品的位置和朝向。
   const signs=[[.5,.5,.5],[-.5,-.5,.5],[-.5,.5,-.5],[.5,-.5,-.5]];
   const faces=[2,1,0,0,3,2,1,3,0,2,3,1];
   let k=0;
   for(const mesh of cell.meshes){
    const m=mesh.instanceMatrix.array,rgb=mesh.instanceColor.array;
    for(let i=0,t=0;i<m.length;i+=16,t+=3){
     for(let j=0;j<12;j++)indices[k+j]=k/3+faces[j];
     for(const [x,y,z] of signs)for(let j=0;j<3;j++){
      p[k]=m[i+j]*x+m[i+j+4]*y+m[i+j+8]*z+m[i+j+12];
      c[k++]=Math.round(255*rgb[t+j]);
     }
    }
   }
   const geometry=new T.BufferGeometry();
   geometry.setAttribute('position',new T.BufferAttribute(p,3));
   geometry.setAttribute('color',new T.BufferAttribute(c,3,true));
   geometry.setIndex(new T.BufferAttribute(indices,1));
   resources.add(geometry);
   cell.proxy=new T.Mesh(geometry,tint);cell.proxy.visible=false;cell.parent.add(cell.proxy);
  }
 }
 function update(camera,width){
  const inside=camera?.isPerspectiveCamera;
  const far=camera&&!inside&&camera.right-camera.left>=26&&width/(camera.right-camera.left)<8;
  // 透视放大或像素密度提高时让原物延伸到更远处，近侧额外保留半格对角线。
  const distance=inside&&Math.max(34,6+width*camera.projectionMatrix.elements[0]*.04);
  for(const cell of cells.values()){
   const lite=far||inside&&Math.hypot(cell.x-camera.position.x,cell.z-camera.position.z)>distance;
   cell.proxy.visible=!!lite;
   if(lite)for(const mesh of cell.meshes)mesh.visible=false;
  }
 }
 return {bin,finish,update};
}
