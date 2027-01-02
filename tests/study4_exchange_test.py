import json,sys,tempfile,unittest,datetime as dt
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'pc-helper'))
import study4 as m
from study4_exchange import Exchange,digest

class Fake(Exchange):
    def __init__(self):self.rows={}
    def request(self,key,data=None):
        if data is None:return self.rows[key]
        self.rows.setdefault(key,data)
        return json.dumps(dict(verified=True,id=digest(data))).encode()

class Test(unittest.TestCase):
    def test_round_trip(self):
        api=Fake()
        with tempfile.TemporaryDirectory() as d:
            pair=dict(id='mock',job='test',group='a',title='fixture',part='bass',source='ai-pair')
            for kind in ('pdf','gp'):
                path=Path(d)/kind;path.write_bytes(kind.encode())
                pair[kind]=str(path);pair[kind+'_sha']=digest(path.read_bytes())
            candidate=Path(d)/'new';candidate.write_bytes(b'new')
            r=dict(candidate=str(candidate),candidate_sha=digest(b'new'),engine_hash='e',engine={},processing_ms=10,result={})
            session=dict(slot='mock',pair=pair,rounds=[r])
            receipt=api.publish(session)
            self.assertTrue(receipt['verified'])
            self.assertEqual(receipt,api.publish(session))
            self.assertEqual(len(api.rows),5)
            self.assertNotIn(d,json.dumps([str(v) for v in api.rows.values()]))
            api.rows[receipt['pair']]=b'bad'
            with self.assertRaises(ValueError):api.publish(session)
            candidate.write_bytes(b'modified')
            with self.assertRaises(ValueError):api.put('gp',candidate.read_bytes(),r['candidate_sha'])
    def test_week(self):
        def p(i):return dict(group=i,job=i,id=i)
        def session(i,days,value):
            slot=(dt.datetime.now(m.KST)-dt.timedelta(days=days)).strftime('%Y-%m-%dT00')
            return dict(slot=slot,pair=p(i),rounds=[dict(engine_hash='e',result=dict(percent=value))])
        state=dict(sessions=[session('old',7,1),session('a',6,35),session('b',2,40),session('last',1,20)])
        self.assertEqual(m.choose([p(i) for i in ['old','a','b','last']],state,'e')['id'],'a')
if __name__=='__main__':unittest.main()
