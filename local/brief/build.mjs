import { readFileSync,writeFileSync } from 'node:fs';
const read=(path,encoding='utf8')=>readFileSync(new URL(path,import.meta.url),encoding);
const assets='../../dist/assets/';
const css=read(assets+'css/brand.css').replace(/\.\.\/fonts\/([\w-]+\.woff2)/g,(_,font)=>'data:font/woff2;base64,'+read(assets+'fonts/'+font,'base64'));
const licenses=['Inter','PlusJakartaSans'].map(name=>read(assets+'fonts/'+name+'-OFL.txt')).join('\n');
writeFileSync(process.argv[2]||'NeuroNest.html',read('page.html')
.replace('/*brand*/',()=>css+'\n/*'+licenses+'*/')
.replace('<!--mark-->',()=>read(assets+'brand/neuronest-icon-dark.svg'))
.replace('//logic',()=>read('scope.mjs').replace('export function','function')));
