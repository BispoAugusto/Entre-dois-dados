import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
const url=process.env.SUPABASE_URL||'',key=process.env.SUPABASE_PUBLISHABLE_KEY||'';
if(Boolean(url)!==Boolean(key)||process.env.VERCEL && !url) throw Error('Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY na Vercel.');
if(url && new URL(url).protocol!=='https:') throw Error('Use HTTPS.');
if(key && !key.startsWith('sb_publishable_') && !(key.split('.').length===3 && JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='anon')) throw Error('Use somente a chave publicável ou anon.');
await mkdir('dist',{recursive:true});
const modules=['config','cloud','demo','sheet','console','dice','app'];
for(const file of ['index.html','style.css','sheet.css','console.css',...modules.filter(x=>x!=='config').map(x=>x+'.js')]) await copyFile(file,'dist/'+file);
await writeFile('dist/config.js','export default '+JSON.stringify({url,key})+';');
if(!url){
  let html=await readFile('index.html','utf8');
  for(const f of ['style','sheet','console']) html=html.replace('<link rel="stylesheet" href="./'+f+'.css">','<style>'+await readFile(f+'.css','utf8')+'</style>');
  const imports={};
  for(const f of modules){
    const code=(await readFile(f+'.js','utf8')).replace(/(['"])\.\/([\w-]+)\.js\1/g,"'edd-$2'");
    imports['edd-'+f]='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
  }
  await writeFile('dist/Mesa-Daggerheart.html',html.replace('<script type="module" src="./app.js"></script>','<script type="importmap">'+JSON.stringify({imports})+'</script><script type="module">import "edd-app";</script>'));
}
