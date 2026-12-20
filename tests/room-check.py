"""Offline three-pane test. Use a fresh Chrome profile and intercept all traffic."""
from pathlib import Path
import sys,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
rows=[]
scores={'claude':0,'gpt':0}
files={}
def handle(route):
    req=route.request
    if req.url=='http://127.0.0.1:47321/fs':
        headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Private-Network':'true','Access-Control-Allow-Headers':'Content-Type, X-Sooho-Token'}
        if req.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
        data=req.post_data_json
        assert 'key' not in data and data['path'].startswith('D:/AI/sooho-room/')
        path=data['path']
        if data['op']=='writeText':files[path]=data['text']
        return route.fulfill(json={'v':path in files if data['op']=='exists' else files.get(path)},headers=headers)
    if req.url.endswith('/admin-room'):
        headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type'}
        if req.method=='OPTIONS':
            return route.fulfill(status=204,headers=headers)
        data=req.post_data_json
        if data['key']!='test-admin':
            return route.fulfill(status=403,json={},headers=headers)
        if data['action'] in ('claude-file','gpt-file'):
            assert data['action']==data['who']+'-file'
            rows.append(dict(who=data['who'],id=data['id'],parent=data['parent'],text=data['text'],source=data['action'],at=1797759600000))
        if data['action']=='add':
            data.pop('key')
            rows.append(dict(data,at=1797759600000))
        if data['action']=='score':
            scores[data['who']]+=data['delta']
        return route.fulfill(json=dict(admin=True,rows=rows,scores=scores),headers=headers)
    for path in ('index.html','admin/room.html'):
        if req.url.split('?')[0]=='https://hotuni-cpu.github.io/sooho-program-list/'+path:
            return route.fulfill(path=root/path,content_type='text/html; charset=utf-8')
    route.abort()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport=dict(width=1380,height=780),service_workers='block')
    page.set_default_timeout(4500)
    page.route('**/*',handle)
    page.route('https://ntfy.sh/**',lambda route:route.abort())
    page.add_init_script("window.__gpvNtfyBase='https://blocked.invalid';localStorage.setItem('sooho.shKey',sessionStorage.testRole||'member')")
    page.goto('https://hotuni-cpu.github.io/sooho-program-list/index.html')
    assert not page.locator('a[href^="admin/room.html"]').count()
    page.goto('https://hotuni-cpu.github.io/sooho-program-list/admin/room.html')
    page.get_by_text('1번 공유 악보',exact=False).wait_for()
    assert page.locator('#grid').is_hidden()
    page.locator('#password').fill('test-admin')
    page.locator('#login button').click()
    page.locator('#grid').wait_for()
    page.goto('https://hotuni-cpu.github.io/sooho-program-list/index.html')
    page.locator('a[href^="admin/room.html?v="]').click()
    fr=page
    boxes=fr.locator('textarea')
    assert page.locator('.score strong').all_text_contents()==['0점','0점']
    assert page.locator('.score output:first-child + button + button').all_text_contents()==['+1','+1']
    for _ in range(5):page.get_by_label('클로드 1점 더하기').click()
    page.get_by_label('클로드 1점 빼기').click()
    page.get_by_label('GPT 1점 빼기').click()
    page.get_by_text('점수 저장 완료 · 클로드 4점 · GPT -1점').wait_for()
    page.reload()
    page.locator('#grid').wait_for()
    assert page.locator('.score strong').all_text_contents()==['4점','-1점']
    def save(i,text):
        boxes.nth(i).fill(text)
        fr.locator('#grid .primary').nth(i).click()
        fr.locator('.log > :not(.preview) p').filter(has_text=text).first.wait_for()
    save(0,'프로그램의 기본 색상을 연두색으로 맞춰 주세요.')
    save(1,'연두색을 적용할 화면을 정리했어요.')
    save(2,'연두색 버튼과 짙은 글자의 대비를 확인했어요.')
    save(0,'유튜브 주소 하나로 영상과 음원을 각각 저장할 수 있게 해 주세요.')
    assert not fr.locator('article').count()
    boxes.nth(1).fill('미저장')
    assert page.locator('section').nth(1).locator('.preview p').inner_text()=='미저장'
    assert fr.locator('.request p').all_text_contents()==[rows[0]['text'],rows[3]['text']]
    assert [t.split(' · ')[0] for t in fr.locator('.request time').all_text_contents()]==['지시 1','지시 2']
    fr.locator('.request').first.click()
    assert boxes.nth(1).input_value()=='' and fr.locator('article').count()==2
    assert '정리' in fr.locator('section').nth(1).inner_text()
    assert '대비' in fr.locator('section').nth(2).inner_text()
    if len(sys.argv)>1: page.screenshot(path=sys.argv[1])
    fr.locator('.request').last.click()
    assert boxes.nth(1).input_value()=='미저장'
    page.get_by_label('GPT 1점 더하기').click()
    page.get_by_text('점수 저장 완료 · 클로드 4점 · GPT 0점').wait_for()
    assert boxes.nth(1).input_value()=='미저장'
    boxes.nth(1).fill('')
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})")
    page.locator('#claudeGuide').click()
    guide=page.evaluate('window.copied')
    assert rows[-1]['text'] in guide and rows[0]['text'] not in guide and 'test-admin' not in guide
    packet=json.loads(guide.splitlines()[2])
    assert packet['who']=='claude' and packet['parent']==rows[-1]['id']
    packet['text']='클로드 회신 시험'
    boxes.nth(1).evaluate("""(box,text)=>{const d=new DataTransfer();d.setData('text/plain',text);
      box.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,cancelable:true}))}""",json.dumps(packet))
    assert page.locator('.preview p').inner_text()==packet['text'] and len(rows)==4
    boxes.nth(1).fill('')
    draft={'who':'gpt','number':2,'minute':rows[-1]['at']//60000,'text':'PC test'}
    def upload(packet):
        with page.expect_file_chooser() as fc:
            page.locator('section .load').nth(2).click()
        fc.value.set_files({'name':'gpt.json','mimeType':'application/json','buffer':json.dumps(packet).encode()})
    upload(dict(draft,number=1))
    page.get_by_text('지시 번호·시각',exact=False).wait_for()
    assert boxes.nth(2).input_value()==''
    upload(draft)
    page.get_by_text('초안 저장',exact=True).wait_for()
    assert boxes.nth(2).input_value()=='PC test' and len(rows)==4
    gpt=page.locator('section').nth(2)
    assert gpt.locator('.preview p').inner_text()=='PC test'
    assert not gpt.locator('.empty').is_visible()
    long='수호님, 지시 1을 받았습니다.\n\n'+'긴 답변입니다.\n'*80
    boxes.nth(2).fill(long)
    assert gpt.locator('.preview p').text_content()==long
    assert gpt.locator('.log').evaluate('e=>e.scrollTop===0 && e.scrollHeight>e.clientHeight')
    boxes.nth(2).fill('')
    assert gpt.locator('.empty').is_visible() and not gpt.locator('.preview').count()
    page.evaluate("localStorage.setItem('sooho.pcToken','mock')")
    files['D:/AI/sooho-room/gpt.json']=json.dumps(draft)
    files['D:/AI/sooho-room/claude.json']=json.dumps(packet)
    page.reload()
    page.locator('#bridge span').filter(has_text='저장됨').wait_for()
    assert page.locator('section').nth(1).locator('article p').inner_text()==packet['text']
    assert boxes.nth(1).input_value()==''
    page.locator('#gptBridge span').filter(has_text='저장됨').wait_for()
    assert boxes.nth(2).input_value()=='' and len(rows)==6
    page.locator('#exportTask').click()
    page.get_by_text('선택한 지시만',exact=False).wait_for()
    assert json.loads(files['D:/AI/sooho-room/task-'+rows[3]['id']+'.json'])['text']==rows[3]['text']
    gpt.locator('article:not(.preview) p').filter(has_text='PC test').wait_for()
    assert not gpt.locator('.preview').count() and gpt.locator('article').count()==1
    page.evaluate('checkReplies()')
    assert len(rows)==6 and rows[-1]['parent']==rows[3]['id']
    boxes.nth(2).fill('새 답변')
    assert gpt.locator('article p').all_text_contents()==['PC test','새 답변']
    save(2,'새 답변')
    assert gpt.locator('article p').all_text_contents()==['PC test','새 답변']
    for n in range(3,7):save(0,f'추가 지시 {n}')
    page.wait_for_function("document.querySelector('#shareState').textContent.includes('새 지시를 PC에 저장했습니다')")
    assert 'D:/AI/sooho-room/task-'+rows[-1]['id']+'.json' in files
    old_count=len(rows)
    first=dict(who='claude',number=1,minute=rows[0]['at']//60000,text='첫 지시 회신')
    def check_reply(data):
        files['D:/AI/sooho-room/claude.json']=json.dumps(data)
        page.wait_for_function('!checking')
        page.evaluate('checkReplies()')
    page.locator('#bridge button').click()
    check_reply(first)
    assert len(rows)==old_count
    files['D:/AI/sooho-room/claude.json']=json.dumps(dict(first,minute=0))
    page.locator('#bridge button').click()
    page.wait_for_function('!checking')
    check_reply(dict(first,who='gpt'))
    assert len(rows)==old_count
    boxes.nth(0).fill('작성 중')
    files['D:/AI/sooho-room/claude.json']=json.dumps(first)
    page.locator('#bridge span').filter(has_text='지시 1 · 클로드 답변 저장됨').wait_for(timeout=3000)
    check_reply(first)
    assert len(rows)==old_count+1 and rows[-1]['parent']==rows[0]['id']
    assert boxes.nth(0).input_value()=='작성 중'
    assert page.locator('.request[aria-pressed=true] time').inner_text().startswith('지시 6 ·')
    assert page.locator('.request').first.locator('.received').count()==1
    page.locator('.request').first.click()
    assert page.locator('section').nth(1).locator('article p').last.inner_text()==first['text']
    for n in range(7,10):save(0,f'추가 지시 {n}')
    assert page.locator('.request').last.get_attribute('aria-pressed')=='true'
    assert page.locator('.request').last.evaluate('e=>e.getBoundingClientRect().bottom<=e.parentElement.getBoundingClientRect().bottom+1')
    assert page.locator('.request').last.locator('time').inner_text().startswith('지시 9 ·')
    page.locator('.request').nth(1).click()
    assert gpt.locator('article p').all_text_contents()==['PC test','새 답변']
    for i,who in enumerate(['owner','claude','gpt']):
        box=boxes.nth(i)
        n=len(rows)
        box.fill('첫 줄')
        box.press('Shift+Enter')
        box.press('Control+Enter')
        box.press('End')
        box.evaluate("""b=>{for(const opt of [{isComposing:true},{keyCode:229},{repeat:true}])
          b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',...opt,bubbles:true,cancelable:true}))}""")
        assert box.input_value()=='첫 줄\n\n' and len(rows)==n
        box.press('Enter')
        page.locator('#grid:not([inert])').wait_for()
        assert len(rows)==n+1 and rows[-1]['who']==who and rows[-1]['text']=='첫 줄\n\n'
        assert box.input_value()=='' and box.evaluate('b=>document.activeElement===b')
        box.press('Enter')
        assert len(rows)==n+1
    page.set_viewport_size(dict(width=390,height=844))
    assert fr.locator('body').evaluate('b=>b.scrollWidth<=innerWidth')
    fr.get_by_text('목록으로').click()
    page.locator('a[href^="admin/room.html"]').wait_for()
    browser.close()
    print('PASS: member denial, admin list, separate feedback, draft isolation, mobile, return')
