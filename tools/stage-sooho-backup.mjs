// Build an isolated Supabase CLI project. No upload, network or secrets.
import {mkdtemp,mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=new URL('../',import.meta.url),dir=await mkdtemp(join(tmpdir(),'sooho-edge-'));
const functions=join(dir,'supabase','functions'),shared=join(functions,'_shared'),edge=join(functions,'sooho-backup');
await mkdir(shared,{recursive:true});await mkdir(edge);
for(const name of ['sound-worker.js','full-server.js','private-store.js','homr-models.js','gpt-review.js']){
  await copyFile(new URL('worker/'+name,root),join(shared,name));
}
const source=await readFile(new URL('supabase/functions/sooho-backup/index.ts',root),'utf8');
await writeFile(join(edge,'index.ts'),source.replaceAll('../../../worker/','../_shared/'));
await copyFile(new URL('supabase/functions/sooho-backup/bucket.js',root),join(edge,'bucket.js'));
await copyFile(new URL('supabase/config.toml',root),join(dir,'supabase','config.toml'));
console.log(dir);
