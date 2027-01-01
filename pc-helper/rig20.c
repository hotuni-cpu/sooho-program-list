// FLOW 8 mono insert, 48 kHz. No allocation, locks or device I/O in the audio callback.
#include <math.h>
#include <stdint.h>
#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API
#endif
#define SR 48000
#define TAU 6.283185307179586
#define R 96000
#define CAP (SR*60)
typedef struct {
 double m[80],phase[24],volume,period,coef[13][5];
 int pos,since,last,neg,len,head,mode,serial;
 int valid[11];
 float buf[11][R],loop[CAP];
} State;
API int rig_three(void){return 1;}
API int rig_size(void){return sizeof(State);}
static double db(double x){return exp(.11512925464970229*x);}
static double low(double *m,double x,double a){return *m+=a*(x-*m);}
static double tone(double *m,double x,double k){return low(m,x,1-exp(-TAU*400*pow(40,k)/SR));}
static double osc(State *s,int i,double hz){
 double t=s->phase[i]+hz/SR;
 return sin(TAU*(s->phase[i]=t-floor(t)));
}
static double tap(State *s,int k,double n){
 if(n>=s->valid[k])return 0;
 double u=s->pos+R-n;
 int i=(int)u,j=i%R;
 return s->buf[k][j]+(u-i)*(s->buf[k][(j+1)%R]-s->buf[k][j]);
}
static double delay(State *s,int k,double x,double n,double f){
 double y=tap(s,k,n*SR);
 s->buf[k][s->pos]=x+y*f;
 if(s->valid[k]<R)s->valid[k]++;
 return y;
}
static double shift(State *s,int k,double x,double semi){
 if(!semi)return x;
 double a=s->phase[k]+(1-exp2(semi/12))/s->period;
 a-=floor(a);s->phase[k]=a;
 double b=a<.5?a+.5:a-.5,w=.5-.5*cos(TAU*a);
 return w*tap(s,0,48+a*s->period)+(1-w)*tap(s,0,48+b*s->period);
}
static void coeff(double *c,double hz,double g,double q,int notch){
 double a=db(g/2),w=TAU*hz/SR,t=sin(w)/(2*q),z=1+t/a;
 c[0]=(notch?1:1+t*a)/z;c[4]=c[1]=-2*cos(w)/z;c[2]=(notch?1:1-t*a)/z;c[3]=(1-t/a)/z;
}
// Second-order Butterworth. Low cut is high-pass.
static void cut(double *c,double hz,int hp){
 double w=TAU*hz/SR,a=sin(w)*.7071067811865476,k=cos(w),z=1+a;
 c[0]=(1+(hp?k:-k))/(2*z);c[1]=(hp?-2:2)*c[0];c[2]=c[0];c[3]=(1-a)/z;c[4]=-2*k/z;
}
static double bi(double *m,double *c,double x){
 double y=c[0]*x+m[0];m[0]=c[1]*x-c[4]*y+m[1];m[1]=c[2]*x-c[3]*y;return y;
}
static double shape(double *m,double x,const double *p){
 double b=low(m,x,.02584),t=x-low(m+1,x,.2696);
 return b*db(24*p[0]-12)+(x-b-t)*db(24*p[1]-12)+t*db(24*p[2]-12);
}
static double reson(double *m,double x,double hz,double q){
 double g=tan(3.141592653589793*hz/SR),v=(m[0]+g*(x-m[1]))/(1+g*(g+q)),l=m[1]+g*v;
 m[0]=2*v-m[0];m[1]=2*l-m[1];return v;
}
static double decay(double k){return exp(-1/(SR*(.01+.99*k)));}
static double gate(double *m,double x,const double *p){
 *m=fabs(x)>db(-90+75*p[1])?fmin(1,*m+.01):*m*decay(p[2]);return x* *m;
}
static double limit(double *m,double x,double cap,double rel){
 *m=fmax(fabs(x),*m*decay(rel));return x*fmin(1,db(-12+12*cap)/(*m+1e-12));
}
// 23 x 8 normalized controls, 65 transfer points, 10 EQ gains, special switches.
API void rig_process(State *s,const float *in,float *out,int count,const double *v,float *meter){
 const double (*f)[8]=(const double (*)[8])v,*curve=v+184,*eq=v+249,*z=v+259,*p;
 double *m=s->m;
 const double *bands=v+268;
 double rel[3],atk[3],aLo=0,aHi=0;
 if(v[267]&&f[0][0]){
  double l=tan(TAU*.5*v[478]/SR),h=tan(TAU*.5*v[479]/SR);
  aLo=l/(1+l);aHi=h/(1+h);
  for(int i=0;i<3;i++){
   const double *b=bands+70*i;
   rel[i]=decay(b[1]);
   atk[i]=1-exp(-1/(SR*(.0001+.05*b[0])));
  }
  if(!m[78]){for(int i=0;i<8;i++)m[66+i]=0;m[69]=m[71]=m[73]=1;m[78]=1;}
 }else m[78]=0;
 if(s->period==0)s->period=2496;
 for(int k=0;k<2;k++){
  if(f[6][0]&&f[6][1+k])cut(s->coef[11+k],f[6][1+k],!k);
  else m[60+2*k]=m[61+2*k]=0;
 }
 if(f[6][0])for(int i=0;i<10;i++)coeff(s->coef[i],31.25*(1<<i),eq[i],1.4,0);
 if(f[22][0]&&z[4])coeff(s->coef[10],z[4],0,18,1);
 if(!f[19][0])s->mode=s->len?3:0;
 if(s->serial!=(int)z[6]){
  s->serial=(int)z[6];
  if(z[7]==3){s->len=s->head=s->mode=0;}
  if(z[7]==2){s->head=0;s->mode=s->len?3:0;}
  if(z[7]==1&&f[19][0])s->mode=s->mode==0?1:s->mode==2?4:s->len?2:1;
 }
 for(int i=0;i<7;i++)meter[i]=0;
 for(int j=0;j<count;j++){
  double x=isfinite(in[j])?in[j]:0,y,a,b;
  meter[0]=fmax(meter[0],fabs(x));meter[3]=meter[0];
  if((p=f[22])[0]){if(z[4])x=bi(m+20,s->coef[10],x);x=gate(m+22,x,p);}
  double dry=x;
  meter[4]=fmax(meter[4],fabs(x));
  if(f[0][0]&&v[267]){
   // Complementary bands sum to the input at unity without a delay line.
   double lo=m[66]+aLo*(x-m[66]),lm=m[67]+aHi*(x-m[67]);
   m[66]=2*lo-m[66];m[67]=2*lm-m[67];
   double part[3]={lo,lm-lo,x-lm};
   x=0;
   for(int k=0;k<3;k++){
    const double *b=bands+70*k,*curve3=b+5;
    double *u=m+68+2*k,sample=part[k];
    u[0]=fmax(fabs(sample),u[0]*rel[k]);
    double q=fmax(0,fmin(64,(1+log10(u[0]+1e-10)/3)*64));
    int i=q>=64?63:(int)q;
    double t=curve3[i]+(curve3[i+1]-curve3[i])*(q-i);
    double g=t<=0?0:db(fmin(24,60*(t-q/64)+24*b[2]-12));
    double mix=1+(low(u+1,g,atk[k])-1)*b[3];
    meter[6]=fmax(meter[6],-20*log10(mix+1e-9));
    sample*=mix;
    if(b[4]<0){double cap=db(b[4]);sample=fmax(-cap,fmin(cap,sample));}
    x+=sample;
   }
  }else if((p=f[0])[0]){
   a=m[23]=fmax(fabs(x),m[23]*decay(p[4]));
   b=fmax(0,fmin(64,(1+log10(a+1e-10)/3)*64));
   int i=b>=64?63:(int)b;
   double target=curve[i]+(curve[i+1]-curve[i])*(b-i);
   double gain=target<=0?0:db(fmin(24,60*(target-b/64)+24*p[6]-12));
   meter[6]=fmax(meter[6],-20*log10(gain+1e-9));
   y=x*low(m+24,gain,1-exp(-1/(SR*(.0001+.05*p[3]))));x+=(y-x)*p[7];
   if(z[0]<0){a=db(z[0]);x=fmax(-a,fmin(a,x));}
  }
  meter[5]=fmax(meter[5],fabs(x));
  if((p=f[5])[0]){
   if(s->since<SR)s->since++;
   if(x<-.002)s->neg=1;
   if(s->neg&&x>=0){
    int n=s->since;
    if(n>32&&n<1920&&fabs((double)n-s->last)<n*.03){
     // Half a window must span whole cycles so the two taps reinforce.
     double cycle=n+s->m[65]-(s->m[64]<0?x/(x-s->m[64]):0);
     double period=2*cycle*fmax(1,round(1248./cycle));
     s->period=period;
    }
    s->m[65]=s->m[64]<0?x/(x-s->m[64]):0;
    s->last=n;s->since=s->neg=0;
   }
   s->m[64]=x;s->buf[0][s->pos]=x;if(s->valid[0]<R)s->valid[0]++;
   x=p[1]*shift(s,5,x,z[1])+p[2]*shift(s,6,x,-12)+p[3]*shift(s,7,x,12);
  }else {s->valid[0]=0;s->since=s->neg=s->last=0;}
  if((p=f[18])[0]){
   a=fmax(-1,fmin(1,15*x));y=(1-p[1])*a+p[1]*fmax(-1,fmin(1,10*a));
   x+=(.32*reson(m+25,y,80*pow(80,p[2]),1.5-1.38*p[3])-x)*p[4];
  }
  if((p=f[4])[0]){
   a=m[27]=fmax(fabs(x),m[27]*exp(-1/(SR*(.015+.65*p[3]))));
   b=z[2]?.5+.5*osc(s,4,.1+p[4]*8):fmin(1,a*(1+30*p[1]));
   x+=(.65*reson(m+28,x,160*pow(16,b),1.3-1.18*p[2])-x)*p[5];
  }else m[27]=m[28]=m[29]=0;
  if((p=f[13])[0])x=shape(m+30,tanh(x*(1+9*p[1])),p+2)*2*p[5];
  if((p=f[1])[0])x+=(.6*tone(m+32,tanh(x*(1+35*p[1])),p[2])-x)*p[3];
  if((p=f[2])[0])x=shape(m+34,tone(m+33,fmax(-1,fmin(1,x*(1+120*p[1]))),p[2]),p+4)*p[3];
  if((p=f[12])[0])x=tone(m+36,tanh((x+.25*x*x)*(3+250*p[1])),p[3])*p[2];
  if((p=f[7])[0])x=gate(m+37,x,p);
  if(f[6][0])for(int i=0;i<10;i++)x=bi(m+2*i,s->coef[i],x);
  if(f[6][0])for(int k=0;k<2;k++)if(f[6][1+k])x=bi(m+60+2*k,s->coef[11+k],x);
  if(f[9][0])x*=db(12*f[9][1]);
  if((p=f[14])[0]){
   a=tan(3.14159265*150*pow(16,.5+.5*osc(s,14,.05+5*p[1]))/SR);
   a=(1-a)/(1+a);y=x;
   for(int i=38;i<44;i++){b=m[i]-a*y;m[i]=y+a*b;y=b;}
   x+=(y-x)*.5*p[2];
  }
  if((p=f[15])[0])x+=(delay(s,1,x,.0006+.004*p[2]*(1+osc(s,15,.05+5*p[1])),.88*p[3])-x)*p[4];else s->valid[1]=0;
  if((p=f[3])[0])x+=(delay(s,2,x,.009+.03*p[3]+.006*p[1]*osc(s,3,.05+5*p[2]),0)-x)*p[4];else s->valid[2]=0;
  if((p=f[16])[0])x*=1-p[2]*(.5+.5*osc(s,16,.3+12*p[1]));
  if((p=f[17])[0])x=delay(s,3,x,.006+.005*p[2]*osc(s,17,.25+9*p[1]),0);else s->valid[3]=0;
  if((p=f[11])[0])x+=(delay(s,4,x,.02+1.48*p[1],.93*p[2])-x)*p[3];else s->valid[4]=0;
  if((p=f[10])[0]){
   y=0;for(int i=5;i<=10;i++)y+=delay(s,i,x,.021+.00043*i*i,.35+.61*p[1]);
   x+=(tone(m+44,y/7,p[2])-x)*p[3];
  }else for(int i=5;i<=10;i++)s->valid[i]=0;
  if((p=f[19])[0]){
   if(s->mode==1){s->loop[s->len++]=x;if(s->len==CAP)s->mode=2;}
   else if((s->mode==2||s->mode==4)&&s->len){
    y=s->loop[s->head];if(s->mode==4)s->loop[s->head]=tanh(y+x);
    x+=y*p[1]*2;s->head=(s->head+1)%s->len;
   }
  }
  if((p=f[20])[0])x=tone(m+45,dry*p[1]+x*p[2],p[3])*2*p[4]*db(12*p[5]);
  if((p=f[21])[0])x*=2*p[1]*db(12*p[2]);
  x*=low(&s->volume,z[5],.002);
  if((p=f[8])[0])x=limit(m+46,x*db(24*p[1]-12+18*(1-p[2])),p[3],p[4]);
  if(f[20][0]&&z[3])x=limit(m+47,x,f[20][6],f[20][7]);
  x=fmin(.98,fmax(-.98,x));s->pos=(s->pos+1)%R;
  out[2*j]=out[2*j+1]=(float)x;meter[1]=fmax(meter[1],fabs(x));
 }
 meter[7]=s->mode;meter[8]=s->len;
}
