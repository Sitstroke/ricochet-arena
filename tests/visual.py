from playwright.sync_api import sync_playwright
from pathlib import Path
import os
url=os.getenv("ARENA_URL","http://127.0.0.1:4173")
Path(".qa").mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel=os.getenv("CHANNEL","msedge"),headless=True)
 errors=[]
 def tab(w,h,touch=False):
  p=b.new_page(viewport={"width":w,"height":h},has_touch=touch)
  p.set_default_timeout(4500)
  p.on("pageerror",lambda e: errors.append(str(e)))
  p.goto(url)
  return p
 def click(p,action): p.locator('[data-do="'+action+'"]:visible').first.click()
 def snap(p,name):
  p.wait_for_timeout(200)
  p.screenshot(path=".qa/"+name+".png")
 p=tab(1280,780);snap(p,"home");click(p,'solo');snap(p,'setup');click(p,'launch');p.wait_for_timeout(3100);snap(p,'solo')
 p.keyboard.down('f');p.wait_for_timeout(440);p.keyboard.up('f');snap(p,'fire')
 click(p,'leave');click(p,'exit');click(p,'dual');click(p,'rule:1');click(p,'launch');p.wait_for_timeout(2600);p.keyboard.press('Escape');click(p,'close');click(p,'leave');click(p,'exit')
 m=tab(844,390,True);snap(m,'land');click(m,'solo');m.select_option('#total','10');click(m,'level:2');click(m,'launch');m.wait_for_timeout(3200);snap(m,'mobile');m.close()
 click(p,'online');click(p,'create');click(p,'team:1');p.select_option('#total','6');p.check('#useBots');p.select_option('#bots','4');click(p,'launch')
 code=p.locator('.accent').first.inner_text();print("room",code)
 q=tab(844,390,True);q.goto(url+'/?room='+code);click(q,'join');click(q,'ready');snap(p,'room')
 click(p,'start');p.wait_for_selector('#field');q.wait_for_selector('#field')
 p.wait_for_timeout(3000);snap(p,'battle');snap(q,'friend')
 # A guest can authenticate in the middle of a team match without losing the seat.
 pin=os.getenv("ARENA_TEST_PIN")
 if pin:
  click(q,"powers")
  q.fill("#pass",pin)
  click(q,"submit")
  click(q,"super")
  q.wait_for_selector(".adminGrid .sel")
  p.locator("footer").get_by_text("连射",exact=False).first.wait_for()
  assert q.url.endswith("?room="+code) and not p.locator('[data-do="powers"]').evaluate("b=>b.classList.contains('unlocked')")
  click(q,"logout")
  q.wait_for_selector('dialog',state='hidden')
  p.locator("footer").get_by_text("连射",exact=False).first.wait_for(state="hidden")
  click(q,"powers")
  q.wait_for_selector("#pass")
  click(q,"close")
  assert p.locator("#field").is_visible() and q.locator("#field").is_visible()
  print("Guest mid-match grant and revocation OK")
 q.reload();q.wait_for_timeout(300);snap(p,'offline');q.goto(url+'/?room='+code);click(q,'join')
 q.wait_for_selector('#field');snap(q,'resume')
 print('Errors',errors);assert not errors
 b.close()