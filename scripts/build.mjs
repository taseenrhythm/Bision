import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
mkdirSync('dist/server',{recursive:true});
const html=readFileSync('src/index.html','utf8')
 .replace('/* BISION_CSS */',()=>readFileSync('src/style.css','utf8'))
 .replace('/* BISION_CLIENT */',()=>readFileSync('src/client.js','utf8'));
const code=readFileSync('src/server.js','utf8');
writeFileSync('dist/server/index.js','const HTML='+JSON.stringify(html)+';\n'+code);
console.log('Bision build complete.');
