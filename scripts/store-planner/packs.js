// 让三个并行资源的网络错误也进入启动流程的失败提示，防止页面停在零进度。
export let nativePack,compactPack;
export async function loadPacks(){
 const [display,products,lite]=await Promise.all([
  import('/assets/store-planner/display-v1.js'),
  import('/assets/store-planner/products-v1.js'),
  import('/assets/store-planner/lite-v1.js')
 ]);
 nativePack=products.nativePack;compactPack=lite.compactPack;
 if(!nativePack||!compactPack||!display.realPack||!display.specialPack)throw Error();
 return display;
}
