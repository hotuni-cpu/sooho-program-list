"""Private scheduled #4 AI-pair study. Explicit private exchange only, no AI API, no original writes."""
import argparse, collections, datetime as dt, hashlib, json, os, pathlib, re
import subprocess, tempfile, time, zipfile
from fractions import Fraction
from xml.etree import ElementTree as ET

PARTS = {"베이스": "bass", "통기타": "guitar", "일렉기타 1": "guitar", "일렉기타 2": "guitar"}
FILES = ("score-v3.js", "score-v4.js", "tabgp.js", "tabscan.js")
KST = dt.timezone(dt.timedelta(hours=9))
LIMIT = 10
TARGET = 90
VALUES = {"Whole":4, "Half":2, "Quarter":1, "Eighth":Fraction(1,2), "16th":Fraction(1,4),
          "32nd":Fraction(1,8), "64th":Fraction(1,16), "128th":Fraction(1,32)}

def require(ok, why):
    if not ok: raise ValueError(why)

def sha(p):
    with p.open("rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()

def file_ok(p):
    return p.is_file() and p.resolve() == p.absolute() and not p.is_symlink()

def read_json(p):
    require(file_ok(p) and p.stat().st_size <= 16*1024**2,"invalid JSON path/size")
    return json.loads(p.read_text(encoding="utf-8"))

def save(p, data):
    # State and private reports only, not inside the source repository.
    p.parent.mkdir(parents=True, exist_ok=True)
    require(p.parent.resolve()==p.parent.absolute() and not p.is_symlink(),"unsafe state path")
    tmp=None
    try:
        with tempfile.NamedTemporaryFile("w",encoding="utf-8",dir=p.parent,delete=False) as f:
            tmp=pathlib.Path(f.name)
            json.dump(data,f,ensure_ascii=False,indent=2); f.flush(); os.fsync(f.fileno())
        os.replace(tmp,p)
    finally:
        if tmp:tmp.unlink(missing_ok=True)

def pdf_ok(p):
    if not file_ok(p) or not 0<p.stat().st_size<=64*1024**2: return False
    with p.open("rb") as f:
        if f.read(5)!=b"%PDF-": return False
        f.seek(max(0,p.stat().st_size-2048))
        return b"%%EOF" in f.read()

def gp_xml(p):
    require(file_ok(p),"GP path")
    with zipfile.ZipFile(p) as z:
        i=z.getinfo("Content/score.gpif")
        require(0<i.file_size<=32*1024**2,"GPIF size")
        b=z.read(i)
    require(b"<!DOCTYPE" not in b.upper() and b"<!ENTITY" not in b.upper(),"GPIF XML")
    return ET.fromstring(b)

def canonical(p):
    """Scope: single-track 4/6-string TAB, exact bar/voice/onset/duration/rest/fret/mute/tie.
    Other expression symbols, dynamics, lyrics, tempo, visual layout not scored."""
    root=gp_xml(p); tracks=root.findall("./Tracks/Track")
    require(len(tracks)==1,"single track only")
    tuning=tracks[0].findtext(".//Property[@name='Tuning']/Pitches") or ""
    tune=tuple(map(int,tuning.split()))
    require(len(tune) in (4,6),"unsupported tuning")
    def index(group,tag):
        nodes=root.findall(f"./{group}/{tag}")
        result={n.attrib["id"]:n for n in nodes}
        require(len(result)==len(nodes),"duplicate GPIF ids"); return result
    bars=index("Bars","Bar"); voices=index("Voices","Voice"); beats=index("Beats","Beat")
    rhythms=index("Rhythms","Rhythm"); notes=index("Notes","Note")
    masters=root.findall("./MasterBars/MasterBar")
    require(0<len(masters)<=2000,"measure count")
    events=collections.Counter(); measures=collections.Counter(); note_count=0
    for mi,m in enumerate(masters,1):
        sig=m.findtext("Time") or "4/4"
        num,den=map(int,sig.split("/")); require(num>0 and den>0,"time signature")
        length=Fraction(4*num,den)
        ids=(m.findtext("Bars") or "").split()
        require(len(ids)==1 and ids[0] in bars,"single staff only")
        measures[(mi,sig)]+=1
        voice_ids=(bars[ids[0]].findtext("Voices") or "").split()
        for vi,vid in enumerate(voice_ids):
            if vid=="-1":continue
            onset=Fraction(0)
            for bid in (voices[vid].findtext("Beats") or "").split():
                beat=beats[bid]
                require(beat.find("GraceNotes") is None,"grace notes not supported")
                r=rhythms[beat.find("Rhythm").attrib["ref"]]
                duration=Fraction(VALUES[r.findtext("NoteValue")])
                dots=r.find("AugmentationDot")
                if dots is not None:
                    n=int(dots.get("count","1"));require(0<=n<=3,"dots")
                    duration*=sum(Fraction(1,2**j) for j in range(n+1))
                tup=r.find("PrimaryTuplet")
                if tup is not None:duration*=Fraction(int(tup.attrib["den"]),int(tup.attrib["num"]))
                require(r.find("SecondaryTuplet") is None and duration>0,"unsupported rhythm")
                base=(mi,vi,str(onset),str(duration))
                ns=(beat.findtext("Notes") or "").split()
                if not ns: events[base+("rest",)]+=1
                for nid in ns:
                    n=notes[nid]; props=n.find("Properties")
                    require(props is not None,"note properties")
                    s=int(props.findtext("Property[@name='String']/String"))
                    require(0<=s<len(tune),"string number")
                    muted=props.find("Property[@name='Muted']/Enable") is not None
                    fret=None if muted else int(props.findtext("Property[@name='Fret']/Fret"))
                    tie=n.find("Tie")
                    flag=lambda k: tie is not None and tie.get(k,"false").lower()=="true"
                    events[base+("note",s,fret,muted,flag("origin"),flag("destination"))]+=1
                    note_count+=1
                onset+=duration
            # GPIF whole-bar rests may use a Whole note in non-4/4. Preserve explicit duration.
    require(note_count>0,"no TAB notes")
    return events, measures, tune

def comparison(ref, cand):
    a,am,at=canonical(ref); b,bm,bt=canonical(cand)
    def counts(x,y,group):
        matched=sum((x&y).values())
        left=collections.Counter(); right=collections.Counter()
        for k,n in (x-y).items():left[group(k)]+=n
        for k,n in (y-x).items():right[group(k)]+=n
        different=sum((left&right).values())
        missing=sum(left.values())-different; extra=sum(right.values())-different
        denom=matched+different+missing+extra
        return dict(M=matched,D=different,L=missing,E=extra,denominator=denom,
                    percent=100*matched/denom if denom else None)
    result=counts(a,b,lambda k:k[:3]); measures=counts(am,bm,lambda k:k[:1])
    result["event_agreement"]=dict(result)
    result["tuning_matches"]=at==bt
    result["measure_agreement"]=measures
    # Explicit measure discrepancies count once in addition to event discrepancies.
    for k in ("M","D","L","E","denominator"):result[k]+=measures[k]
    result["percent"]=100*result["M"]/result["denominator"] if at==bt else None
    # Feature scores use the same conservative denominator and position.
    for name,kind,proj in (("fret","note",lambda k:k[:3]+k[5:8]),
                           ("duration",None,lambda k:k[:5]),
                           ("rest","rest",lambda k:k[:4]),
                           ("tie","note",lambda k:k[:3]+k[5:6]+k[8:])):
        def project(events):
            out=collections.Counter()
            for k,n in events.items():
                if kind is None or k[4]==kind:out[proj(k)]+=n
            return out
        result[name]=counts(project(a),project(b),lambda k:k[:3])
    result["mismatch_measures"]=sorted({k[0] for k in (a-b)}|{k[0] for k in (b-a)}|{k[0] for k in (am-bm)}|{k[0] for k in (bm-am)})
    result["metric"]="TAB event+measure M/(M+D+L+E); not independent accuracy"
    return result

def catalog(archive, original_map=None, legacy=None):
    original_map=original_map or {};legacy=legacy or {}
    require(archive.is_dir() and archive.resolve()==archive.absolute(),"private archive unavailable")
    seen=set(); result=[]; skipped=0
    for manifest in sorted(archive.glob("*/job.json")):
        try:
            info=read_json(manifest); key=info["id"]
            require(re.fullmatch(r"[0-9a-f]{32}",key),"job id")
            for model in ("claude","astra"):
                if model not in info["models"] or not file_ok(manifest.parent/(model+".done")):continue
                for part,kind in PARTS.items():
                    pdf=manifest.parent/model/(part+".pdf"); gp=pdf.with_suffix(".gp")
                    if not pdf.exists() and not gp.exists():continue
                    try:
                        require(pdf_ok(pdf) and file_ok(gp),"incomplete pair")
                        root=gp_xml(gp)
                        require(root.findtext("./Tracks/Track/Name")==part,"part mismatch")
                        canonical(gp)
                        ph,gh=sha(pdf),sha(gp)
                        receipt=pdf.with_name(part+".study4.json")
                        if receipt.exists():
                            evidence=read_json(receipt)
                            require(evidence.get("schema")==1 and evidence.get("source")=="score4-first-delivery","invalid first-delivery receipt")
                        else:
                            # Older files need explicit private verification, not self-certification.
                            evidence=legacy.get(gh) or {}
                            require(evidence.get("source")=="verified-legacy-ai-first","legacy AI pair unverified")
                        require(all(evidence.get(k)==v for k,v in
                                    dict(job=key,model=model,part=part,gp_sha=gh,pdf_sha=ph).items()),"first-delivery mismatch")
                        source="ai-pair"
                        # Operator-approved matching original PDF, never a corrected GP.
                        # Map is keyed by the immutable AI GP SHA and bound to archive job/part.
                        binding=original_map.get(gh)
                        if binding is not None:
                            require(binding["job"]==key and binding["part"]==part,"original PDF binding")
                            original=pathlib.Path(binding["pdf"]).absolute()
                            require(pdf_ok(original) and sha(original)==binding["sha256"],"original PDF integrity")
                            pdf=original;ph=binding["sha256"];source="user-original-pdf"

                        pair=hashlib.sha256((ph+gh).encode()).hexdigest()
                        if pair in seen:continue
                        seen.add(pair)
                        title=(root.findtext("./Score/Title") or "").strip()
                        require(title and title!="악보","title missing")
                        group=hashlib.sha256(re.sub(r"\W+","",title.casefold()).encode()).hexdigest()
                        result.append(dict(id=pair,job=key,model=model,group=group,title=title,part=part,kind=kind,
                                           pdf=str(pdf),gp=str(gp),pdf_sha=ph,gp_sha=gh,source=source))
                    except (ValueError, OSError, KeyError, TypeError, ET.ParseError, zipfile.BadZipFile, ZeroDivisionError):skipped+=1
        except (ValueError, OSError, KeyError, TypeError):skipped+=1
    return result, skipped

def choose(pairs,state,fingerprint=None):
    groups=state.get("holdout_groups",[])
    jobs={p["job"] for p in pairs if p["group"] in groups}
    pairs=[p for p in pairs if p["group"] not in groups and p["job"] not in jobs]
    old=state.get("sessions",[]); last=old[-1]["pair"] if old else None
    latest={}
    today=dt.datetime.now(KST).date()
    for s in old:
        if fingerprint is not None:
            try: age=(today-dt.datetime.strptime(s["slot"],"%Y-%m-%dT%H").date()).days
            except (ValueError,KeyError):continue
            if not 0<=age<7:continue
        if s["rounds"]:
            r=s["rounds"][-1]
            latest[s["pair"]["id"]]=(r["result"]["percent"],s["slot"],r.get("engine_hash"))
    eligible=[p for p in pairs if not last or (p["group"]!=last["group"] and p["job"]!=last["job"])]
    def rank(p):
        v,when,ver=latest.get(p["id"],(None,"",None))
        # Never compare an older engine's number as a current one; if no current
        # score exists, obtain an unmeasured baseline before revisiting historical scores.
        tier=0 if v is not None and (fingerprint is None or fingerprint==ver) else 1 if v is None else 2
        return (tier,v if v is not None else 101,when,p["id"])
    return min(eligible,key=rank) if eligible else None

def slot_check(slot,idle,now=None):
    now=now or dt.datetime.now(KST)
    expected=now.strftime("%Y-%m-%dT")+f"{now.hour//6*6:02d}"
    require(idle and slot==expected,"confirmed idle PC and current scheduled slot required")

def pc_ready():
    # Secondary Windows input guard. The scheduler must separately verify app/repair status.
    if os.name!='nt':return False
    import ctypes
    from ctypes import wintypes
    class LastInput(ctypes.Structure):
        _fields_=[('cbSize',wintypes.UINT),('dwTime',wintypes.DWORD)]
    info=LastInput();info.cbSize=ctypes.sizeof(info)
    if not ctypes.windll.user32.GetLastInputInfo(ctypes.byref(info)):return False
    elapsed=(ctypes.windll.kernel32.GetTickCount()-info.dwTime)&0xffffffff
    return elapsed>=300000

def engine_hash(root):
    return hashlib.sha256("".join(sha(root/f) for f in FILES).encode()).hexdigest()

def convert(pair,root,candidate):
    import pypdfium2 as pdfium
    t=time.monotonic()
    with tempfile.TemporaryDirectory(dir=candidate.parent) as td:
        pages=pathlib.Path(td); doc=pdfium.PdfDocument(pair["pdf"])
        try:
            require(0<len(doc)<=40,"PDF page limit")
            for i in range(len(doc)):
                page=doc[i]
                try:
                    w,h=page.get_size()
                    scale=min(2.0,2000/max(w,h))
                    bitmap=page.render(scale=scale)
                    try:bitmap.to_pil().save(pages/f"page-{i:04d}.png")
                    finally:bitmap.close()
                finally:page.close()
        finally:doc.close()
        proc=subprocess.run(["node",str(pathlib.Path(__file__).with_name("study4-engine.cjs")),str(root),str(pages),
                             str(candidate),pair["kind"]],check=True,capture_output=True,text=True,timeout=600)
        return json.loads(proc.stdout),round((time.monotonic()-t)*1000)

def recap(state,pairs,skipped,fingerprint=None):
    sessions=state["sessions"]; s=sessions[-1] if sessions else None; nxt=choose(pairs,state,fingerprint)
    next_info=None
    if nxt:
        next_info={k:nxt[k] for k in ("id","title","part")}
        prev=next((j["rounds"][-1] for j in reversed(sessions) if j["pair"]["id"]==nxt["id"] and j["rounds"]),None)
        next_info.update(latest_percent=None if not prev else prev["result"]["percent"],
                         latest_engine=None if not prev else prev.get("engine_hash"),
                         baseline_status="unmeasured" if not prev else "current" if fingerprint==prev.get("engine_hash") else "historical")
    return dict(target=TARGET,metric="AI GP reference agreement only; independent actual accuracy unmeasured",
                eligible=len(pairs),blocked=skipped,session=s, holdout=state.get("holdout_results",[]), next_score=next_info,points=[] if not s else
                [{"round":i+1,"percent":r["result"]["percent"]} for i,r in enumerate(s["rounds"])])

def run(args):
    archive=args.archive.absolute(); statefile=args.state.absolute(); root=args.root.absolute()
    require(not statefile.is_relative_to(root) and not statefile.is_relative_to(archive),"state must be outside repo and archive")
    statefile.parent.mkdir(parents=True,exist_ok=True)
    require(statefile.parent.resolve()==statefile.parent.absolute(),"private state path")
    lock=statefile.with_suffix(statefile.suffix+".lock")
    with lock.open("x"):pass
    try:
        state=read_json(statefile) if statefile.exists() else {"sessions":[]}
        pairs,skipped=catalog(archive,read_json(args.originals.absolute()) if args.originals else {},
                              read_json(args.approved_legacy.absolute()) if args.approved_legacy else {})
        if args.holdout:
            groups=read_json(args.holdout.absolute())
            require(isinstance(groups,list) and len(groups)==len(set(groups)) and all(re.fullmatch(r"[0-9a-f]{64}",g) for g in groups),"holdout group ids")
            require(not state.get("holdout_groups") or sorted(groups)==sorted(state["holdout_groups"]),"holdout set immutable")
            held_jobs={p["job"] for p in pairs if p["group"] in groups}
            require(not any(s["pair"]["group"] in groups or s["pair"]["job"] in held_jobs for s in state["sessions"]),"holdout overlaps study")
        else:groups=state.get("holdout_groups",[])
        if args.action=="catalog":
            return dict(eligible=len(pairs),blocked=skipped,pairs=[{k:p[k] for k in ("id","group","title","part","source","job")} for p in pairs])

        if args.action=="brief":return recap(state,pairs,skipped,engine_hash(root))
        slot_check(args.slot,args.pc_idle)
        if groups and not state.get("holdout_groups"):
            fixed=[min((p for p in pairs if p["group"]==g),key=lambda p:p["id"],default=None) for g in sorted(groups)]
            require(all(fixed) and len({p["job"] for p in fixed})==len(fixed),"holdout missing or overlapping")
            state["holdout_groups"]=groups
            state["holdout_pairs"]=[p["id"] for p in fixed]
            save(statefile,state)
        if args.action=="holdout":
            # Fixed unseen source groups, one aggregate measurement per slot/engine.
            eligible=[p for p in pairs if p["id"] in state.get("holdout_pairs",[])]
            require(eligible and {p["group"] for p in eligible}==set(groups),"fixed holdout incomplete")
            prior=state.setdefault("holdout_results",[])
            fingerprint=engine_hash(root)
            require(not any(r["slot"]==args.slot and r["engine_hash"]==fingerprint for r in prior),"already evaluated")
            # One pair per group; different formats of the same score are not independent.
            vals=[]; used_jobs=set()
            with tempfile.TemporaryDirectory(dir=statefile.parent) as tmp:
                for g in sorted(groups):
                    pair=min((p for p in eligible if p["group"]==g),key=lambda p:p["id"])
                    require(pair["job"] not in used_jobs,"holdout source overlap")
                    used_jobs.add(pair["job"])
                    out=pathlib.Path(tmp)/f"{pair['id']}.gp"
                    info,ms=convert(pair,root,out)
                    result=comparison(pathlib.Path(pair["gp"]),out)
                    require(engine_hash(root)==fingerprint and sha(pathlib.Path(pair["pdf"]))==pair["pdf_sha"] and sha(pathlib.Path(pair["gp"]))==pair["gp_sha"],"holdout inputs changed")
                    require(result["percent"] is not None,"holdout incompatible tuning")
                    vals.append((result,ms,pair["source"]))
            for source in sorted({v[2] for v in vals}):
                subset=[v for v in vals if v[2]==source]
                m=sum(v[0]["M"] for v in subset);d=sum(v[0]["denominator"] for v in subset)
                prior.append(dict(slot=args.slot,engine_hash=fingerprint,source=source,samples=len(subset),
                                  M=m,denominator=d,percent=100*m/d,processing_ms=sum(v[1] for v in subset),
                                  metric="unseen AI-reference agreement, not independent truth accuracy"))
            save(statefile,state);return recap(state,pairs,skipped,engine_hash(root))
        sessions=state["sessions"]
        s=sessions[-1] if sessions and sessions[-1]["slot"]==args.slot else None
        if args.action=="begin":
            if not s:
                pair=choose(pairs,state,engine_hash(root)); require(pair,"no different eligible score")
                s={"slot":args.slot,"pair":pair,"rounds":[]};sessions.append(s);save(statefile,state)
        else:
            require(s is not None,"begin current slot first")
            pair=s["pair"]; require(any(p["id"]==pair["id"] for p in pairs),"source pair changed or unavailable")
            require(sha(pathlib.Path(pair["pdf"]))==pair["pdf_sha"] and sha(pathlib.Path(pair["gp"]))==pair["gp_sha"],"source changed")
            rounds=s["rounds"]
            fingerprint=engine_hash(root)
            if args.action=="publish":
                from study4_exchange import Exchange
                return Exchange().publish(s)
            if args.action=="review":
                require(rounds and "review" not in rounds[-1] and args.feedback,"one teacher review per measured round")
                review=read_json(args.feedback.absolute())
                for k in ("issue","rule","evidence","regression"):
                    require(isinstance(review.get(k),str) and review[k].strip(), "teacher review incomplete")
                require(review.get("round")==len(rounds) and review.get("candidate_sha")==rounds[-1]["candidate_sha"],"review not bound to result")
                require(review.get("decision") in ("change","stop"),"review decision")
                require(review.get("decision")!="change" or (review.get("regression_passed") is True and fingerprint!=rounds[-1]["engine_hash"]),"verified general engine change required")
                rounds[-1]["review"]={**review,"next_engine_hash":fingerprint}
                save(statefile,state)
            elif args.action=="round":
                require(len(rounds)<LIMIT and (not rounds or rounds[-1]["result"]["percent"]!=100),"round limit/complete")
                if rounds:
                    prev=rounds[-1]; review=prev.get("review") or {}
                    require(review.get("decision")=="change" and review.get("next_engine_hash")==fingerprint
                            and fingerprint not in {r["engine_hash"] for r in rounds},"teacher-reviewed new engine required; no identical retry")
                outdir=statefile.parent/"candidates"/args.slot.replace(":","-")
                outdir.mkdir(parents=True,exist_ok=True);require(outdir.resolve()==outdir.absolute(),"candidate path")
                candidate=outdir/f"{pair['id']}-{len(rounds)+1}.gp"
                require(not candidate.exists(),"candidate already exists; inspect interrupted round, do not overwrite")
                info,ms=convert(pair,root,candidate)
                require(engine_hash(root)==fingerprint,"engine changed mid-run")
                require(sha(pathlib.Path(pair["pdf"]))==pair["pdf_sha"] and sha(pathlib.Path(pair["gp"]))==pair["gp_sha"],"source changed mid-run")
                result=comparison(pathlib.Path(pair["gp"]),candidate)
                rounds.append(dict(engine_hash=fingerprint,engine=info,processing_ms=ms,candidate=str(candidate),
                                   candidate_sha=sha(candidate),result=result));save(statefile,state)
        return recap(state,pairs,skipped,engine_hash(root))
    finally: lock.unlink(missing_ok=True)

if __name__=="__main__":
    p=argparse.ArgumentParser(__doc__);p.add_argument("action",choices=("catalog","begin","round","review","brief","holdout","publish"))
    for name in ("archive","state","root"):p.add_argument("--"+name,type=pathlib.Path,required=True)
    p.add_argument("--approved-legacy",type=pathlib.Path);p.add_argument("--originals",type=pathlib.Path);p.add_argument("--holdout",type=pathlib.Path);p.add_argument("--slot");p.add_argument("--pc-idle",action="store_true");p.add_argument("--feedback",type=pathlib.Path)
    args=p.parse_args()
    try:
        if args.action not in ("brief","catalog"):
            require(pc_ready(),"Windows idle check unavailable or recent input")
        print(json.dumps(run(args),ensure_ascii=False,indent=2))
    except Exception as e: raise SystemExit("study4 blocked: "+str(e))
