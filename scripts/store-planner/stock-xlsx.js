// 纯本地 OOXML。仅写入已知字段的文本和数值，不使用公式、超链接、宏或外部图像。
import {zipSync,strToU8} from 'three/examples/jsm/libs/fflate.module.js';

const ns='http://schemas.openxmlformats.org/',sheetNS=ns+'spreadsheetml/2006/main';
const rel=ns+'officeDocument/2006/relationships',pack=ns+'package/2006/relationships';
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const esc=v=>String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;')
 .replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const col=i=>String.fromCharCode(65+i);
const xml=s=>strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s);
const links=items=>xml('<Relationships xmlns="'+pack+'">'+items.map(([kind,path],i)=>
 '<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+kind+'" Target="'+path+'"/>').join('')+'</Relationships>');

function styles(){
 const font=document.documentElement.lang.startsWith('zh')?'SimSun':'Arial';
 const fonts=[[11,'203C3B'],[16,'FFFFFF',1],[11,'FFFFFF',1],[10,'305854'],[11,'863F0E']];
 const fills=['none','gray125','0B5852','12796F','E6F3EF','F3F8F7','FFF1CB'];
 // 正文、标题、版本说明、表头、隔行底色、可填写区域、待核对。
 const xf=[[0,0],[1,2],[3,4],[2,3],[0,5],[0,6],[4,4]];
 return xml('<styleSheet xmlns="'+sheetNS+'"><fonts count="'+fonts.length+'">'+
  fonts.map(([size,color,bold])=>'<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="'+font+'"/></font>').join('')+
  '</fonts><fills count="'+fills.length+'">'+fills.map((v,i)=>'<fill><patternFill patternType="'+(i<2?v+'"/>':'solid"><fgColor rgb="FF'+v+'"/><bgColor indexed="64"/></patternFill>')+'</fill>').join('')+
  '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+xf.length+'">'+
  xf.map(([f,b],i)=>'<xf xfId="0" numFmtId="0" fontId="'+f+'" fillId="'+b+'" borderId="0" applyAlignment="1" applyFill="1" applyFont="1">'+
   '<alignment vertical="center" wrapText="1"'+(i===3?' horizontal="center"':'')+'/></xf>').join('')+
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
}
function cell(row,i,value,style){
 const attr=' r="'+col(i)+row+'" s="'+style+'"';
 if(value==null||value==='')return '<c'+attr+'/>';
 return typeof value==='number'&&Number.isFinite(value)?'<c'+attr+'><v>'+value+'</v></c>':
  '<c'+attr+' t="inlineStr"><is><t xml:space="preserve">'+esc(value)+'</t></is></c>';
}

function sheet({name,headers,widths,rows=[],input=0,alert=-1,readOnlyRow=-1,hint,image},context){
 const last=col(widths.length-1),n=rows.length+4;
 const rtl=document.dir==='rtl'?' rightToLeft="1"':'';
 const row=(r,h,data)=>'<row r="'+r+'" ht="'+h+'" customHeight="1">'+data+'</row>';
 const header=row(1,31,cell(1,0,'Jabbar Sourcing  /  '+name,1))+
  row(2,32,cell(2,0,context,2))+row(3,35,cell(3,0,hint,2));
 const filters=image?'':'<autoFilter ref="A4:'+last+n+'"/>';
 const freeze=image?'':'<pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A5" sqref="A5"/>';
 const body=image?'':row(4,39,headers.map((v,i)=>cell(4,i,v,3)).join(''))+rows.map((values,j)=>{
  const height=Math.min(330,Math.max(26,...values.map((v,i)=>typeof v==='string'?
   Math.ceil((v.replace(/[^\x00-\x7F]/g,'xx').length+1)/Math.max(8,widths[i]-3))*16+6:0)));
  return row(j+5,height,values.map((v,i)=>cell(j+5,i,v,
   j===readOnlyRow?4:i>=widths.length-input?5:i===alert&&v?6:j%2?4:0)).join(''));
 }).join('');
 return xml('<worksheet xmlns="'+sheetNS+'" xmlns:r="'+rel+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'+
  '<sheetViews><sheetView workbookViewId="0" showGridLines="0"'+rtl+'>'+freeze+'</sheetView></sheetViews>'+
  '<cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+
  '</cols><sheetData>'+header+body+'</sheetData>'+filters+
  '<mergeCells count="3">'+[1,2,3].map(i=>'<mergeCell ref="A'+i+':'+last+i+'"/>').join('')+'</mergeCells>'+
  '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.5" header="0.2" footer="0.22"/>'+
  '<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="'+(image?1:0)+'"/>'+
  '<headerFooter><oddFooter>&amp;LJabbar Sourcing&amp;C&amp;A&amp;R&amp;P / &amp;N</oddFooter></headerFooter>'+
  (image?'<drawing r:id="rId1"/>':'')+'</worksheet>');
}

function drawing({width,height}){
 const scale=Math.min(1110/width,810/height)*9525,w=Math.round(width*scale),h=Math.round(height*scale);
 const box='cx="'+w+'" cy="'+h+'"';
 return xml('<xdr:wsDr xmlns:xdr="'+ns+'drawingml/2006/spreadsheetDrawing" xmlns:a="'+ns+'drawingml/2006/main" xmlns:r="'+rel+'">'+
  '<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'+
  '<xdr:ext '+box+'/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Jabbar Sourcing"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>'+
  '<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'+
  '<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+box+' /></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>'+
  '</xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>');
}

// 一张内嵌的本地示意图，所有编号和颜色来自生成后的模型。原始图纸不进入压缩包。
export function workbook(tabs,context){
 const entries={},types=[],parts=[],names=[],titles=[];
 const add=(file,type,data)=>{
  entries['xl/'+file]=data;
  const isDrawing=type==='drawing';
  types.push('<Override PartName="/xl/'+file+'" ContentType="'+(isDrawing?'application/vnd.openxmlformats-officedocument.drawing+xml':mime+type+'+xml')+'"/>');
 };
 add('styles.xml','styles',styles());
 parts.push(['styles','styles.xml']);
 for(const [i,tab] of tabs.entries()){
  const num=i+1,file='sheet'+num+'.xml';
  add('worksheets/'+file,'worksheet',sheet(tab,context));
  parts.push(['worksheet','worksheets/'+file]);
  names.push('<sheet name="'+esc(tab.name)+'" sheetId="'+num+'" r:id="rId'+parts.length+'"/>');
  // 数据页续打前四行（含版本和表头），单页图片不重复标题。工作表名必须按本地编号引用。
  if(!tab.image)titles.push('<definedName name="_xlnm.Print_Titles" localSheetId="'+i+'">'+
   esc("'"+tab.name.replaceAll("'","''")+"'!$1:$4")+'</definedName>');
  if(tab.image){
   entries['xl/worksheets/_rels/'+file+'.rels']=links([['drawing','../drawings/drawing1.xml']]);
   add('drawings/drawing1.xml','drawing',drawing(tab.image));
   entries['xl/drawings/_rels/drawing1.xml.rels']=links([['image','../media/plan.png']]);
   entries['xl/media/plan.png']=[tab.image.data,{level:0}];
  }
 }
 add('workbook.xml','sheet.main',xml('<workbook xmlns="'+sheetNS+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets>'+
  names.join('')+'</sheets><definedNames>'+titles.join('')+'</definedNames></workbook>'));
 entries['_rels/.rels']=links([['officeDocument','xl/workbook.xml']]);
 entries['xl/_rels/workbook.xml.rels']=links(parts);
 entries['[Content_Types].xml']=xml('<Types xmlns="'+ns+'package/2006/content-types">'+
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
  '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+types.join('')+'</Types>');
 return new Blob([zipSync(entries,{level:4})],{type:mime+'sheet'});
}
