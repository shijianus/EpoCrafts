/** Recreate downloads, build the same application, and initialize a local DB. */
import {spawnSync} from 'node:child_process';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const npm=process.env.npm_execpath;
if(!npm)throw new Error('Run npm run setup:local after npm ci.');
const python=process.platform==='win32'?'python':'python3';
for(const [command,args] of [[python,['scripts/package-source.py']],[process.execPath,[npm,'run','build']],[process.execPath,['scripts/local-database.mjs']]]){
 const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status??1);
}
console.log('Local application and database ready. Run npm start; open the URL printed by Wrangler.');
