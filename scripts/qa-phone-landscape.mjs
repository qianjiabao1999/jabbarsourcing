// 只走公开浏览路径，不提交表单。
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const base=new URL(process.env.BASE_URL||"http://127.0.0.1:4173").origin;
const locales=["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const path=l=>l==="zh"?"/":"/"+l+"/";

async function gotoSection(p,id){
  await p.locator("#"+id).evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
  await p.waitForFunction(id=>{
    const r=document.getElementById(id).getBoundingClientRect(),h=document.querySelector("header.site-nav").getBoundingClientRect().bottom;
    return scrollY>0 && r.top>=h-1 && r.top<=h+80;
  },id);
}
for(const type of [chromium,webkit]){
  const b=await type.launch();
  try{for(const [i,l] of locales.entries()){
    const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
    const writes=[];
    try{
      await c.route("**/*",r=>{
        if(!["GET","HEAD"].includes(r.request().method())){writes.push(r.request().method());return r.abort();}
        return new URL(r.request().url()).origin===base?r.continue():r.abort();
      });
      const p=await c.newPage();p.setDefaultTimeout(9000);
      const scope=type.name()+"/"+l,menu=p.locator(".site-nav-language"),trigger=menu.locator("summary");
      await p.goto(base+path(l));await p.evaluate(()=>document.fonts.ready);
      if(l==="en" || l==="ar"){
        const open=()=>menu.evaluate(el=>el.open);
        // 原生 Space 仍可开关语言按钮；列表内浏览选项不等于翻动背景。
        await trigger.press("Space");assert(await open(),scope+": Space 打开原生按钮");
        await trigger.press("Space");assert(!await open(),scope+": Space 关闭原生按钮");
        await trigger.press("Enter");
        const option=menu.locator(".language-options a").first();
        await option.press("ArrowDown");await option.press("ArrowUp");
        assert(await open(),scope+": 列表内方向键不能关闭菜单");
        for(const key of ["ArrowDown","ArrowUp"]){
          if(!await open())await trigger.press("Enter");
          await trigger.press(key);
          assert(!await open(),scope+": 菜单外方向键应关闭 "+key);
        }
        await trigger.press("Enter");await trigger.evaluate(el=>el.blur());
        assert(await open() && await p.evaluate(()=>document.activeElement===document.body),scope+": 页面已获得键盘输入");
        const y=await p.evaluate(()=>scrollY);await p.keyboard.press("Space");
        await p.waitForFunction(before=>scrollY>before+10,y);
        assert(!await open(),scope+": 页面空格仍可翻页，旧菜单已收起");
        await p.goto(base+path(l));await p.evaluate(()=>document.fonts.ready);
      }
      await trigger.tap();await menu.locator(".language-options").evaluate(el=>{el.scrollTop=el.scrollHeight;});
      assert(await menu.evaluate(el=>el.open),scope+": 菜单内滚动不关闭");
      // 使用真实的背景滚动输入而非布局引发的 scroll；菜单滚动、Tab 移动不会被当作滑动背景。
      const nl=locales[(i+1)%locales.length],target=menu.locator('a[lang="'+(nl==="zh"?"zh-CN":nl)+'"]');
      assert(await p.evaluate(()=>!document.elementFromPoint(195,810)?.closest("header.site-nav")),scope+": 起点应位于菜单外");
      if(type===chromium){
        const input=await c.newCDPSession(p);
        for(const [kind,y] of [["touchStart",810],["touchMove",790],["touchMove",758],["touchEnd",0]])
          await input.send("Input.dispatchTouchEvent",{type:kind,touchPoints:y?[{x:195,y}]:[]});
        await input.detach();
      }else{
        // Playwright 没有移动 WebKit 的原生滑动 API；单测同一事件路径，内容滚动随后由浏览器执行。
        await p.evaluate(()=>document.elementFromPoint(195,810).dispatchEvent(new Event("touchmove",{bubbles:true})));
      }
      await p.waitForFunction(()=>!document.querySelector(".site-nav-language").open);
      assert(await p.evaluate(()=>new Promise(resolve=>{
        let y=scrollY;const start=performance.now();let stable=start;
        function frame(now){
          if(y!==scrollY){y=scrollY;stable=now;}
          if(now-stable>=180)return resolve(true);
          if(now-start>4500)return resolve(false);requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      })),scope+": 滑动背景已停稳");
      await gotoSection(p,"services");await trigger.tap();
      assert.equal(await target.getAttribute("href"),path(nl)+"#services");await p.keyboard.press("Escape");
      await p.setViewportSize({width:844,height:390});
      // 转屏会重排图库、字体和吸顶栏；先观察新布局稳定，再模拟用户实际读到评价。
      assert(await p.evaluate(async()=>{
        await document.fonts.ready;
        return new Promise(resolve=>{
          const start=performance.now();let last="",since=start;
          function check(now){
            const snapshot=[innerWidth,document.documentElement.scrollHeight,document.getElementById("reviews").offsetTop,
              document.querySelector("header.site-nav").offsetHeight].join("/");
            if(last!==snapshot){last=snapshot;since=now;}
            if(innerWidth===844&&now-since>=180)return resolve(true);
            if(now-start>=5000)return resolve(false);requestAnimationFrame(check);
          }
          requestAnimationFrame(check);
        });
      }),scope+": 横屏布局稳定");
      await gotoSection(p,"reviews");
      const layout=await p.locator(".phone-quote").evaluate(q=>{
        const b=q.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(q);
        const text=range.getBoundingClientRect(),rail=document.querySelector(".phone-chapters").getBoundingClientRect(),title=document.querySelector("#reviews h2").getBoundingClientRect(),h=document.querySelector("header.site-nav").getBoundingClientRect();
        return {width:innerWidth,qright:b.right,onRight:b.left>=rail.right-1,center:Math.abs(b.left+b.right-text.left-text.right)/2,
          bar:h.height,title:title.top,hbottom:h.bottom,overflow:document.documentElement.scrollWidth-innerWidth};
      });
      assert(layout.width-layout.qright<35&&layout.onRight&&layout.center<=1&&layout.overflow<=1&&layout.bar<90&&layout.title>=layout.hbottom-1,scope+": 横屏报价居右、文字居中、标题可见 "+JSON.stringify(layout));
      await trigger.tap();assert.equal(await target.getAttribute("href"),path(nl)+"#reviews");
      // 转屏后首次打开的原生 details 在后续绘制中重算可视高度，须限时看到实际面板。
      await p.waitForFunction(()=>{
        const m=document.querySelector(".site-nav-language"),r=m.getBoundingClientRect(),a=m.querySelector(".language-options").getBoundingClientRect();
        const top=document.querySelector("header.site-nav").getBoundingClientRect().bottom,x=r.x+r.width/2;
        return m.open && a.top>=top-1 && a.bottom<=innerHeight+1 && a.bottom>a.top && a.left<=x && a.right>=x;
      },null,{timeout:2000});
      const internal=await menu.locator(".language-options").evaluate(el=>{
        const y=scrollY;el.scrollTop=el.scrollHeight;
        return {moved:el.scrollTop>0,open:el.closest("details").open,background:Math.abs(y-scrollY)};
      });
      assert(internal.moved&&internal.open&&internal.background<=1,scope+": 横屏只有列表内部滚动，背景和菜单均保持");
      await target.tap();await p.waitForURL(base+path(nl)+"#reviews");
      await p.waitForFunction(()=>scrollY>0&&document.querySelector("#reviews h2").getBoundingClientRect().top<innerHeight);
      await trigger.tap();
      const q=await p.locator(".phone-quote").boundingBox();await p.touchscreen.tap(q.x+q.width/2,q.y+q.height/2);await p.waitForURL(base+path(nl)+"inquiry/");
      const back=p.locator(".site-nav-mobile-return-home");
      assert(await back.isVisible(),scope+": 横屏询价返回可见");
      assert.equal(await back.getAttribute("href"),"../#reviews",scope);
      await back.tap();await p.waitForURL(base+path(nl)+"#reviews");
      await p.waitForFunction(()=>{const t=document.querySelector("#reviews h2").getBoundingClientRect();return scrollY>0&&t.top>=document.querySelector("header.site-nav").getBoundingClientRect().bottom-1&&t.bottom<=innerHeight;});
      assert.deepEqual(writes,[]);console.log(scope+": 竖屏内外滚动、横屏报价、换语和返回均通过");
    }finally{await c.close();}
  }
  // 同宽细指针电脑与较高的触屏平板均不进入手机横屏导航。
  for(const [h,touch] of [[390,false],[768,true]]){
    const c=await b.newContext({viewport:{width:844,height:h},hasTouch:touch,serviceWorkers:"block"});
    try{await c.route("**/*",r=>new URL(r.request().url()).origin===base&&r.request().method()==="GET"?r.continue():r.abort());
      const p=await c.newPage();await p.goto(base+"/ar/");assert(!await p.locator(".phone-quote").isVisible());
    }finally{await c.close();}
  }
  }finally{await b.close();}
}
