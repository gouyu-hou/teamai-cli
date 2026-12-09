import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';

const [cli,kind,expected] = process.argv.slice(2);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'team-case-'));
const home=path.join(root,'home'), repo=path.join(root,'team'), app=path.join(root,'app'), bare=path.join(root,'team.git');
const url='https://teamai.test/fixture/check.git';
const env={...process.env,HOME:home,USERPROFILE:home,CI:'1',NO_COLOR:'1',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:path.join(home,'.gitconfig'),XDG_CONFIG_HOME:path.join(home,'.config')};
delete env.TEAMAI_HOME;
const git=(cwd,...args)=>execFileSync('git',args,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const write=(dir,file,text)=>{const dest=path.join(dir,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,text);};
try {
  for(const dir of [home,repo,app])fs.mkdirSync(dir);
  git(repo,'config','--global','user.name','Fixture');git(repo,'config','--global','user.email','fixture@example.test');git(repo,'config','--global','init.defaultBranch','main');
  git(repo,'config','--global','url.'+pathToFileURL(bare).href+'.insteadOf',url);
  git(repo,'init');git(app,'init');git(app,'commit','--allow-empty','-m','project');
  write(repo,'teamai.yaml',kind==='invalid'?'description: kept settings\nautoUpdate: false\n':'team: fixture\nrepo: '+url+'\nprovider: git\n');
  git(repo,'add','.');git(repo,'commit','-m','base');git(repo,'clone','--bare',repo,bare);
  if(kind==='invalid'){
    const before=git(bare,'rev-parse','HEAD');
    const r=spawnSync(process.execPath,[cli,'init',url,'--provider','git','--agent','claude','--force'],{cwd:app,env,encoding:'utf8',timeout:60000});
    const same=git(bare,'rev-parse','HEAD')===before;
    console.log('teamai init exit',r.status,'original team ref preserved',same);
    assert.equal(r.status,Number(expected));assert.equal(same,expected==='1');
    if(same)assert.match(r.stdout+r.stderr,/does not validate/);
  }else{
    const branch='teamai/push/tester/20260101-000000';git(repo,'switch','-c',branch);
    write(repo,'skills/release/SKILL.md','---\nname: release\ndescription: Ships a release.\n---\n\nA literal \\<!-- [guide](references/visible-missing.md) -->.\n\n<!-- [example](references/hidden-missing.md) -->\n\n> ```md\n>\n> [example](references/quoted-missing.md)\n> ```\n');
    git(repo,'add','.');git(repo,'commit','-m','add skill');
    write(home,'.teamai/config.yaml',`repo:\n  localPath: ${JSON.stringify(repo)}\n  remote: ${url}\nusername: fixture\nupdatePolicy: auto\nscope: user\nenabledAgents: [claude]\n`);
    const r=spawnSync(process.execPath,[cli,'review','--branch',branch,'--json'],{cwd:home,env,encoding:'utf8',timeout:60000});
    assert.ok(r.stdout?.includes('findings'),r.stdout+r.stderr);
    const report=JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
    const details=JSON.stringify(report.findings);const visible=details.includes('visible-missing.md');const hidden=details.includes('hidden-missing.md');const quoted=details.includes('quoted-missing.md');
    console.log('teamai review --branch',branch,'visible missing link reported',visible,'commented missing link reported',hidden,'quoted code link reported',quoted);
    assert.equal(visible,expected==='1',details);assert.equal(hidden,false);assert.equal(quoted,expected==='0',details);
  }
}finally{fs.rmSync(root,{recursive:true,force:true});}
