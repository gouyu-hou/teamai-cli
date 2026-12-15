import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const [cli, mode] = process.argv.slice(2);
const file = path.resolve(path.dirname(cli),'..','skill-data','core','SKILL.md');
const original = fs.readFileSync(file);
const a = 'x'.repeat(156);
try {
  for (const [description, expected] of [
    ['short 😀', 'short 😀'],
    [a+'xx😀',a+'xx😀'],
    [a+'😀abcd', a+(mode==='main'?'�':'')+'...'],
    [a.slice(1)+'😀abcde',a.slice(1)+'😀...']
  ]) {
    fs.writeFileSync(file,'---\nname: core\ndescription: '+JSON.stringify(description)+'\n---\nSample skill\n');
    const stdout=execFileSync(process.execPath,[cli,'skill','show','core'],{encoding:'utf8',env:{...process.env,NO_COLOR:'1',FORCE_COLOR:'0'},timeout:30000});
    const got=/Description\s*:\s*([^\r\n]+)/.exec(stdout)?.[1].trim();
    console.log('input units',description.length,'output units',got?.length,'replacement',got?.includes('�'),'suffix',got?.slice(-10));
    assert.equal(got,expected);
  }
} finally {
  fs.writeFileSync(file,original);
}
console.log('Validated',mode,'and restored the fixture.');
