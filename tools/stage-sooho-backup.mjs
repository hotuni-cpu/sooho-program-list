// Build an isolated Supabase CLI project. No upload, network or secrets.
import {mkdtemp,mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// Keep the default function-only build. SQL is included only for the chosen backend.
const args=process.argv.slice(2);
if(args.length>1||args.some(a=>!['--supabase','--r2'].includes(a)))throw Error('Expected --supabase or --r2');
const root=new URL('../',import.meta.url),dir=await mkdtemp(join(tmpdir(),'sooho-edge-'));
const functions=join(dir,'supabase','functions'),shared=join(functions,'_shared'),edge=join(functions,'sooho-backup');
await mkdir(shared,{recursive:true});await mkdir(edge);
for(const name of ['sound-worker.js','music-study.js','full-server.js','private-store.js','homr-models.js','gpt-review.js']){
  await copyFile(new URL('worker/'+name,root),join(shared,name));
}
const source=await readFile(new URL('supabase/functions/sooho-backup/index.ts',root),'utf8');
await writeFile(join(edge,'index.ts'),source.replaceAll('../../../worker/','../_shared/'));
await copyFile(new URL('supabase/functions/sooho-backup/bucket.js',root),join(edge,'bucket.js'));
await copyFile(new URL('supabase/config.toml',root),join(dir,'supabase','config.toml'));
if(args.length){
  const migrations=join(dir,'supabase','migrations');
  await mkdir(migrations);
  const scripts=['20261217000000_sooho_backup.sql'];
  if(args[0]==='--supabase')scripts.push('20261218000000_private_store.sql');
  for(const file of scripts)await copyFile(new URL('supabase/migrations/'+file,root),join(migrations,file));
}
console.log(dir);
