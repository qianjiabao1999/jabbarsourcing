const paths={
 cube:'M3 7 12 2l9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10 M8 4l9 5',
 map:'M3 3h18v18H3z M3 11h7v10 M10 11V8 M16 3v7h5 M16 15v6',
 eye:'M2 12Q12 -4 22 12Q12 28 2 12z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
 play:'M6 3.5v17L20 12z',pause:'M8 4v16M16 4v16',close:'M5 5l14 14M19 5 5 19',
 expand:'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6',
 collapse:'M4 10h6V4M14 4v6h6M20 14h-6v6M10 20v-6H4',
 along:'M5 4h5v16H5z M14 4h5v16h-5z',
 across:'M4 5h16v5H4z M4 14h16v5H4z',
 upload:'M12 16V3 M7 8l5-5 5 5 M3 14v6h18v-6',
 download:'M12 3v13 M6 10l6 6 6-6 M3 15v6h18v-6',
 edit:'M15 4l5 5M3 21l5.5-1L21 7.5 16.5 3 4 15.5z',
 undo:'M9 5 3 11l6 6 M4 11h9q8 0 8 9',
 reset:'M3 4v6h6 M3 10a9 9 0 1 1 1 7',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
 scan:'M8 3H3v5 M16 3h5v5M8 21H3v-5 M16 21h5v-5M3 12h18',
 paper:'M6 3h9l4 4v14H6z M14 3v6h5M9 13h6 M9 17h6',
 grid:'M4 4h16v16H4z M4 9h16M4 14h16M11 9v11',
 numbers:'M10 4 7 20M17 4l-3 16M4 9h17M3 15h17',
 copy:'M8 8h13v13H8z M4 15H3V3h12v1'
};
export function icon(name){
 const make=type=>document.createElementNS('http://www.w3.org/2000/svg',type);
 const s=make('svg'),p=make('path');
 const attrs={'aria-hidden':'true',viewBox:'0 0 24 24',fill:name==='play'?'currentColor':'none',stroke:'currentColor','stroke-width':name==='pause'?3:1.8,'stroke-linejoin':'round','stroke-linecap':'round'};
 for(const [k,v] of Object.entries(attrs))s.setAttribute(k,v);
 p.setAttribute('d',paths[name]);s.append(p);return s;
}
export function icons(){for(const node of document.querySelectorAll('[data-ic]'))node.replaceWith(icon(node.dataset.ic))}
