import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const [cli,sha]=process.argv.slice(2);
const main=sha.startsWith('3d834473');
assert.equal(fs.realpathSync(cli).endsWith('/teamai-cli/dist/index.js'),true);
console.log('CLI',cli,'sha256',createHash('sha256').update(fs.readFileSync(fs.realpathSync(cli))).digest('hex'));
console.log('Node',process.version,'teamai session search <query> --all --repo-root <fixture>');
const repo=fs.mkdtempSync(path.join(process.env.TMPDIR,'archive-'));
const root=path.join(repo,'sessions','_unattributed');
const author='fixture', sessionName='claude-code-fix-deployment-in-our-staging', title='Fix deployment in our staging environment after ECONNRESET';
const body='The deploy fails, fix it';
const createdAt=new Date(Date.now()-2*86400000).toISOString();
const origin={platform:'claude-code',title,author,cwd:'/project',repoIdentity:null,createdAt,sessionId:'session-2500'};
const metadata={origin,migration:{migratedAt:null,sourcePlatform:null,targetPlatform:null,fidelityScore:1,degradations:[]},sync:{version:1,pushedAt:createdAt},status:'active'};
const user={role:'user',content:[{type:'text',text:body}],timestamp:'2026-01-01T00:00:03.000Z'};
const files=new Map([
  [path.join(root,'_index.json'),{version:1,repoIdentity:null,updatedAt:createdAt,sessions:[{...origin,sessionName,status:'active',messageCount:1,updatedAt:createdAt}]}],
  [path.join(root,author,sessionName+'.meta.json'),metadata],
  [path.join(root,author,sessionName+'.jsonl'),user],
]);
try {
  fs.mkdirSync(path.join(root,author),{recursive:true});
  for (const [target,data]of files) fs.writeFileSync(target,JSON.stringify(data)+'\n');
  for (const query of ['ECONNRESET','fails','other']) {
    const result=spawnSync(cli,['session','search',query,'--all','--repo-root',repo],{input:'',encoding:'utf8',timeout:12000});
    if(result.error)throw result.error;
    console.log(query,'exit',result.status, JSON.stringify(result.stdout.trim()));
    assert.equal(result.status,0,result.stderr);
    if(query==='other')assert.match(result.stdout,/No results found\./);
    else{
      assert.match(result.stdout,/1 result\(s\) found/);
      const snippet=result.stdout.split('\n').find(x=>x.includes('deployment in our')||x.includes('deploy fails'))?.trim();
      assert.equal(snippet,query==='fails'||main?body:title);
      if(query==='ECONNRESET')assert.match(result.stdout,/Score: 0\.85\b/);
    }
  }
  for(const [file,data]of files)assert.equal(fs.readFileSync(file,'utf8'),JSON.stringify(data)+'\n');
  console.log('Archive files preserved byte-for-byte.');
  console.log(main?'REPRODUCED on base':'VERIFIED current PR head');
} finally {
  fs.rmSync(repo,{recursive:true,force:true});
}
