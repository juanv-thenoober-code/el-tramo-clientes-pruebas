import {readFile,mkdir,writeFile,copyFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const paths=['public/index.html','public/styles.css','public/app.js','src/worker.mjs'];
const [page,css,js,worker]=await Promise.all(paths.map(p=>readFile(new URL(p,root),'utf8')));
await mkdir(new URL('dist/server/',root),{recursive:true});
await mkdir(new URL('dist/.openai/',root),{recursive:true});
await writeFile(new URL('dist/server/index.js',root),'const PAGE='+JSON.stringify(page)+';\nconst CSS='+JSON.stringify(css)+';\nconst CLIENT_JS='+JSON.stringify(js)+';\n'+worker);
await copyFile(new URL('.openai/hosting.json',root),new URL('dist/.openai/hosting.json',root));
console.log('Built portal Worker and embedded assets.');
