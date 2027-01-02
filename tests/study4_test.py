"""Synthetic infrastructure tests only. No actual score, learning, AI or remote calls."""
import importlib.util, pathlib, tempfile, unittest, zipfile, json, datetime as dt, shutil
from unittest.mock import patch
from types import SimpleNamespace
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("study4",ROOT/"pc-helper/study4.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def gp(path,title="Synthetic A",fret=0,part="베이스"):
    xml=(f'<GPIF><Score><Title>{title}</Title></Score><Tracks><Track id="0"><Name>{part}</Name>'
    '<Staves><Staff><Properties><Property name="Tuning"><Pitches>28 33 38 43</Pitches></Property></Properties></Staff></Staves>'
    '</Track></Tracks><MasterBars><MasterBar><Time>4/4</Time><Bars>0</Bars></MasterBar></MasterBars>'
    '<Bars><Bar id="0"><Voices>0 -1 -1 -1</Voices></Bar></Bars><Voices><Voice id="0"><Beats>0</Beats></Voice></Voices>'
    '<Beats><Beat id="0"><Rhythm ref="0"/><Notes>0</Notes></Beat></Beats><Rhythms><Rhythm id="0"><NoteValue>Whole</NoteValue></Rhythm></Rhythms>'
    f'<Notes><Note id="0"><Properties><Property name="String"><String>0</String></Property><Property name="Fret"><Fret>{fret}</Fret></Property></Properties></Note></Notes></GPIF>')
    with zipfile.ZipFile(path,"w") as z:z.writestr("Content/score.gpif",xml)
def pair(archive,k,title):
    job=archive/k; ai=job/"astra";ai.mkdir(parents=True)
    (job/"job.json").write_text(json.dumps({"id":k*32,"models":["astra"]}))
    (job/"astra.done").write_text("{}")
    (ai/"베이스.pdf").write_bytes(b"%PDF-1.4\n%%EOF\n")
    gp(ai/"베이스.gp",title)
    (ai/"베이스.study4.json").write_text(json.dumps(dict(schema=1,job=k*32,model="astra",part="베이스",
        gp_sha=m.sha(ai/"베이스.gp"),pdf_sha=m.sha(ai/"베이스.pdf"),source="score4-first-delivery")))
    return ai
class Test(unittest.TestCase):
    def test_exact_and_mismatch(self):
        with tempfile.TemporaryDirectory() as d:
            a,b=[pathlib.Path(d)/x for x in ("a.gp","b.gp")]
            gp(a);gp(b);self.assertEqual(m.comparison(a,b)["percent"],100)
            gp(b,fret=1);r=m.comparison(a,b)
            self.assertEqual((r["M"],r["D"],r["L"],r["E"],r["percent"]),(1,1,0,0,50))
            self.assertEqual(r["mismatch_measures"],[1])
            self.assertEqual(r["fret"]["percent"],0)
            self.assertEqual(r["duration"]["percent"],100)
    def test_catalog_duplicate_incomplete_and_original(self):
        with tempfile.TemporaryDirectory() as d:
            r=pathlib.Path(d);a=pair(r,"a","Synthetic A");b=pair(r,"b","Synthetic A")
            # identical archive contents collapse, and missing marker not eligible
            self.assertEqual(len(m.catalog(r)[0]),1)
            (b.parent/"astra.done").unlink()
            orig=r/"original.pdf";orig.write_bytes(b"%PDF-1.4 original\n%%EOF\n")
            binding={m.sha(a/"베이스.gp"):dict(job="a"*32,part="베이스",pdf=str(orig),sha256=m.sha(orig))}
            self.assertEqual(m.catalog(r,binding)[0][0]["source"],"user-original-pdf")
            orig.write_bytes(b"%PDF-1.4 modified\n%%EOF\n")
            self.assertEqual(m.catalog(r,binding)[0],[])
    def test_receipt_rejects_edited_or_legacy(self):
        with tempfile.TemporaryDirectory() as d:
            r=pathlib.Path(d);a=pair(r,"a","Synthetic A")
            receipt=a/"베이스.study4.json";e=m.read_json(receipt)
            receipt.unlink();self.assertEqual(m.catalog(r)[0],[])
            e["source"]="verified-legacy-ai-first"
            self.assertEqual(len(m.catalog(r,legacy={e["gp_sha"]:e})[0]),1)
            gp(a/"베이스.gp",fret=2)
            self.assertEqual(m.catalog(r,legacy={e["gp_sha"]:e})[0],[])
    def test_score4_delivery_receipt(self):
        spec=importlib.util.spec_from_file_location("score4",ROOT/"pc-helper/score4.py")
        helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
        with tempfile.TemporaryDirectory() as d:
            r=pathlib.Path(d);target=r/"job"/"astra";target.parent.mkdir()
            (target.parent/"job.json").write_text(json.dumps({"id":"a"*32}))
            work=r/"work";work.mkdir()
            gp(work/"베이스.gp");(work/"베이스.pdf").write_bytes(b"%PDF-1.4\n%%EOF\n")
            delivery=helper.Delivery(target);delivery.publish(work)
            receipt=target/"베이스.study4.json";e=m.read_json(receipt)
            self.assertEqual(e["gp_sha"],m.sha(target/"베이스.gp"))
            self.assertEqual(e["pdf_sha"],m.sha(target/"베이스.pdf"))
            self.assertEqual(len(delivery.sent),2)
            gp(work/"베이스.gp",fret=2);delivery.publish(work)
            self.assertEqual(m.read_json(receipt),e)
            self.assertEqual(m.sha(target/"베이스.gp"),e["gp_sha"])
    def test_slot_and_selection(self):
        now=dt.datetime(2027,1,2,12,4,tzinfo=m.KST)
        m.slot_check("2027-01-02T12",True,now)
        with self.assertRaises(ValueError):m.slot_check("2027-01-02T12",False,now)
        with self.assertRaises(ValueError):m.slot_check("2027-01-02T06",True,now)
        def p(i):return dict(id=i,group=i,job=i)
        def sess(i,score,slot):return dict(pair=p(i),slot=slot,rounds=[dict(result=dict(percent=score))])
        state=dict(sessions=[sess("a",60,"0"),sess("b",80,"6")])
        self.assertEqual(m.choose([p("a"),p("b"),p("c")],state)["id"],"a")
        state["holdout_groups"]=["a"]
        self.assertEqual(m.choose([p("a"),p("b"),p("c")],state)["id"],"c")
    def test_round_teacher_and_limit(self):
        with tempfile.TemporaryDirectory() as d:
            d=pathlib.Path(d);archive=d/"archive";pair(archive,"a","Synthetic A")
            root=d/"repo";root.mkdir()
            for f in m.FILES:(root/f).write_text("baseline")
            a=SimpleNamespace(archive=archive,state=d/"private"/"state.json",root=root,
                action="begin",slot="2027-01-02T12",pc_idle=True,originals=None,approved_legacy=None,holdout=None,feedback=None)
            def stub(pair,root,out):gp(out,part=pair["part"],fret=1);return {"engine":"mock"},1
            with patch.object(m,"slot_check"),patch.object(m,"convert",side_effect=stub) as convert:
                m.run(a);a.action="round";r=m.run(a);self.assertEqual(len(r["points"]),1)
                self.assertEqual(r["points"][0]["percent"],50)
                with self.assertRaises(ValueError):m.run(a)
                a.action="review";a.feedback=d/"review.json"
                rec=r["session"]["rounds"][0]
                feedback=dict(round=1,candidate_sha=rec["candidate_sha"],issue="synthetic",rule="generic",evidence="fixture",regression="fixture",regression_passed=True,decision="change")
                a.feedback.write_text(json.dumps(feedback))
                with self.assertRaises(ValueError):m.run(a)
                (root/m.FILES[0]).write_text("synthetically changed")
                m.run(a);a.action="round";self.assertEqual(len(m.run(a)["points"]),2)
                self.assertEqual(convert.call_count,2)
                state=m.read_json(a.state)
                state["sessions"][0]["rounds"]*=5;m.save(a.state,state)
                with self.assertRaises(ValueError):m.run(a)
    def test_holdout_never_training(self):
        with tempfile.TemporaryDirectory() as d:
            d=pathlib.Path(d);archive=d/"archive";pair(archive,"a","Synthetic A");pair(archive,"b","Synthetic B")
            root=d/"repo";root.mkdir()
            for f in m.FILES:(root/f).write_text("baseline")
            pairs,_=m.catalog(archive);held=pairs[0]
            hold=d/"hold.json";hold.write_text(json.dumps([held["group"]]))
            a=SimpleNamespace(archive=archive,state=d/"private"/"state.json",root=root,action="begin",
                slot="2027-01-02T12",pc_idle=True,originals=None,approved_legacy=None,holdout=hold,feedback=None)
            def stub(pair,root,out):gp(out);return {"engine":"mock"},1
            with patch.object(m,"slot_check"),patch.object(m,"convert",side_effect=stub):
                r=m.run(a);self.assertNotEqual(r["session"]["pair"]["group"],held["group"])
                a.action="holdout";r=m.run(a);self.assertEqual(r["holdout"][0]["samples"],1)
                self.assertEqual(r["holdout"][0]["percent"],100)
                with self.assertRaises(ValueError):m.run(a)
if __name__=="__main__":unittest.main()
