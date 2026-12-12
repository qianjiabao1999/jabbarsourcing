import assert from "node:assert/strict";

export async function waitForStableTarget(target, scope) {
  const settled = await target.evaluate(el => new Promise(resolve => {
    const start=performance.now();
    let last, since=start;
    function sample(now) {
      const box=el.getBoundingClientRect();
      const pos=[scrollY,scrollX,box.left,box.top,box.width,box.height,el.scrollLeft,el.scrollTop,el.scrollWidth];
      if (!last || pos.some((v,i)=>Math.abs(v-last[i])>0.25)) since=now;
      last=pos;
      if (now-since>=250) resolve(true);
      else if (now-start>5000 || !el.isConnected) resolve(false);
      else requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }));
  assert(settled, scope+": 目标位置未停稳");
}

// 先等浏览器完成上一控件的聚焦滚动，再操作一次。试探不派发事件，
// 不能靠重试或直接改 open/aria-pressed 掩盖点击没有命中的情况。
export async function activateStableTarget(target, scope, tap = false) {
  const perform = options => tap ? target.tap(options) : target.click(options);
  await waitForStableTarget(target, scope+"：上次操作");
  await target.evaluate(async el => {
    await document.fonts.ready;
    el.scrollIntoView({block:"center", inline:"center", behavior:"instant"});
  });
  await perform({trial:true});
  await waitForStableTarget(target, scope);
  const result = await target.evaluateHandle(el => {
    const record = {clicked:false, hit:false, label:""};
    record.observe = event => {
      record.hit = event.isTrusted && event.composedPath().includes(el);
      record.label = event.target.tagName+"."+event.target.className;
      record.clicked = true;
    };
    document.addEventListener("click",record.observe,{capture:true,once:true});
    return record;
  });
  try {
    await perform();
    await target.page().waitForFunction(record=>record.clicked,result,{timeout:4000});
    const actual=await result.evaluate(record=>({hit:record.hit,label:record.label}));
    assert(actual.hit,scope+": 实际点击到 "+actual.label);
  } finally {
    await result.evaluate(record=>document.removeEventListener("click",record.observe,true));
    await result.dispose();
  }
}
