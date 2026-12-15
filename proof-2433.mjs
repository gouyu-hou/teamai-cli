import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
const cli = path.resolve(process.argv[2]);
const mode = process.argv[3] ?? 'fix';
assert.ok(['main', 'fix'].includes(mode));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamai-2433-'));
const home = path.join(dir, 'home'), project = path.join(dir, 'project'), tmp = path.join(dir, 'tmp');
const env = {PATH:process.env.PATH, HOME:home, USERPROFILE:home, APPDATA:path.join(home,'AppData','Roaming'), LOCALAPPDATA:path.join(home,'AppData','Local'), TMPDIR:tmp, TEMP:tmp, TMP:tmp, XDG_CONFIG_HOME:path.join(home,'.config'), XDG_CACHE_HOME:path.join(home,'.cache'), GIT_CONFIG_NOSYSTEM:'1', GIT_TERMINAL_PROMPT:'0', NO_COLOR:'1', CI:'1'};
for (const key of ['SystemRoot','SystemDrive','ComSpec','PATHEXT','WINDIR']) if (process.env[key]) env[key]=process.env[key];
const write=(base,file,data)=>{const target=path.join(base,'.teamai',file); fs.mkdirSync(path.dirname(target), {recursive:true}); fs.writeFileSync(target,data);};
function config(base,scope){
  const localPath=path.join(base,'.teamai',scope==='user'?'team-repo':'');
  fs.mkdirSync(localPath,{recursive:true});
  write(base,'config.yaml','repo:\n  localPath: '+JSON.stringify(localPath)+'\n  remote: local\n  kind: git\nusername: tester\nscope: '+scope+'\nadditionalRoles: []\n');
  fs.writeFileSync(path.join(localPath,'teamai.yaml'),'team: acme\nrepo: local\nprovider: git\n');
}
const cached=(base,name,description)=>write(base,'workflows/cache/'+name+'.json',JSON.stringify({definition:{schemaVersion:'v1alpha1',name,description,steps:[{id:'step',command:'echo '+description}]}}));
function run(...args){
  const r=spawnSync(process.execPath,[cli,'workflow','start',...args],{cwd:project,env,encoding:'utf8',timeout:30000});
  if(r.error) throw r.error;
  console.log('$ teamai workflow start '+args.join(' '));
  console.log('exit',r.status,'stdout',r.stdout.trim(),'stderr',r.stderr.trim());
  return {status:r.status,output:JSON.parse(r.stdout)};
}
function count(){
  return [project,home].reduce((sum,base)=>{
    const root=path.join(base,'.teamai','workflows','runs');
    return sum+(fs.existsSync(root)?fs.readdirSync(root,{recursive:true}).length:0);
  },0);
}
try {
  fs.mkdirSync(tmp); config(home,'user'); config(project,'project');
  execFileSync('git',['init','--quiet','--initial-branch=main'],{cwd:project,env});
  cached(home,'deploy','UNIQUE_USER_DEPLOY');
  cached(project,'safe','project-safe');
  const fallback=run('deploy','--describe');
  assert.equal(fallback.status,0);
  assert.equal(fallback.output.data.description,'UNIQUE_USER_DEPLOY');
  const conflict='Workflow "deploy" is defined in multiple active namespaces (workflows/devops/deploy.yaml and workflows/ops/deploy.yaml); conflicting workflows have no runnable version';
  write(project,'workflows/cache/deploy.json',JSON.stringify({conflict}));
  console.log('project conflict installed; initial run entries:',count());
  assert.equal(count(),0);
  const describe=run('deploy','--describe');
  const start=run('deploy');
  console.log('run entries after start:',count());
  const safe=run('safe','--describe');
  assert.equal(safe.status,0); assert.equal(safe.output.data.description,'project-safe');
  if(mode==='fix'){
    for(const r of [describe,start]){assert.equal(r.status,1);assert.equal(r.output.error.code,'workflow_namespace_conflict');}
    assert.equal(count(),0);
  } else {
    assert.equal(describe.status,0);
    assert.equal(describe.output.data.description,'UNIQUE_USER_DEPLOY');
  }
  console.log('PASS',mode);
} finally {
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
