import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const tests=readdirSync(path.join(root,'tests')).filter(n=>n.endsWith('.test.mjs')).sort().map(n=>'tests/'+n);
const result=spawnSync(process.execPath,['--test','--test-reporter=junit','--test-reporter-destination=tests/results.xml',...tests],{cwd:root,stdio:'inherit'});
if(result.error)throw result.error;
if(result.status!==0)process.exit(result.status??1);
const files=[];
const generated=new Set(['tests/results.xml','tests/release-checks.json','tests/input-checksums.json']);
function visit(directory){if(!existsSync(path.join(root,directory)))return;for(const entry of readdirSync(path.join(root,directory),{withFileTypes:true})){const name=directory+'/'+entry.name;if(['__pycache__','node_modules','.git','.sites-runtime','.wrangler'].includes(entry.name))continue;if(entry.isDirectory())visit(name);else if(entry.isFile()&&!generated.has(name)&&!entry.name.startsWith('.env')&&!/\.(pyc|pem)$/.test(name))files.push(name);}}
for(const directory of ['app','components','game','db','drizzle','docs','tests','scripts','lib','hooks','vendor','worker','public/assets','public/release-archive'])visit(directory);
for(const file of ['README.md','LICENSE','GAME_CONTRACT.md','package.json','package-lock.json','tsconfig.json','next.config.ts','vite.config.ts','drizzle.config.ts','cloudflare-env.d.ts','raw.d.ts','postcss.config.mjs','components.json','eslint.config.mjs','.gitignore','.npmrc','.openai/hosting.json'])if(existsSync(path.join(root,file)))files.push(file);
for(const file of readdirSync(path.join(root,'public')).filter(n=>n.endsWith('.svg')))files.push('public/'+file);
const inputs=Object.fromEntries(files.sort().map(file=>[file,createHash('sha256').update(readFileSync(path.join(root,file))).digest('hex')]));
writeFileSync(path.join(root,'tests/input-checksums.json'),JSON.stringify({generatedAt:new Date().toISOString(),inputs},null,2)+'\n');
console.log(`All test files passed; JUnit report and ${files.length} input checksums written.`);
