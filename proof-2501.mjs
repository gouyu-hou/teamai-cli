import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const [cli,sha]=process.argv.slice(2);
const main=sha.startsWith('a9447d0f');
assert.equal(fs.realpathSync(cli).endsWith('/teamai-cli/dist/index.js'),true);
console.log('CLI',cli, 'sha256',createHash('sha256').update(fs.readFileSync(fs.realpathSync(cli))).digest('hex'));
console.log('Node',process.version,'teamai session migrate --cwd <world-project>');
const cases=[['no newline','claude-code'],['empty',''],['two valid lines','claude-code\ncodex\n']];
for(const [label, input] of cases) {
  const actual=spawnSync(cli,['session','migrate','--cwd',process.cwd()],{input,encoding:'utf8',timeout:12000});
  if (actual.error) throw actual.error;
  const out=(actual.stdout+'\n'+actual.stderr).trim();
  console.log(label, 'exit', actual.status, 'diagnostic',JSON.stringify(out.split('\n').filter(s=>/Cancelled|unsettled|Error:|No sessions|not found|not installed|not available/i.test(s)).slice(-4).map(s=>s.slice(0,160))));
  if (label==='no newline' && main) {
    assert.equal(actual.status,13,out.slice(-380));
    assert.match(out,/unsettled top-level await/i);
  } else if (label==='two valid lines') {
    assert.equal(actual.status,1,out.slice(-300));
    assert(!out.includes('Cancelled.'));
    assert.match(out,/Error:.*Claude/i);
  } else {
    assert.equal(actual.status,0,out.slice(-300));
    assert.match(out,/Cancelled\./);
    assert.doesNotMatch(out,/unsettled top-level await/i);
  }
}
console.log(main?'REPRODUCED on base':'VERIFIED current PR head');
