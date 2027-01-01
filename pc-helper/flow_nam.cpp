#include "get_dsp.h"
#include <filesystem>
#include <cmath>
#define API extern "C" __declspec(dllexport)
API nam::DSP* model_create(const wchar_t *path){
 try {
    auto dsp=nam::get_dsp(std::filesystem::path(path));
    if(!dsp||dsp->NumInputChannels()!=1||dsp->NumOutputChannels()!=1)return nullptr;
    double rate=dsp->GetExpectedSampleRate();
    if(rate>0 && std::abs(rate-48000.)>.1)return nullptr;
    dsp->Reset(48000.,8192);
    return dsp.release();
 } catch(...){return nullptr;}
}
API int model_process(nam::DSP* model,float* x,float* y,int n){
 if(!model||n<1||n>8192)return 0;
 try{model->process(&x,&y,n);return 1;}catch(...){return 0;}
}
API void model_free(nam::DSP* p){delete p;}
