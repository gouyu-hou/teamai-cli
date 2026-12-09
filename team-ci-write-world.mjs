import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [cli, expectedStatusText] = process.argv.slice(2);
const expectedStatus = Number(expectedStatusText);
const project = process.cwd();
const fixture = path.join(project, `.ci-write-push-world-${process.pid}`);
const teamRepo = path.join(fixture, 'team-repo');
const learningFile = path.join(fixture, 'learning.md');
const learningPath = path.join(teamRepo, 'learnings', `${new Date().toISOString().slice(0, 10)}-World-Push-Failure.md`);

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
}

try {
  if (!cli || ![0, 1].includes(expectedStatus)) throw new Error('usage: node team-ci-write-world.mjs <teamai> <expected-exit>');

  fs.mkdirSync(teamRepo, { recursive: true });
  fs.writeFileSync(learningFile, '---\ntitle: World Push Failure\n---\nA learning that must stay local when push fails.\n');
  git(teamRepo, 'init', '-q');
  git(teamRepo, 'config', 'user.name', 'Fixture');
  git(teamRepo, 'config', 'user.email', 'fixture@example.test');
  fs.writeFileSync(path.join(teamRepo, 'README.md'), 'fixture\n');
  git(teamRepo, 'add', 'README.md');
  git(teamRepo, 'commit', '-q', '-m', 'seed team repo');

  const learnings = JSON.stringify([{
    url: 'https://github.com/example/project/pull/1',
    title: 'World Push Failure',
    file: learningFile,
    repo_url: 'https://github.com/example/project',
  }]);
  const result = spawnSync(cli, [
    'ci', 'write',
    '--url', 'https://github.com/example/project/pull/1',
    '--learnings', learnings,
    '--team-repo', teamRepo,
    '--individual', 'false',
    '--preview', 'false',
  ], { cwd: project, env: process.env, encoding: 'utf8' });

  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  if (result.status !== expectedStatus) {
    throw new Error(`expected teamai ci write exit ${expectedStatus}, got ${result.status} (${result.signal ?? 'no signal'})`);
  }
  if (!fs.existsSync(learningPath)) throw new Error(`local learning was lost: ${learningPath}`);

  console.log(`Observed exit ${result.status}; generated learning remains in the team repo working tree.`);
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}
