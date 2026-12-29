from datetime import date,timedelta
"""Local synthetic smoke test. Requires Python Playwright and Chromium."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile,os,subprocess,shutil,sys
out=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/nn-review')
out.mkdir(exist_ok=True,parents=True)
with tempfile.TemporaryDirectory(suffix='-sample') as root,sync_playwright() as pw:
 env=dict(os.environ,NN_DISPOSABLE='1',NN_CRM_HOME=root,CRM_PORT='0',PORT='0')
 def run(command,*args):
  return subprocess.check_output(['node','server/crm/main.mjs',command,*args],env=env,text=True).strip()
 password=run('setup').split()[-1]
 run('seed')
 server=subprocess.Popen(['node','server/crm/main.mjs'],env=env,stdout=subprocess.PIPE,text=True)
 web=subprocess.Popen(['node','serve.mjs'],env=dict(env,PORT='43839'),stdout=subprocess.PIPE,text=True)
 try:
  url=server.stdout.readline().strip()
  assert '43839' in web.stdout.readline()
  browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
  p=browser.new_page()
  p.set_default_timeout(3500)
  p.on('pageerror',lambda err:print('Browser error',err))
  def click(text):p.get_by_role('button',name=text,exact=True).first.click()
  def fill(**fields):
   for name,value in fields.items():p.locator(f'dialog [name="{name}"]').fill(value)
  def submit():
   p.locator('dialog .primary').click()
   p.locator('dialog').wait_for(state='hidden')
  def fit():
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),p.url
  assert p.request.get(url+'/api/state').status==401
  assert p.request.post(url+'/api/login',data={}).status==403
  p.goto(url)
  p.locator('[name=password]').fill(password);click('Sign in')
  p.get_by_text('Sales pipeline').wait_for()
  for w in [360,390,768,1440]:
   p.set_viewport_size({'width':w,'height':970})
   p.evaluate('document.fonts.ready');fit()
   if w in [390,1440]:p.screenshot(path=out/f'CRM-{w}.png',full_page=True)
   click('Pipeline');fit();click('Board view');fit();click('List view');click('Today')
  click('Acacia Repairs · Sample')
  click('Add note');fill(text='PRIVATE SENTINEL');submit()
  click('Create brief');fill(target='Let visitors request a repair quote from a phone.',dependencies='Client supplies photographs and approves copy.',exclusions='No checkout or payment processing.');submit()
  click('Prepare proposal');fill(valid=(date.today()+timedelta(days=30)).isoformat(),payment='KES 25,000 deposit and KES 40,000 at handover.');submit()
  click('Approve proposal');submit()
  p.get_by_role('button',name='Proposal 1').first.click()
  assert 'PRIVATE SENTINEL' not in p.locator('dialog').inner_text()
  assert '60,000' not in p.locator('dialog').inner_text()
  p.evaluate('window.print=()=>{}')
  p.evaluate("window.print=()=>{window.sample=document.querySelector('#paper').innerHTML}")
  click('Print / PDF')
  p.evaluate("document.querySelector('#paper').innerHTML=window.sample")
  p.pdf(path=out/'Proposal.pdf',format='A4',margin=dict(top='18mm',bottom='18mm',left='18mm',right='18mm'))
  click('Record external delivery');fill(due=(date.today()+timedelta(days=30)).isoformat());submit()
  click('Record acceptance');fill(due=(date.today()+timedelta(days=45)).isoformat(),evidence='Sample acceptance');submit()
  click('New invoice');fill(number='NN-SAMPLE-01',due=(date.today()+timedelta(days=45)).isoformat());submit()
  click('Record payment');fill(reference='Sample deposit',amount='25000');submit()
  click('Build starter');fill(title='Sample repairs',topic='Book a repair');p.locator('dialog .primary').click()
  with p.expect_download() as saved:click('Download draft page')
  draft=Path(saved.value.path()).read_text()
  assert 'Sample repairs' in draft and 'PRIVATE SENTINEL' not in draft
  click('Close');click('Orion');fit()
  click('Ask the studio');fill(question='Outstanding invoices');p.locator('dialog .primary').click()
  p.locator('dialog pre').filter(has_text='outstanding').wait_for();click('Close')
  click('Finance');p.get_by_text('KES 40,000 due').wait_for();fit()
  click('Sign out');p.get_by_text('Owner sign-in').wait_for()
  assert p.request.get(url+'/api/state').status==401
  backup=run('backup');run('restore',backup)
  p.goto('http://127.0.0.1:43839/#contact')
  p.locator('.nn-plan summary').click()
  p.locator('.nn-plan select').select_option('web')
  p.locator('.nn-plan [name=pages]').fill('6')
  assert '65,000' in p.locator('.nn-plan [readonly]').input_value()
  p.locator('.nn-plan select').select_option('system')
  assert '65,000' not in p.locator('.nn-plan [readonly]').input_value()
  for w in [360,390,768,1440]:
   p.set_viewport_size({'width':w,'height':1050});fit()
  p.locator('.nn-plan').screenshot(path=out/'Planner.png')
  print('CRM browser flow, print, privacy, restore and website planner passed')
 except Exception:
  if 'p' in locals():print(p.locator('body').inner_text()[-600:])
  raise
 finally:
  for child in [web,server]:child.terminate();child.wait()
