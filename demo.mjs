import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
const cli=path.resolve(process.argv[2]);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'rubric-demo-'));
const home=path.join(root,'home'),repo=path.join(root,'repo'),project=path.join(root,'project'),bare=path.join(root,'team.git'),url='https://teamai.test/fixture/team.git';
const env={...process.env,HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,GIT_CONFIG_GLOBAL:path.join(home,'.gitconfig'),GIT_CONFIG_NOSYSTEM:'1',NO_COLOR:'1',CI:'1'};
for(const dir of [home,repo,project])fs.mkdirSync(dir);
function exec(cwd,cmd,...args){return execFileSync(cmd,args,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:40000}).trim()}
const git=(...args)=>exec(repo,'git',...args);
const write=(f,text)=>{const dest=path.join(repo,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,text)};
for(const [key,val] of [['user.name','Test'],['user.email','test@example.test'],['init.defaultBranch','main'],['core.autocrlf','false'],['core.quotePath','true'],['url.'+bare.replaceAll('\\','/')+'.insteadOf',url]])git('config','--global',key,val);
git('init','--bare',bare);git('init');git('remote','add','origin',url);write('teamai.yaml','team: demo\nrepo: '+url+'\nprovider: git\n');
const scorer='review-quality',folder='scorers/'+scorer+'/',support='résumé.md',notes='Look for a regression test.\n';
function commit(prompt){const text='---\nlabels:\n  - { value: good, score: 1, description: Fixed it }\n  - { value: missed-bug, score: 0, description: Left the bug }\npassingScore: 1\n---\n'+prompt+'\n';write(folder+'SCORER.md',text);write(folder+support,notes);git('add','-A');git('commit','-m',prompt);return {sourceHash:createHash('sha256').update(text+'\0'+support+'\0'+notes).digest('hex'),teamRevision:git('rev-parse','HEAD')}}
const first=commit('One'),second=commit('Two');commit('Three');git('push','origin','main');
exec(project,'git','init');exec(project,'git','commit','--allow-empty','-m','fixture');
console.log(exec(project,process.execPath,cli,'init',url,'--provider','git','--agent','claude','--force'));
git('fetch','origin');
if(git('branch','-r').includes('origin/teamai-reports'))git('switch','--track','origin/teamai-reports');else git('switch','--orphan','teamai-reports');
const scoredAt=new Date().toISOString(),judge={kind:'model',tool:'claude',model:{reported:'claude-haiku-5-5'},isolation:'verified',access:'read'};
const labels=[1,2].flatMap(i=>[false,true].map(human=>({scorer,rubric:human?first:second,label:human&&i===1?'missed-bug':'good',score:human&&i===1?0:1,passed:!(human&&i===1),judge:human?{kind:'human'}:judge,scoredAt,source:'session',subject:{platform:'claude',sessionId:'s'+i}})));
write('scores/bob/'+scoredAt.slice(0,7)+'.jsonl',labels.map(x=>JSON.stringify(x)).join('\n')+'\n');git('add','-A');git('commit','-m','fixture');git('push','origin','teamai-reports');
const server=net.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;server.close();
const child=spawn(process.execPath,[cli,'dashboard','--port',String(port)],{cwd:project,env,stdio:['ignore','pipe','pipe'],windowsHide:true});let out='';for(const stream of [child.stdout,child.stderr])stream.on('data',b=>out+=b);
try{
for(let i=0;i<200&&!out.includes('Dashboard running');i++)await new Promise(r=>setTimeout(r,100));
const get=async p=>(await fetch('http://127.0.0.1:'+port+'/api/'+p)).json();
const spaces=await get('workspaces');console.log(spaces);for(const {id} of spaces){const route='scorers?workspace='+encodeURIComponent(id);const opened=await get(route);console.log(JSON.stringify(opened).slice(0,450));const cohort=opened.scorers?.[0]?.cohorts.find(x=>x.rubric.sourceHash===second.sourceHash);if(!cohort)continue;const view=await get(route+'&scorer='+scorer+'&cohort='+encodeURIComponent(cohort.id));const j=view.selected.agreement.judges[0];console.log('observed',JSON.stringify(j));if(j.paired!==Number(process.argv[3]))throw Error('wrong paired count');process.exitCode=0;break}
if(process.exitCode!==0)throw Error('missing result')
}finally{child.kill();console.log(out.slice(-250))}
