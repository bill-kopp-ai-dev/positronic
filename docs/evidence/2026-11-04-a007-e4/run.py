import os,json,pathlib,subprocess,time,urllib.request,hashlib,datetime
root=pathlib.Path('/tmp/positronic-a007-e4/attempt-2'); root.mkdir(exist_ok=True); repo=pathlib.Path('/home/bill/Projects/alternative-positronic'); env=os.environ.copy()
for k in list(env):
 if k.startswith(('OPENCODE_','POSITRONIC_','XDG_')): env.pop(k)
env.update(E4_ROOT=str(root),POSITRONIC_HOME=str(root/'home'),POSITRONIC_PROJECTS=str(root),OPENCODE_TEST_HOME=str(root),XDG_DATA_HOME=str(root/'xdg/data'),XDG_CONFIG_HOME=str(root/'xdg/config'),XDG_CACHE_HOME=str(root/'xdg/cache'),XDG_STATE_HOME=str(root/'xdg/state'),OPENCODE_CONFIG=str(root/'config.json'),OPENCODE_DISABLE_MODELS_FETCH='true',OPENCODE_MODELS_PATH='/home/bill/.positronic/runtime/cache/opencode/models.json',OPENCODE_DISABLE_DEFAULT_PLUGINS='true')
auth=json.loads(pathlib.Path('/home/bill/.positronic/runtime/data/opencode/auth.json').read_text()); env['MINIMAX_API_KEY']=auth['minimax']['key']; del auth
config={'$schema':'https://opencode.ai/config.json','autoupdate':False,'model':'minimax/MiniMax-M2.5','permission':{'*':'deny','mcp_*':'allow'},'agent':{'build':{'steps':3}}}; (root/'config.json').write_text(json.dumps(config)); global_config=root/'xdg/config/opencode'; global_config.mkdir(parents=True,exist_ok=True); (global_config/'opencode.json').write_text(json.dumps(config))
subprocess.run(['bun','/tmp/positronic-a007-e4/setup.ts'],cwd=repo/'packages/opencode',env=env,check=True)
log=open(root/'server.log','w'); p=subprocess.Popen(['bun','run','./src/index.ts','serve','--hostname','127.0.0.1','--port','43791'],cwd=repo/'packages/opencode',env=env,stdout=log,stderr=log)
(root/'server.pid').write_text(str(p.pid))
def api(path,body=None):
 req=urllib.request.Request('http://127.0.0.1:43791'+path,data=None if body is None else json.dumps(body).encode(),headers={'content-type':'application/json','x-opencode-directory':str(root/'project')})
 with urllib.request.urlopen(req,timeout=40) as r: return json.load(r) if r.status!=204 else None
try:
 for i in range(90):
  if p.poll()!=None: raise RuntimeError('Product server exited; inspect private log')
  try:
   api('/global/health'); break
  except Exception: time.sleep(1)
 else: raise RuntimeError('Server startup deadline')
 for route in ['/api/integration','/api/model','/mcp']:
  value=api(route); (root/(route.split('/')[-1]+'.json')).write_text(json.dumps(value,indent=2)); print(route,'read successfully',flush=True)
 session=api('/api/session',{'location':{'directory':str(root/'project')},'model':{'providerID':'minimax','id':'MiniMax-M2.5'}})['data']; sid=session['id']; (root/'session.json').write_text(json.dumps(session,indent=2)); print('Session',sid,flush=True)
 tool='mcp_'+hashlib.sha256(json.dumps(['e4-calendar','khan_get_status'],separators=(',',':')).encode()).hexdigest()[:60]
 prompt={'prompt':{'text':f'Execute exactly once the MCP tool {tool} (e4-calendar/khan_get_status) with empty arguments {{}}. Then report the actual status returned by that tool in one short sentence. Do not call any other tools. This is an isolated synthetic integration test.'}}
 (root/'prompt.json').write_text(json.dumps(prompt,indent=2)); admitted=api('/api/session/'+sid+'/prompt',prompt); (root/'admission.json').write_text(json.dumps(admitted,indent=2))
 for i in range(180):
  context=api('/api/session/'+sid+'/context'); (root/'context.json').write_text(json.dumps(context,indent=2))
  active=api('/api/session/active')
  if sid not in active.get('data',{}) and i>2: break
  time.sleep(2)
 else: raise RuntimeError('Session completion deadline')
 history=api('/api/session/'+sid+'/history'); (root/'history.json').write_text(json.dumps(history,indent=2))
 print('Session completed; evidence written',flush=True)
finally:
 p.terminate()
 try:p.wait(timeout=30)
 except subprocess.TimeoutExpired:p.kill();p.wait()
 log.close()
