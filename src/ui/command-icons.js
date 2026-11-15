import {el} from './dom.js';
// Consistent, scalable silhouettes; avoid ambiguous font glyphs across platforms.
const paths={
 embark:'M3 16h26l-5 8H9Z M16 3v12 M11 10l5 5 5-5 M5 27q4-3 8 0t8 0t8 0',
 stop:'M9 4h14l7 12-7 12H9L2 16Z M11 11h10v10H11Z',
 attackMove:'M5 27 24 8 M18 5l9-2-2 9 M6 5l5 6 M4 9l5-5 M21 22l6 6 M19 25l6-6',
 rally:'M8 29V3 M9 5h17l-4 6 4 6H9 M3 29h11',
 diplomacy:'M3 11l7-5 6 3 6-3 7 5 M3 11l7 13 4 1 14-12 M10 7l-4 6 M16 9l-5 6 3 3 5-5 8 8 M15 24l3 3 4-3 M19 21l4 4 3-3',
 posts:'M7 5h18v23H7Z M12 10a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M11 24v-2q5-8 10 0v2',
 decrees:'M7 4h19v22H9q-5 0-5-4V8q0-4 3-4Z M11 10h10 M11 15h10 M11 20h7',
 build:'M3 28l17-17 M15 5l4-4 10 10-4 4Z M6 4l22 24 M3 3l6 1-1 5-4 1Z',
 back:'M14 7 4 16l10 9 M5 16h15q8 0 8 10',
 cancel:'M8 8l16 16 M24 8 8 24',
 cities:'M3 28V12h10v16 M13 28V4h8v24 M21 28V15h8v13 M6 16h4 M16 9h2 M16 15h2 M24 19h2',
 scale:'M5 23h22 M8 17h16 M11 11h10 M16 3v19 M12 7l4-4 4 4',
 raze:'M4 27 24 7 M14 5q10-6 15 8 M6 28l-3-3',
 default:'M7 4h18v24H7Z M11 10h10 M11 16h10 M11 22h7'
};
export function commandIcon(id){
 const key=id==='board'||id==='embark'||id==='unload'||id==='disembark'?'embark':id==='gov:local'||id==='gov:royal'||id==='posts'?'posts':id;
 const span=el('span',{class:'command-symbol command-vector','aria-hidden':'true'});
 span.innerHTML=`<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]||paths.default}"/></svg>`;
 return span;
}
