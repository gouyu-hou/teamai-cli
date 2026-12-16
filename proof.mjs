import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {once} from 'node:events';

const [executable, engineSource, revision] = process.argv.slice(2);
const original = revision.startsWith('3d834473');
const oldPatch = revision.startsWith('0232714c');
const image = 'ghcr.io/acme/agent:1';
const expected = fs.realpathSync(executable);
assert(expected.endsWith('/teamai-cli/dist/runtime-sandbox.js'));
console.log('Installed', expected, 'sha256',createHash('sha256').update(fs.readFileSync(expected)).digest('hex'));
console.log('Node', process.version, 'runtime protocol 1, fake Docker engine and synthetic Claude result');
const scratch = fs.mkdtempSync(path.join(process.env.TMPDIR,'bound-'));
const script = String.raw`
const mode = process.argv.join(' ');
const prefix = '{"type":"result","session_id":"fixture","structured_output":{"answer":{"text":"';
const suffix = '"}}}\n';
function answer(text) { process.stdout.write(prefix + text + suffix); }
if (mode.includes('overflow-case')) {
  const noise = 'x'.repeat(65535) + '😀' + 'z'.repeat(1048576) + '\n';
  process.stdout.write(noise, () => setTimeout(() => answer('complete 😀'), 250));
} else {
  const n = mode.includes('split-case') ? 65535 : 65534;
  process.stdout.write(prefix + 'a'.repeat(n - prefix.length), () => {
    setTimeout(() => process.stdout.write('😀OK' + suffix), 40);
  });
}
`;
async function smoke(scenario) {
  const cwd = fs.mkdtempSync(path.join(scratch, 'case-'));
  const make = (...parts) => {
    const dir = path.join(cwd, ...parts);
    fs.mkdirSync(dir,{recursive:true});
    return dir;
  };
  const home=make('home');
  const bin=make('bin');
  const tools=make('tools');
  const state=make('state');
  const run='r0123abcd',attempt='a0123abcd',handle='teamai-'+run+'-'+attempt;
  const ev=make('runs',run,'scratch','a0000beef');
  const result=path.join(make('attempts',attempt,'out'),'result.json');
  const log=path.join(cwd,'engine.log');
  fs.writeFileSync(path.join(bin,'docker'),'#!/bin/sh\nexec "'+process.execPath+'" "'+engineSource+'" "$@"\n',{mode:0o755});
  fs.symlinkSync(process.execPath,path.join(tools,'node'));
  fs.symlinkSync(process.execPath,path.join(bin,'node'));
  fs.writeFileSync(path.join(tools,'claude'),'#!'+process.execPath+'\n'+script,{mode:0o755});
  const env={TEAMAI_RUNTIME_PROTOCOL:'1',HOME:home,USERPROFILE:home,TMPDIR:cwd,PATH:bin+':/usr/bin:/bin',FAKE_ENGINE_NAME:'docker',FAKE_ENGINE_STATE:state,FAKE_ENGINE_LOG:log,FAKE_ENGINE_IMAGES:JSON.stringify({[image]:tools})};
  const credentials={ANTHROPIC_API_KEY:'synthetic-placeholder'};
  const child=spawn(executable,[],{cwd,env,stdio:['pipe','pipe','pipe']});
  const closed=once(child,'close');
  let stderr='';
  child.stderr.setEncoding('utf8').on('data',s=>{stderr+=s;});
  const timer=setTimeout(()=>child.kill(),30000);
  const lines=createInterface({input:child.stdout});
  const send=o=>child.stdin.write(JSON.stringify(o)+'\n');
  const trace=[];
  let finished;
  try {
    send({type:'init',protocol:1,homeEnv:{},mode:'unattended',options:{provider:'docker',image},credentials:{env:['ANTHROPIC_API_KEY'],logins:[]}});
    for await(const line of lines) {
      const m=JSON.parse(line);
      trace.push(m.type||m.event);
      if(m.type==='init'){
        assert(m.ok && m.confinedPrompt,JSON.stringify(m));
        send({type:'open',op:'op-00000001',run,attempt,credentials});
      } else if(m.event==='ready'){
        send({type:'prompt',op:'op-00000002',handle,env:{},unset:[],credentials,cwd:ev,lease:{step:'review',tool:'claude',prompt:'Synthetic '+scenario,result,permissions:'approval-required',interactive:false},confined:{dir:ev,level:'verified',access:'read',schema:{type:'object',properties:{answer:{type:'object'}},required:['answer']}}});
      } else if(m.event==='finished'||m.event==='failed'){
        assert.equal(m.op,'op-00000002',JSON.stringify(m).slice(0,300));
        finished=m;
        send({type:'close',handle,release:true});
      } else if(m.event==='closed') break;
      else if(m.event==='close_failed') throw new Error(JSON.stringify(m));
    }
  } finally {
    child.stdin.end();
    const [code]=await closed;
    clearTimeout(timer);
    if(stderr) console.error('runtime stderr',stderr.slice(0,240));
    assert.equal(code,0);
  }
  const called=fs.readFileSync(log,'utf8').trim().split('\n').map(x=>JSON.parse(x));
  assert(called.some(([cmd,op,...rest])=>cmd==='docker' && op==='exec' && rest.includes('claude')));
  console.log(scenario,trace.join(' -> '));
  assert.equal(trace.at(-1),'closed');
  if(scenario==='overflow-case' && oldPatch) {
    console.log('reproduced',finished.failure?.code,finished.failure?.message);
    assert.equal(finished.failure?.code,'tool_failed');
    assert.match(finished.failure?.message,/Claude printed no result/);
    return;
  }
  assert.equal(finished.event,'finished',JSON.stringify(finished.failure));
  const text=finished.result.output.answer.text;
  const rendered=Buffer.from(text,'utf8').toString('utf8');
  console.log('length',text.length,'suffix',JSON.stringify(text.slice(-7)),'wellFormed',text.isWellFormed(),'U+FFFD',(rendered.match(/\ufffd/g)||[]).length);
  if(scenario==='split-case' && original){
    assert(!text.isWellFormed());assert.equal(rendered.slice(-3),'�OK');
  } else {
    assert(text.isWellFormed());assert(!rendered.includes('�'));
    assert(rendered.endsWith(scenario==='overflow-case'?'😀':'😀OK'));
  }
}
try {
  for(const scenario of ['split-case','control-case','overflow-case'])await smoke(scenario);
} finally {
  fs.rmSync(scratch,{recursive:true,force:true});
}
console.log(original?'REPRODUCED on base':oldPatch?'REPRODUCED overflow regression on previous PR head':'VERIFIED corrected PR head');
