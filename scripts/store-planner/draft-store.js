// 每份草稿的摘要、布局、可选模型须同时落盘。IDB 在隐私窗口或精简 WebKit
// 中可能能打开却不能写入；失败时再尝试以单条记录写入同一浏览器的本地存储。
const stores=['summary','plans','libraries'];
const prefix='jabbar.planner.draft.';
export const revisionOf=row=>row?.revision??row?.time??null;
function openDB(){
 return new Promise((resolve,reject)=>{
  const op=indexedDB.open('jabbar-store-drafts',1);
  let closed=false;
  const fail=()=>{closed=true;clearTimeout(timer);reject(Error())};
  const timer=setTimeout(fail,3500);
  op.onupgradeneeded=()=>{for(const name of stores)op.result.createObjectStore(name)};
  op.onerror=op.onblocked=fail;
  op.onsuccess=()=>{clearTimeout(timer);if(closed)op.result.close();else resolve(op.result)};
 });
}
function request(db,write,action){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,write?'readwrite':'readonly');
  const timer=setTimeout(()=>{try{tx.abort()}catch{}reject(Error())},4500);
  tx.onabort=()=>{clearTimeout(timer);reject(tx.error)};
  try{
   const result=action(...stores.map(name=>tx.objectStore(name)));
   tx.oncomplete=()=>{clearTimeout(timer);resolve(result?.map(r=>r.result))};
  }catch(e){clearTimeout(timer);tx.abort();reject(e)}
 });
}
function local(id){
 try{
  const row=JSON.parse(localStorage.getItem(prefix+id));
  if(row?.[0]?.id===id&&Number.isFinite(row[0].time)&&typeof row[1]==='string'&&row[2])return row;
 }catch{}
}
export async function draftStore(){
 let db;
 const ownBackups=new Set();
 // 同一草稿的检查、写入及删除要跨页串行；localStorage 本身没有条件写入。
 async function exclusive(id,action){
  let acquired=false;
  try{
   if(navigator.locks?.request)return await navigator.locks.request(prefix+id,()=>{
    acquired=true;
    return action();
   });
  }catch(e){if(acquired)throw e}
  return action();
 }
 try{
  db=await openDB();
  db.onversionchange=()=>{db.close();db=null};
 }catch{/* 本机单条记录仍可能可用。 */}
 async function all(){
  let rows=[];
  if(db){
   try{[rows]=await request(db,false,t=>[t.getAll()])}
   catch{db.close();db=null}
  }
  const map=new Map(rows.map(r=>[r.id,r]));
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   if(!key?.startsWith(prefix))continue;
   const id=key.slice(prefix.length),record=local(id);
   if(record&&(!map.has(id)||map.get(id).time<=record[0].time))map.set(id,record[0]);
  }
  return [...map.values()];
 }
 async function read(id,head=false){
  const fallback=local(id);
  if(!db)return fallback||[];
  try{
   const items=await request(db,false,(summary,...rest)=>(head?[summary]:[summary,...rest]).map(t=>t.get(id)));
   if(items[0]&&(!fallback||items[0].time>fallback[0].time))return items;
  }catch(e){if(!fallback)throw e}
  return fallback||[];
 }
 async function commit(summary,plan,library,keep,expected,same){
  const {id}=summary;
  const backup=localStorage.getItem(prefix+id)!==null;
  if(db&&!backup){
   try{
    let written=false;
    await request(db,true,(index,plans,models)=>{
     // 先在同一写事务里校验版本。别的标签页已删除或更新时，不能复用旧模型引用。
     const before=index.get(id),present=models.getKey(id);
     present.onsuccess=()=>{
      if(!same()||revisionOf(before.result)!==expected)return;
      try{
       index.put(summary,id);plans.put(plan,id);
       if(!keep||present.result===undefined)models.put(library(),id);
       written=true;
      }catch{index.transaction.abort()}
     };
    });
    return written;
   }catch{/* 整笔事务失败。仅在当前版本还有效时写备用记录。 */}
  }
  // WebKit 在锁交接时仍可能短暂读到另一进程的旧值。因此只有创建此条
  // 备用记录的当前页面才能覆盖它，重载或复制页在第一次编辑时另存。
  if(expected!==null&&!ownBackups.has(id))return false;
  const [current]=await read(id,true);
  if(!same()||revisionOf(current)!==expected)return false;
  const raw=JSON.stringify([summary,plan,library()]);
  if(backup&&revisionOf(local(id)?.[0])!==expected)return false;
  localStorage.setItem(prefix+id,raw);
  if(localStorage.getItem(prefix+id)!==raw)throw Error();
  ownBackups.add(id);
  return true;
 }
 function write(summary,plan,library,keep,expected,same){
  return exclusive(summary.id,()=>commit(summary,plan,library,keep,expected,same));
 }
 async function verified(row){
  const backup=local(row.id);
  if(backup&&revisionOf(backup[0])===row.revision)return true;
  if(!db)return false;
  const [head,plan,models]=await request(db,false,(index,plans,library)=>
   [index.get(row.id),plans.getKey(row.id),library.getKey(row.id)]);
  return revisionOf(head)===row.revision&&plan===row.id&&models===row.id;
 }
 async function erase(id){
  // 只写成备用记录时，不能因为主库拒绝写入而无法删除该记录。
  if(db){
   const [row]=await request(db,false,index=>[index.get(id)]);
   if(row)await request(db,true,(...tables)=>{for(const table of tables)table.delete(id)});
  }
  localStorage.removeItem(prefix+id);
  ownBackups.delete(id);
 }
 const remove=id=>exclusive(id,()=>erase(id));
 return {all,read,write,verified,remove,close:()=>db?.close()};
}
