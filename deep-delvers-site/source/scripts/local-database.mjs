/** Initialize only the local D1 database. Production credentials are unnecessary. */
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import path from 'node:path';
import {projectRoot} from './sites-env.mjs';
const built=path.join(projectRoot,'dist/server/wrangler.json');
if(!existsSync(built))throw new Error('Run npm run build first.');
const config=JSON.parse(readFileSync(built,'utf8'));
if(!config.d1_databases?.length)throw new Error('The build has no local D1 binding.');
const generated=path.join(projectRoot,'.sites-runtime/local-database.wrangler.json');
mkdirSync(path.dirname(generated),{recursive:true});
writeFileSync(generated,JSON.stringify({name:'deep-delvers-local',compatibility_date:'2026-05-15',d1_databases:config.d1_databases.map(database=>({...database,migrations_dir:path.join(projectRoot,'drizzle')}))},null,2));
const result=spawnSync(process.execPath,[path.join(projectRoot,'node_modules/wrangler/bin/wrangler.js'),'d1','migrations','apply','DB','--local','--config',generated,'--persist-to',path.join(projectRoot,'.wrangler/state')],{cwd:projectRoot,stdio:['ignore','inherit','inherit'],env:{...process.env,CI:'true'}});
if(result.error)throw result.error;
process.exit(result.status??1);
