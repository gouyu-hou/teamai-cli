import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const cli = path.resolve(process.argv[2]);
const expected = Number(process.argv[3]);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'team-hooks-'));
const home = path.join(root, 'home');
const team = path.join(home, '.teamai', 'team-repo');
const settings = path.join(home, '.claude', 'settings.json');
const env = {...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.dirname(settings), GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', NO_COLOR: '1'};
delete env.TEAMAI_HOME;
function run(cwd, program, ...args) {
  return execFileSync(program, args, {cwd, env, encoding:'utf8', stdio:['ignore','pipe','pipe'], timeout:60000});
}
try {
  fs.mkdirSync(path.dirname(settings), {recursive:true});
  fs.mkdirSync(path.join(team, 'hooks'), {recursive:true});
  const git = (...args) => run(team, 'git', ...args);
  git('init', '-b', 'main');
  git('config','user.name','Fixture'); git('config','user.email','fixture@example.test');
  fs.writeFileSync(path.join(team, 'teamai.yaml'), 'team: fixture\nrepo: https://teamai.test/team/repo.git\nprovider: git\nsharing:\n  hooks:\n    autoApply: true\n    requireTeamScripts: false\n');
  for (const v of [1,2]) {
    fs.writeFileSync(path.join(team,'hooks','hooks.yaml'), `hooks:\n  - id: fixture-context\n    event: SessionStart\n    description: Fixture context\n    command: echo fixture-v${v}\n    timeout: 15\n`);
    git('add','.'); git('commit','-m','version '+v);
  }
  fs.writeFileSync(path.join(home,'.teamai','config.yaml'), `repo:\n  localPath: ${JSON.stringify(team)}\n  remote: https://teamai.test/team/repo.git\nusername: fixture\nupdatePolicy: auto\nscope: user\nenabledAgents: [claude]\n`);
  const legacy = {matcher:'*', hooks:[{type:'command', command:'echo fixture-v1', timeout:15}]};
  const personal = {...legacy, hooks:[{...legacy.hooks[0],timeout:60}]};
  fs.writeFileSync(settings, JSON.stringify({hooks:{SessionStart:[legacy,personal]}}));
  for (const iteration of [1,2]) {
    console.log(run(home, process.execPath, cli, 'hooks','inject').trim());
    const hooks = JSON.parse(fs.readFileSync(settings)).hooks.SessionStart;
    const current = hooks.filter(row=>row.hooks.some(h=>h.command?.includes('echo fixture-v2'))).length;
    const originals = hooks.filter(row=>row.hooks.some(h=>h.command==='echo fixture-v1' && h.timeout===15)).length;
    const customized = hooks.filter(row=>row.hooks.some(h=>h.command==='echo fixture-v1' && h.timeout===60)).length;
    console.log({iteration, originals, current, customized});
    assert.deepEqual([originals,current,customized], [expected,1,1]);
  }
} finally { fs.rmSync(root, {recursive:true, force:true}); }
