// 从十语文案和模板生成独立工具页，首页只放跳转卡片；无远程脚本、无上传接口。
import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {terms,productTerms} from './quote-terms.mjs';

const src=fileURLToPath(new URL('.',import.meta.url));
const root=join(src,'../..');
const output=join(root,'assets/store-planner');
const read=p=>readFile(join(src,p),'utf8');
const pkg=JSON.parse(await read('../../package.json'));
const origin='https://www.jabbarsourcing.com';
const version='studio-20261228b';
const codes=['zh','en','es','ar','fr','pt','ru','de','it','tr'];
const languages=['中文','English','Español','العربية','Français','Português','Русский','Deutsch','Italiano','Türkçe'];
const home=l=>l==='zh'?'/':'/'+l+'/';
const lang=l=>l==='zh'?'zh-CN':l;
const direction=l=>l==='ar'?'rtl':'ltr';
const path=l=>home(l)+'store-planner/';
const url=l=>origin+path(l);
const pairs=[['x-default',url('en')],...codes.map(l=>[l==='zh'?'zh-Hans':l,url(l)])];
const alternates=pairs.map(([key,href])=>'<link rel="alternate" hreflang="'+key+'" href="'+href+'" />').join('\n');
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const vars=s=>(s.match(/\{\d+\}/g)||[]).sort().join();
const template=await read('page.tpl');
const rows=(await read('messages.tsv')).trim().split(/\r?\n/).map(line=>line.split('\t'));
assert.deepEqual(rows.shift(),['key',...codes]);
const messages=codes.map(()=>Object.create(null));
for(const [key,...row] of rows){
 assert.match(key,/^[A-Za-z][A-Za-z0-9]*$/);
 assert(!Object.hasOwn(messages[0],key),key);
 assert.equal(row.length,codes.length,key);
 row.forEach((value,i)=>{
  assert(value.trim().length>0&&!/DRAFT|TODO|FIXME/.test(value)&&vars(value)===vars(row[0]),key+': '+codes[i]);
  if(i)assert(!/\p{Script=Han}/u.test(value),key+': '+codes[i]);
  messages[i][key]=value;
 });
}
// 订单工具也要识别旧版导出的十语清单，无需额外联网读取模板。
const workerPath=join(root,'assets/calculator-order-worker.js');
const worker=await readFile(workerPath,'utf8');
const stockKeys=['modelCode','modelType','stockGoods','plannedQty','stockOrder','stockSample','stockRackCount',
 'stockSummary','stockFixtures','stockByRack','stockLevelsList','stockMap','stockNotes','reserveTill','checkout','endAccessory','stockReview'];
const columns=Object.fromEntries(stockKeys.map(key=>[key,messages.map(t=>t[key])]));
columns.fixtureSize=messages.map(t=>t.dimensions+' (mm)');
const marker=/  var STOCK_LABELS = [\s\S]*?; \/\/ stock-labels/;
assert(marker.test(worker));
const updated=worker.replace(marker,()=> '  var STOCK_LABELS = '+JSON.stringify(columns,null,2).replaceAll('\n','\n  ')+'; // stock-labels');
if(updated!==worker)await writeFile(workerPath,updated);
// 只打包各语言的词条长度，生成摘要时一次计算换语后的上限，不加载其余九份字典。
const quoteLengths=Object.fromEntries(terms.map(key=>[key,messages.map(t=>t[key].replace(/\{\d+\}/g,'').length)]));
await mkdir(output,{recursive:true});
const app=await build({
 absWorkingDir:src,entryPoints:['app.js'],outfile:join(output,'app.js'),bundle:true,format:'esm',platform:'browser',
 define:{__QUOTE_LENGTHS__:JSON.stringify(quoteLengths)},
 external:['/assets/store-planner/*'],charset:'utf8',target:'es2022',minify:true,legalComments:'inline',metafile:true,write:false
});
// 去除内嵌着色器的行尾空白，保留换行与许可声明。
await writeFile(join(output,'app.js'),app.outputFiles[0].text.replace(/[ \t]+\n/g,'\n').replace(/^ +(?=\t)/gm,''));
for(const file of Object.keys(app.metafile.inputs)){
 if(file.startsWith('../')||file==='<define:__QUOTE_LENGTHS__>')continue;
 const source=await read(file);
 for(const [,key] of source.matchAll(/(?<!\/)\buiText\.(\w+)/g))assert(Object.hasOwn(messages[0],key),file+': '+key);
}
// 从主站样式取得同一组字体与语言映射，不加载首页的布局规则。
const mainStyles=await read('../../styles.css');
const stack=['font-latin','font-cjk','font-arabic','font-mono-stack','sans','display'].map(key=>{
 const found=mainStyles.match(new RegExp('--'+key+':[^;]+;'));
 assert(found,'缺少主站字体 '+key);
 return found[0];
});
const heading=mainStyles.match(/\.team-heading h1\s*\{[^}]*font-family:\s*([^;]+);/);
assert(heading,'找不到首页主标题字体');
stack.push('--font-store-heading:'+heading[1]+';');
const overrides=mainStyles.match(/html\[lang(?:\^)?="(?:zh|ar)"\]\s*\{[^}]*--sans:[^}]*\}/g);
assert.equal(overrides.length,2);
// 移动 WebKit 模式中 body 可能取不到根节点的变量，正文和画布都使用同一份主站字族。
const localeRules=overrides.map(rule=>rule.replace(/^(html\[[^\]]+\])\s*\{/,'$1,$1 body{'));
const css=':root,body{'+stack.join('')+'}\n'+localeRules.join('\n')+'\n'+await read('style.css');
await build({stdin:{contents:css,loader:'css'},outfile:join(output,'studio.min.css'),minify:true,charset:'utf8'});
const pdf=pkg.devDependencies['pdfjs-dist'];
for(const worker of [false,true]){
 const dest=(worker?'pdf-worker-':'pdf-')+pdf+'.js';
 assert((await read('input.js')).includes('/'+dest),'请同步 PDF 版本 '+dest);
 await copyFile(join(root,'node_modules/pdfjs-dist/build/',worker?'pdf.worker.min.mjs':'pdf.min.mjs'),join(output,dest));
}
const notes=await Promise.all(['three','pdfjs-dist'].map(async id=>id+' '+pkg.devDependencies[id]+'\n'+await read('../../node_modules/'+id+'/LICENSE')));
await writeFile(join(output,'LICENSES.txt'),notes.join('\n\n'));
for(const [i,l] of codes.entries()){
 const t=messages[i];
 const opts=codes.map((option,j)=>'<option value="'+option+'" lang="'+lang(option)+'" dir="'+direction(option)+'"'+(l===option?' selected':'')+'>'+languages[j]+'</option>').join('');
 const tags={
  LANG:lang(l),DIR:direction(l),ALTERNATES:alternates,CANONICAL:url(l),TITLE:escape(t.title),DESCR:escape(t.description),
  HOME:home(l),PATH:path(l),VERSION:version,OPTIONS:opts,MESSAGES:JSON.stringify(t).replaceAll('<','\\u003c')
 };
 const html=template.replace(/\{\{([\w.]+)\}\}/g,(_,key)=>{
  if(key.startsWith('t.'))return escape(t[key.slice(2)]);
  assert(Object.hasOwn(tags,key),key);
  return tags[key];
 });
 const ids=new Set();
 for(const [,id] of html.matchAll(/\sid="([^"]+)"/g)){
  assert(!ids.has(id),l+' 设计室元素编号重复：'+id);
  ids.add(id);
 }
 const inquiry=await readFile(join(root,home(l),'inquiry/index.html'),'utf8');
 assert(inquiry.includes('data-plan-ready="'+escape(t.quoteReady)+'" data-plan-retry="'+escape(t.quoteRetry)+'"'),l+' 询价页提示与设计室不同步');
 // 共享少量本地词条供询价草稿切换语言；不向设计页或服务器回传草稿。
 const dictionary=Object.fromEntries(terms.map(k=>{assert(t[k],k);return [k,t[k]]}));
 const item='                      <small id="inquiry-plan-delta" class="inquiry-field-hint" role="status" hidden data-product-keys="'+productTerms.join(' ')+'" data-plan-terms="'+escape(JSON.stringify(dictionary))+'"></small>';
 const localized=inquiry.replace(/^ +<small id="inquiry-plan-delta".*<\/small>\n/m,'')
  .replace(/^( +<small [^>]*id="inquiry-quantity-hint".*<\/small>)$/m,(_,hint)=>hint+'\n'+item);
 assert(localized.includes(item),l+' 数量提示缺失');
 if(localized!==inquiry)await writeFile(join(root,home(l),'inquiry/index.html'),localized);
 const page=join(root,path(l),'index.html');
 await mkdir(dirname(page),{recursive:true});
 await writeFile(page,html);
 const homeFile=join(root,home(l),'index.html');
 const before=await readFile(homeFile,'utf8');
 const marker='            <div class="company-intro-layout company-intro-metrics-layout container-wide">';
 const entry=[
  '            <a class="planner-entry container-wide" href="store-planner/">',
  '              <img src="/assets/store-planner/shop-small-v1.webp" srcset="/assets/store-planner/shop-small-v1.webp 600w, /assets/store-planner/shop-v1.webp 1200w" sizes="(max-width: 640px) 95vw, 340px" alt="'+escape(t.exampleAlt)+'" width="600" height="375" loading="lazy" decoding="async" />',
  '              <span class="planner-copy"><strong>'+escape(t.heading)+'</strong><span>'+escape(t.introText)+'</span></span>',
  '              <span class="planner-start">'+escape(t.introButton)+'<span aria-hidden="true">'+(l==='ar'?'←':'→')+'</span></span>',
  '            </a>'
 ].join('\n');
 const clean=before.replace(/^            <a class="planner-entry container-wide"[^]*?^            <\/a>\n/m,'');
 assert.equal(clean.split(marker).length,2,l);
 const after=clean.replace(marker,()=>entry+'\n'+marker);
 if(after!==before)await writeFile(homeFile,after);
}
console.log('已生成门店设计室：%d 种语言，%d 项文案。',codes.length,rows.length);
