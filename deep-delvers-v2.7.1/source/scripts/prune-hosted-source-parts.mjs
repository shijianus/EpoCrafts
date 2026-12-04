#!/usr/bin/env node
/** Remove only the current source ZIP's built static copies before a hosted
 * deployment. The public/ source parts stay intact for portable setup:local.
 * Run explicitly AFTER the production build, never during local setup. */
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync,realpathSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const MAX_PART_BYTES=24*1024*1024;
const SHA=/^[a-f0-9]{64}$/;
const isSourceCopy=name=>name==='deep-delvers-source.zip'||name.startsWith('deep-delvers-source.part-');
const requireCondition=(condition,message)=>{if(!condition)throw new Error(message);};

function regularFile(file){
 const stat=lstatSync(file);
 requireCondition(stat.isFile()&&!stat.isSymbolicLink(),`Expected a regular file: ${file}`);
 return stat;
}

function directory(root,relative){
 const expected=path.join(root,relative);
 requireCondition(realpathSync(expected)===expected,`Refusing a redirected directory: ${relative}`);
 requireCondition(lstatSync(expected).isDirectory(),`Missing directory: ${relative}`);
 return expected;
}

function parseManifest(bytes){
 requireCondition(bytes.length<=16*1024,'Source manifest exceeds 16 KiB');
 const value=JSON.parse(bytes.toString('utf8'));
 requireCondition(value?.file==='deep-delvers-source.zip'&&typeof value.version==='string'&&/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(value.version)&&Number.isSafeInteger(value.bytes)&&value.bytes>0&&SHA.test(value.sha256||'')&&Array.isArray(value.parts)&&value.parts.length>0&&value.parts.length<=16,'Invalid source manifest');
 let total=0;
 value.parts.forEach((part,index)=>{
  requireCondition(part?.file===`deep-delvers-source.part-${String(index+1).padStart(2,'0')}`&&Number.isSafeInteger(part.bytes)&&part.bytes>0&&part.bytes<=MAX_PART_BYTES&&SHA.test(part.sha256||''),`Invalid source manifest part ${index+1}`);
  total+=part.bytes;
 });
 requireCondition(total===value.bytes,'Source manifest total does not match its parts');
 return value;
}

// Record protected files without reading every music file into memory. This
// script does not write any protected path; unchanged metadata checks that
// the complete assets, history and portable source parts survived pruning.
function footprint(root,skip=()=>false){
 const files=[];
 const visit=(folder,prefix='')=>{
  for(const entry of readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   const name=prefix?`${prefix}/${entry.name}`:entry.name;
   if(skip(name))continue;
   const file=path.join(folder,entry.name),stat=lstatSync(file);
   requireCondition(!stat.isSymbolicLink(),`Refusing a symlink in protected files: ${file}`);
   if(stat.isDirectory())visit(file,name);
   else{requireCondition(stat.isFile(),`Unsupported protected file: ${file}`);files.push([name,stat.size,stat.mtimeMs,stat.ino]);}
  }
 };
 visit(root);
 return JSON.stringify(files);
}

export function pruneHostedSourceParts(root=ROOT,{dryRun=false}={}){
 root=realpathSync(path.resolve(root));
 const source=directory(root,'public/downloads');
 const built=directory(root,'dist/client/downloads');
 const assets=directory(root,'dist/client/assets');
 const history=directory(root,'dist/client/release-archive');
 const sourceManifest=path.join(source,'source-parts.json'),builtManifest=path.join(built,'source-parts.json');
 regularFile(sourceManifest);regularFile(builtManifest);
 const readonlyManifest=readFileSync(sourceManifest),builtBytes=readFileSync(builtManifest);
 requireCondition(readonlyManifest.equals(builtBytes),'Built manifest differs from public source manifest; rebuild before pruning');
 const manifest=parseManifest(readonlyManifest);
 const archiveHash=createHash('sha256');
 // A complete portable archive must still exist in public/ before its built
// copies are removed. Hash incrementally in bounded, <=24 MiB part buffers.
 for(const part of manifest.parts){
  const file=path.join(source,part.file),stat=regularFile(file);
  requireCondition(stat.size===part.bytes,`Portable source part has wrong size: ${part.file}`);
  const data=readFileSync(file);
  requireCondition(createHash('sha256').update(data).digest('hex')===part.sha256,`Portable source part has wrong SHA-256: ${part.file}`);
  archiveHash.update(data);
 }
 requireCondition(archiveHash.digest('hex')===manifest.sha256,'Portable source parts do not reproduce the full ZIP SHA-256');
 const files=readdirSync(built).filter(isSourceCopy).sort().map(name=>({name,bytes:regularFile(path.join(built,name)).size}));
 const protectedBefore=[footprint(source),footprint(built,name=>!name.includes('/')&&isSourceCopy(name)),footprint(assets),footprint(history)];
 if(!dryRun)for(const file of files)unlinkSync(path.join(built,file.name));
 const protectedAfter=[footprint(source),footprint(built,name=>!name.includes('/')&&isSourceCopy(name)),footprint(assets),footprint(history)];
 requireCondition(JSON.stringify(protectedBefore)===JSON.stringify(protectedAfter),'Protected assets changed while pruning; do not publish this build');
 requireCondition(readFileSync(sourceManifest).equals(readonlyManifest)&&readFileSync(builtManifest).equals(readonlyManifest),'Source manifest changed while pruning; do not publish this build');
 return {version:manifest.version,dryRun,removedFiles:dryRun?0:files.length,removedBytes:dryRun?0:files.reduce((sum,file)=>sum+file.bytes,0),plannedFiles:files.length,plannedBytes:files.reduce((sum,file)=>sum+file.bytes,0),preserved:['public/downloads','dist/client/downloads/source-parts.json','dist/client/assets','dist/client/release-archive']};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2);
  requireCondition(args.length===0||(args.length===1&&args[0]==='--dry-run'),'Usage: node scripts/prune-hosted-source-parts.mjs [--dry-run]');
  console.log(JSON.stringify(pruneHostedSourceParts(ROOT,{dryRun:args.includes('--dry-run')})));
 }catch(error){console.error(error instanceof Error?error.message:'Could not prune hosted source copies');process.exitCode=1;}
}
