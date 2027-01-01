"""Native FLOW 8 insert. Reuse the installed helper's ASIO stream and recording."""
import ctypes as ct
import math
from pathlib import Path

def extend(base):
    def bound(x,lo,hi):
        if not isinstance(x,(int,float)) or not math.isfinite(x):
            raise ValueError('Invalid control')
        return max(lo,min(hi,x))

    class Board(base):
        rig=None
        loop_event=(0,0)

        def prepare(self,values,root=None):
            if 'rig20' not in values:
                return super().prepare(values,root)
            self.dll=ct.CDLL(str(Path(__file__).with_name('rig20.dll')))
            if self.dll.rig_three()!=1: raise RuntimeError("Update rig20.dll")
            self.dll.rig_process.restype=None
            self.dll.rig_process.argtypes=[ct.c_void_p]*3+[ct.c_int,ct.c_void_p,ct.c_void_p]
            self.rig=ct.create_string_buffer(self.dll.rig_size())
            self.meter=(ct.c_float*9)()
            self.update(values)

        def update(self,values):
            if self.rig is None:
                return super().update(values)
            rows,curve,eq,limit,pitch,repeat,auto,hum,volume=values['rig20']
            if len(rows)!=23 or len(curve)!=65 or len(eq)!=10:
                raise ValueError('Invalid pedalboard')
            data=[]
            for row in rows:
                if not 1<=len(row)<=8:
                    raise ValueError('Invalid row')
                data.append(int(row[0]==1))
                data.extend(bound(x,0,100)/100 for x in row[1:])
                data.extend([0.]*(8-len(row)))
            lo,hi=values.get('eqCuts',[0,0])
            data[49]=bound(lo,20,500) if lo else 0
            data[50]=bound(hi,1000,20000) if hi else 0
            data.extend(bound(x,0,10000)/10000 for x in curve)
            data.extend(bound(x,-24,24) for x in eq)
            if 'loopCmd' in values:
                seq,cmd=values['loopCmd']
                self.loop_event=(bound(seq,1,100000000),{'rec':1,'stop':2,'clear':3}[cmd])
            data.extend([bound(limit or 0,-60,0),bound(pitch,-12,12),int(bool(repeat)),
                         int(bool(auto)),hum if hum in (50,60) else 0,bound(volume,0,300)/100,*self.loop_event])
            bands=values.get('comp3') or []
            if len(bands) not in (0,3): raise ValueError('Expected three bands')
            data.append(int(bool(bands)))
            for band in bands:
                if len(band)!=70: raise ValueError('Invalid band')
                data.extend(bound(x,0,1) for x in band[:4])
                data.append(bound(band[4],-60,0))
                data.extend(bound(x,0,10000)/10000 for x in band[5:])
            if bands:
                data[0]=1
                a,b=values.get('crossHz',[150,2000])
                a=bound(a,20,10000)
                data.extend([a,bound(b,a+1,20000)])
            self.controls=(ct.c_double*480)(*data)

        def render(self,indata,out,frames):
            if self.rig is None:
                return super().render(indata,out,frames)
            self.dll.rig_process(self.rig,indata.ctypes.data,out.ctypes.data,frames,self.controls,self.meter)

        def report(self):
            result=super().report()
            if self.rig is not None:
                def db(x): return 20*math.log10(max(1e-6,x))
                result.update(comp3=True,monitorMax=300,eqCuts=True,eqMax=24,rig20=True,compIn=db(self.meter[4]),compOut=db(self.meter[5]),gr=self.meter[6],
                              mode=('idle','record','play','stop','dub')[int(self.meter[7])],len=self.meter[8]/48000)
            return result
    return Board
