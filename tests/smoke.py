"""Headless browser acceptance tests in an isolated profile and temporary game DB."""
import os,subprocess,sys,time,tempfile,getpass
from pathlib import Path
from playwright.sync_api import sync_playwright
base="http://127.0.0.1:19874"
os.environ.update(PORT="19874",HOST="127.0.0.1",PUBLIC_ORIGIN="",ARENA_URL=base)
Path(".qa").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as temp:
 os.environ["ARENA_DATA"]=temp
 pwd=os.environ.pop("ARENA_TEST_PIN",None) or getpass.getpass("Administrator PIN: ")
 wrong="000000" if pwd!="000000" else "999999"
 proc=subprocess.Popen(["node","apps/server/main.ts"],creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
 try:
  time.sleep(1)
  assert proc.poll() is None
  with sync_playwright() as pw:
   b=pw.chromium.launch(channel=os.getenv("CHANNEL","msedge"),headless=True)
   page=b.new_page(viewport={"width":1280,"height":780})
   errors=[]
   page.on('pageerror',lambda e: errors.append(str(e)))
   page.set_default_timeout(5000)
   click=lambda k: page.locator('[data-do="'+k+'"]:visible').first.click()
   page.goto(next(Path.cwd().glob('*单机版.html')).as_uri())
   click("help")
   assert page.locator(".supplies canvas").count()==6
   assert "瞄准辅助线" in page.locator("dialog").inner_text()
   assert "追踪导弹" in page.locator("dialog").inner_text()
   assert "最多持续 20 秒" in page.locator("dialog").inner_text()
   assert "7 秒" in page.locator("dialog").inner_text()
   assert "每辆坦克同时最多有 5 发普通弹在场" in page.locator("dialog").inner_text()
   page.screenshot(path=".qa/items.png")
   click("close")
   click("dual");click("launch");page.wait_for_selector("#field")
   page.keyboard.press("F8")
   assert page.locator("#account").count()==0
   page.fill("#pass",wrong);page.keyboard.press("Enter")
   page.wait_for_selector("#error:not(:empty)")
   assert page.locator(".adminGrid").count()==0
   page.fill("#pass",pwd);page.keyboard.press("Enter")
   click("target:1");click("super")
   page.wait_for_selector(".adminGrid .sel")
   assert page.locator(".adminGrid .sel").count()==4
   page.screenshot(path=".qa/pair-admin.png")
   click("target:0")
   assert page.locator(".adminGrid .sel").count()==0
   page.keyboard.press("F8");page.wait_for_selector("dialog",state="hidden")
   click("powers");click("target:1")
   assert page.locator(".adminGrid .sel").count()==4
   click("logout");page.wait_for_selector("dialog",state="hidden")
   assert "连射" not in page.locator("footer").inner_text()
   click("powers");page.wait_for_selector("#pass");click("close")
   click("leave");click("exit")
   click("solo");click("launch");click("powers")
   page.fill("#pass",pwd);click("submit");click("toggle:0")
   page.wait_for_selector(".adminGrid .sel")
   click("close");click("leave");click("exit")
   click("dual");click("launch");page.keyboard.press("F8")
   page.wait_for_selector(".adminGrid")
   page.select_option("#weapon","5");click("gear")
   page.wait_for_selector("#msg:empty",state="attached")
   page.keyboard.down("d");page.wait_for_timeout(170);page.keyboard.up("d")
   page.wait_for_timeout(90)
   assert "瞄准辅助线" in page.locator("footer").inner_text()
   page.screenshot(path=".qa/guide.png")
   page.keyboard.press("F8")
   page.select_option("#weapon","1");click("gear")
   page.keyboard.down("a");page.wait_for_timeout(55);page.keyboard.up("a")
   page.keyboard.press("f")
   page.locator("footer").get_by_text("激光蓄力",exact=False).first.wait_for()
   page.screenshot(path=".qa/warning.png")
   page.wait_for_function("""() => {
    if (document.querySelector("footer").textContent.includes("激光蓄力")) return false
    const cv=document.querySelector("#field")
    const data=cv.getContext("2d").getImageData(0,0,cv.width,cv.height).data
    let illuminated=0
    for(let i=0;i<data.length;i+=16){
      if(data[i]===245 && data[i+1]===43 && data[i+2]===32) illuminated++
    }
    return illuminated>250
   }""")
   page.screenshot(path=".qa/beam.png")
   page.goto(base)
   click("online");click("create");page.select_option("#total","2");page.check("#useBots");click("rule:1");click("launch")
   click("start");page.wait_for_selector("#field");page.wait_for_timeout(3000);page.keyboard.press("F8")
   room_url=page.url
   assert page.locator("#account").count()==0
   page.fill("#pass",wrong);click("submit")
   page.wait_for_selector("#error:not(:empty)")
   page.fill("#pass",pwd);click("submit")
   click("super");page.wait_for_timeout(600)
   assert page.url==room_url and "?room=" in room_url
   page.screenshot(path=".qa/admin.png")
   assert page.locator(".adminGrid .sel").count()==4
   click("toggle:1");page.wait_for_timeout(350)
   assert page.locator(".adminGrid .sel").count()==3
   page.select_option("#weapon","1");click("gear");page.wait_for_timeout(250)
   assert "激光炮" in page.locator("footer").inner_text()
   click("powers");click("toggle:3");page.wait_for_timeout(300)
   page.select_option("#weapon","5");click("gear")
   page.locator("footer").get_by_text("瞄准辅助线",exact=False).first.wait_for()
   page.screenshot(path=".qa/online-guide.png")
   click("powers");click("jump");page.locator("#field").click(position={"x":30,"y":30})
   click("powers");click("off");page.wait_for_timeout(450)
   assert page.locator(".adminGrid .sel").count()==0
   click("logout");page.wait_for_selector("dialog",state="hidden")
   assert page.url==room_url
   click("powers");page.wait_for_selector("#pass");click("close");click("leave");click("exit")
   click("settings");click("login");page.fill("#pass",pwd);click("submit")
   page.wait_for_selector("text=DEVELOPER")
   click("solo");click("launch");page.keyboard.press("F8")
   page.wait_for_selector(".adminGrid")
   mobile=b.new_page(viewport={"width":667,"height":375},has_touch=True)
   mobile.on("pageerror",lambda e:errors.append(str(e)))
   mobile.goto(base)
   mobile.locator('[data-do="solo"]').click()
   mobile.select_option('#total','10')
   mobile.locator('[data-do="level:2"]').click()
   mobile.locator('[data-do="launch"]').click()
   mobile.locator('[data-do="powers"]').tap()
   mobile.fill("#pass",pwd);mobile.locator('[data-do="submit"]').tap()
   mobile.locator('[data-do="super"]').tap()
   mobile.wait_for_selector('.adminGrid .sel')
   mobile.screenshot(path=".qa/phone-admin.png")
   mobile.locator('[data-do="close"]').tap()
   mobile.wait_for_timeout(3100)
   session=mobile.context.new_cdp_session(mobile)
   pts=[]
   for i,css in enumerate(['#pad','#blast']):
    box=mobile.locator(css).bounding_box()
    pts.append(dict(id=i+1,x=box['x']+box['width']*.52,y=box['y']+box['height']*(.15 if not i else .5)))
    session.send("Input.dispatchTouchEvent",dict(type='touchStart',touchPoints=pts))
   mobile.wait_for_timeout(350)
   assert 'translate' in mobile.locator('#knob').get_attribute('style')
   mobile.screenshot(path='.qa/dual-touch.png')
   session.send("Input.dispatchTouchEvent",dict(type='touchEnd',touchPoints=[]))
   for w,h in [(667,375),(844,390),(390,844)]:
    mobile.set_viewport_size(dict(width=w,height=h));mobile.wait_for_timeout(220)
    field=mobile.locator("#field").bounding_box()
    assert field["x"]>=0 and field["y"]>=0 and field["x"]+field["width"]<=w+1 and field["y"]+field["height"]<=h+1,field
   print("Offline, admin and multi-touch",errors)
   assert not errors
   b.close()
  subprocess.run([sys.executable,'-X','utf8','tests/visual.py'],check=True,env={**os.environ,"ARENA_TEST_PIN":pwd})
 finally:
  proc.terminate();proc.wait()