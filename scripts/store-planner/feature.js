// 非标中岛与标准货架共用占地尺寸；独立标记，避免把展示台算成普通双面架。
export const displays={};
export function classify(m){
 let special=0;
 for(const u of m.units){
  u.exhibit=null;
  if(u.drawing||u.fixture||!displays.beauty||!displays.toys||!m.config.exhibits||u.type!=='island'||u.w<.76||u.d<.70)continue;
  if(u.cat!==3&&u.cat!==5)continue;
  u.exhibit=u.cat===3?'beauty':'toys';special++;
 }
 m.info.special=special;
 return m;
}
