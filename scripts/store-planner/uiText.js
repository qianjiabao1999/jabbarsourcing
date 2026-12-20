// 只替换编号占位符。用户输入始终以纯文本形式交给浏览器。
export const uiText=JSON.parse(document.getElementById('messages').textContent);
export const format=(template,...values)=>template.replace(/\{([0-9]+)\}/g,(_,n)=>String(values[n]));
