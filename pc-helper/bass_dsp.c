// FLOW 8 mono DSP, 48 kHz. Build with build-pedal.ps1. No allocation or I/O in the audio loop.
#include <math.h>
#include <stdint.h>
#include <string.h>
#define API __declspec(dllexport)
#define TAU 6.283185307179586
enum { COMP,RATIO,THRESH,OD,DRIVE,DIST,GAIN,TONE,BLEND,CHORUS,DEPTH,SPEED,VERB,MIX,DECAY,LEVEL,GATE,FLOOR,RELEASE,HUM,CMIX,DELAY,WAH,WAHAUTO,WAHRATE,WAHSENSE,WAHQ,WAHMIX,BOOST,LIMIT,CEILING,RECOVERY,N };
typedef struct {
    double z1,z2;
} Filter;
typedef struct {
    float mask[8192]; double post[N], notchMix[2], p[N], low, prev, lp[4], cab, env, gate, peak, phase, dc;
    Filter notch[2][2];
    double wahPhase, wahBand, wahLow, limitGain;
    unsigned pos, hold, ready;
    float chorus[4096], room[4][2593];
} Board;
API int fx_size(void){return sizeof(Board);}
API int fx_params(void){return N;}
static double saturate(double x){return x/sqrt(1+x*x);}
static double notch(double x, Filter *f, double cosw){
    const double a=.99984;
    double y=a*x+f->z1;
    f->z1=2*a*cosw*(y-x)+f->z2;
    f->z2=a*x-a*a*y;
    return y;
}
API void fx_pre(Board *b, const float *in, float *out, int n, const double *target, float *meter){

    double *p=b->p;
    if(!b->ready){memcpy(p,target,sizeof b->p);memcpy(b->post,target,sizeof b->post);b->post[LEVEL]=0;b->limitGain=1;b->ready=1;}
    double threshold=pow(10,(-48+48*target[THRESH])/20);
    double floor=pow(10,(-90+60*target[FLOOR])/20);
    double release=1/(48*(60+540*target[RELEASE]));
    const double c1[]={cos(TAU*50/48000),cos(TAU*60/48000)};
    const double c2[]={cos(TAU*100/48000),cos(TAU*120/48000)};
    double im=0,detector=0;
    for(int i=0;i<n;i++){
        // Smooth pedal switching and controls. Never restart filters on a parameter change.
        for(int j=0;j<N;j++){
            double delta=target[j]-p[j];
            p[j]+=fabs(delta)<.000001?delta:delta*.006;
        }

        double x=isfinite(in[i])?in[i]:0;
        if(fabs(x)>im)im=fabs(x);
        b->dc+=.00131*(x-b->dc);
        double hp=x-b->dc;
        double filtered=x+p[GATE]*(hp-x);
        for(int k=0;k<2;k++){
            double clean=notch(notch(hp,&b->notch[k][0],c1[k]),&b->notch[k][1],c2[k]);
            int on=target[HUM]>0 && ((target[HUM]>.75)==k);
            b->notchMix[k]+=(on-b->notchMix[k])*.003;
            filtered+=b->notchMix[k]*(clean-x-p[GATE]*(hp-x));
        }
        x=filtered;
        double a=fabs(x);
        if(a>detector)detector=a;
        b->peak=fmax(a,b->peak*.998);
        if(b->peak>=floor)b->hold=4800;
        else if(b->hold)b->hold--;
        // The hold bridges zero crossings. A weaker steady signal must never
        // latch the gate. Release is the complete fade time, not a time constant.
        if(b->hold)b->gate+=(1-b->gate)*.06;
        else b->gate=fmax(0,b->gate-release);
        b->env+=(fabs(x)-b->env)*(fabs(x)>b->env?.00692:.0001894);
        if(p[COMP] && b->env>threshold)
            x*=1+p[COMP]*(pow(b->env/threshold,1/(1+11*p[RATIO])-1)-1);
        // Resonant TPT state-variable filter before either drive engine.
        if(p[WAH]>0){
            b->wahPhase+=(.25+4.75*p[WAHRATE])/48000;
            if(b->wahPhase>=1)b->wahPhase-=1;
            double sweep=.5-.5*cos(TAU*b->wahPhase);
            double follow=b->env*(2+98*p[WAHSENSE]*p[WAHSENSE]);
            sweep+=p[WAHAUTO]*(fmin(1,follow)-sweep);
            double g=tan((TAU/96000)*180*pow(12,sweep));
            double k=1/(.8+4*p[WAHQ]);
            double band=(b->wahBand+g*(x-b->wahLow))/(1+g*(g+k));
            double low=b->wahLow+g*band;
            b->wahBand=2*band-b->wahBand;
            b->wahLow=2*low-b->wahLow;
            x+=p[WAH]*p[WAHMIX]*(1.6*k*band-x);
        }else{
            b->wahLow=b->wahBand=b->wahPhase=0;
        }
        double envelope=b->gate*b->gate*(3-2*b->gate);
        b->mask[i]=(float)(1-p[GATE]*(1-envelope));
        out[i]=(float)x;
    }
    meter[0]=(float)im;meter[2]=(float)b->gate;meter[3]=(float)detector;
}
// The selected processor runs once between compression and the shared gate.
API void fx_post(Board *b, const float *in, float *out, int n, const double *target, float *meter){
    static const unsigned delays[]={1423,1789,2131,2593};
    double *p=b->post,om=0;
    const double ceiling=target[LIMIT]>.5?pow(10,(-18+17*target[CEILING])/20):.99;
    const double recovery=1-exp(-1/(48*(30+470*target[RECOVERY])));
    for(int i=0;i<n;i++){
        for(int j=0;j<N;j++){
            double delta=target[j]-p[j];
            p[j]+=fabs(delta)<.000001?delta:delta*.006;
        }
        if(b->pos<128)p[LEVEL]=target[LEVEL]*(b->pos+1)/128;
        double x=isfinite(in[i])?in[i]:0;
        // Protect the bass fundamental. One shared drive budget, not cascaded gains.
        b->low+=.01042*(x-b->low);
        double high=x-b->low, d=p[DIST], o=p[OD];
        double power=1-(1-o*p[DRIVE])*(1-d*p[GAIN]);
        double k=1+(14+19*d)*power*power;
        double blend=p[BLEND]*(o+d-o*d);
        // Four interpolated samples; two soft curves and a 4-pole anti-alias filter.
        for(int j=1;j<=4;j++){
            double y=(b->prev+(high-b->prev)*(.25*j))*k;
            double soft=saturate(y);
            y=soft+d*(y/sqrt(sqrt(1+y*y*y*y))-soft);
            for(int m=0;m<4;m++){b->lp[m]+=.407*(y-b->lp[m]);y=b->lp[m];}
        }
        b->prev=high;
        b->cab+=(.20+.53*p[TONE])*(b->lp[3]-b->cab);
        x+=blend*(b->low+b->cab/sqrt(1+.16*(k-1))-x);
        // Detect on input, attenuate after distortion, let the space decay naturally.
        x*=b->mask[i];
        unsigned pos=b->pos++;
        b->chorus[pos%4096]=(float)(x*p[CHORUS]);
        double center=48*(6+30*p[DELAY]);
        double delay=center+fmin(center*.8,480)*p[DEPTH]*sin(b->phase);
        b->phase+=TAU*(.15+2.85*p[SPEED])/48000;
        if(b->phase>=TAU)b->phase-=TAU;
        unsigned at=pos-(unsigned)delay;
        double wet=b->chorus[at%4096]+(delay-(int)delay)*(b->chorus[(at-1)%4096]-b->chorus[at%4096]);
        x+=(wet-x)*(p[CMIX]*p[CHORUS]);
        wet=0;
        for(int m=0;m<4;m++){
            float *r=&b->room[m][pos%delays[m]];
            wet+=*r*.25;
            *r=(float)(p[VERB]*(.33*x+(.25+.59*p[DECAY])*(*r)));
        }
        // Parallel reverb send. Even at maximum the post-drive attack is intact.
        x+=wet*p[MIX]*p[VERB];
        // Sample peak limiter, instantaneous attack and exponential recovery.
        x*=p[LEVEL]*exp(1.3815510557964275*p[BOOST]);
        double required=fabs(x)>ceiling?ceiling/fabs(x):1;
        b->limitGain=fmin(required,b->limitGain+(1-b->limitGain)*recovery);
        x*=b->limitGain;
        if(fabs(x)>om)om=fabs(x);
        out[2*i]=out[2*i+1]=(float)x;
    }
    meter[1]=(float)om;
}
