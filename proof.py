import os, json, sys, pathlib, subprocess, tempfile, shutil
from pathlib import Path
base = Path(__file__).parent
cli = Path(sys.argv[2])
with tempfile.TemporaryDirectory() as tmp:
 home = Path(tmp)
 env={k:v for k,v in os.environ.items() if k.upper() in ('SYSTEMROOT','COMSPEC','PATHEXT','PATH','WINDIR','SYSTEMDRIVE')}
 for k in ['HOME','USERPROFILE','TEMP','TMP','APPDATA','LOCALAPPDATA','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_CACHE_HOME']: env[k]=str(home)
 env.update(GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL=os.devnull,GIT_TERMINAL_PROMPT='0',CI='true')
 def run(args,data=b''):
  p=subprocess.run([shutil.which('node'),cli,*args],input=data,env=env,cwd=home,capture_output=True,timeout=15)
  print('teamai',args,'=>',p.returncode,repr(p.stdout.decode('utf-8')[-220:]),repr(p.stderr.decode('utf-8')[-350:]))
  return p
 if sys.argv[1]=='title':
  folder=home/'sessions'/'_unattributed'/'alice'
  folder.mkdir(parents=True)
  origin=dict(platform='claude-code',title='Fix deployment in our staging environment after ECONNRESET', author='alice', cwd=str(home),repoIdentity=None,createdAt='2026-12-11T00:00:00Z',sessionId='s1')
  meta=dict(origin=origin,migration=dict(migratedAt=None,sourcePlatform=None,targetPlatform=None,fidelityScore=1,degradations=[]),sync=dict(version=1,pushedAt=None),status='active')
  (folder.parent/'_index.json').write_text(json.dumps({'sessions':[dict(origin,sessionName='claude-code_fix-deployment_20261211')]}))
  (folder/'claude-code_fix-deployment_20261211.meta.json').write_text(json.dumps(meta))
  (folder/'claude-code_fix-deployment_20261211.jsonl').write_text(json.dumps(dict(role='user',content=[dict(type='text',text='The deploy fails, fix it')])))
  for word in ['ECONNRESET','fails','other']:
   p = run(['session','search',word,'--all','--repo-root',tmp])
   assert p.returncode == 0 and (b'No results found' if word=='other' else word.encode()) in p.stdout
 if sys.argv[1]=='eof':
  for data in [b'claude-code',b'']:
   p = run(['session','migrate','--cwd',tmp],data)
   assert p.returncode == 0 and b'Cancelled.' in p.stdout
 if sys.argv[1]=='model':
  import hashlib
  folder=home/'.teamai'/'models'
  def snap():
   return {x.name:hashlib.sha256(x.read_bytes()).hexdigest()[:12] for x in folder.iterdir()} if folder.exists() else {}
  add=['models','add','mine','--name','Mine','--protocol','anthropic','--model','demo','--base-url','https://gateway.example.test']
  assert run(add+['--from-env','MY_MODEL_KEY','--api-key-stdin'],b'synthetic').returncode == 1 and not snap()
  print('files',snap())
  if not snap():run(add+['--from-env','MY_MODEL_KEY'])
  before = snap()
  assert before
  print('before',snap())
  assert run(['models','configure','local:mine','--from-env','OTHER_KEY','--api-key-stdin'],b'synthetic').returncode == 1 and before == snap()
  print('after',snap())
  run(['models','configure','local:mine','--api-key-stdin'],b'synthetic')
  print('stdin',snap())
  assert snap() != before
