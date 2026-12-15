#define _WIN32_WINNT 0x0A00
#define COBJMACROS
#include <windows.h>
#include <tlhelp32.h>
#include <initguid.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include "music_meter.h"

// The MSVC SDK declares these IIDs as externs even with initguid.h.
// Keep private constants matching the Windows Media Audio interfaces.
static const IID pet_iid_IActivateAudioInterfaceCompletionHandler = {
    0x41d949ab,0x9862,0x444a,{0x80,0xf6,0xc2,0x61,0x33,0x4d,0xa5,0xeb}
};
static const IID pet_iid_IAudioClient = {
    0x1cb9ad4c,0xdbfa,0x4c32,{0xb1,0x78,0xc2,0xf5,0x68,0xa7,0x03,0xb2}
};
static const IID pet_iid_IAudioCaptureClient = {
    0xc8adbd64,0xe71e,0x48a0,{0xa4,0xde,0x18,0x5c,0x39,0x5c,0xd3,0x17}
};

// Process-tree loopback only. Never substitute the default output endpoint.
// Older SDKs lack audioclientactivationparams.h. Its process variant has
// three 32-bit fields: activation type, PID and process-tree inclusion mode.
typedef struct { DWORD type,pid,mode; } ProcessActivation;
static DWORD player_pid(int player) {
    static const wchar_t *names[]={L"",L"AppleMusic.exe",L"Spotify.exe",L"cloudmusic.exe",
        L"QQMusic.exe",L"Microsoft.Media.Player.exe",L"foobar2000.exe",L"MusicBee.exe"};
    if(player<1 || player>7) return 0;
    HANDLE snapshot=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
    if(snapshot==INVALID_HANDLE_VALUE) return 0;
    PROCESSENTRY32W entry={0};
    entry.dwSize=sizeof entry;
    DWORD pid=0,parent=0;
    for(BOOL ok=Process32FirstW(snapshot,&entry);ok;ok=Process32NextW(snapshot,&entry)){
        if(!_wcsicmp(entry.szExeFile,names[player]) ||
            (player==5 && !_wcsicmp(entry.szExeFile,L"Music.UI.exe"))){
            if(!pid || entry.th32ProcessID==parent) {
                pid=entry.th32ProcessID;
                parent=entry.th32ParentProcessID;
            }
        }
    }
    CloseHandle(snapshot);
    return pid;
}
typedef IActivateAudioInterfaceCompletionHandler Handler;
typedef struct {
    Handler iface;
    LONG refs;
    HANDLE done;
    ProcessActivation params;
    PROPVARIANT value;
} Activation;
static ULONG STDMETHODCALLTYPE retain(Handler *self){return InterlockedIncrement(&((Activation*)self)->refs);}
static ULONG STDMETHODCALLTYPE release(Handler *self){
    Activation *a=(Activation*)self;
    ULONG n=InterlockedDecrement(&a->refs);
    if(!n){CloseHandle(a->done);free(a);}
    return n;
}
static HRESULT STDMETHODCALLTYPE query(Handler *self,REFIID iid,void **out){
    *out=NULL;
    if(!IsEqualIID(iid,&IID_IUnknown) && !IsEqualIID(iid,&IID_IAgileObject) &&
       !IsEqualIID(iid,&pet_iid_IActivateAudioInterfaceCompletionHandler)) return E_NOINTERFACE;
    retain(self);*out=self;return S_OK;
}
static HRESULT STDMETHODCALLTYPE complete(Handler *self,IActivateAudioInterfaceAsyncOperation *op){
    (void)op;
    SetEvent(((Activation*)self)->done);
    return S_OK;
}
static IActivateAudioInterfaceCompletionHandlerVtbl callbacks={query,retain,release,complete};
static DWORD pid;
static BOOL initialized;
static IAudioClient *client;
static IAudioCaptureClient *stream;
void pet_meter_close(void){
    if(client) IAudioClient_Stop(client);
    if(stream) IAudioCaptureClient_Release(stream);
    if(client) IAudioClient_Release(client);
    stream=NULL;client=NULL;pid=0;
    if(initialized) CoUninitialize();
    initialized=FALSE;
    PUBLISH(0);
}
int pet_meter_open(int player){
    pid=player_pid(player);
    if(!pid || FAILED(CoInitializeEx(NULL,COINIT_MULTITHREADED)))return 0;
    initialized=TRUE;
    Activation *a=calloc(1,sizeof *a);
    if(!a)return 0;
    a->iface.lpVtbl=&callbacks;a->refs=1;
    a->done=CreateEventW(NULL,TRUE,FALSE,NULL);
    if(!a->done){free(a);return 0;}
    a->params.type=1;a->params.pid=pid;
    a->value.vt=VT_BLOB;
    a->value.blob.cbSize=sizeof a->params;
    a->value.blob.pBlobData=(BYTE*)&a->params;
    IActivateAudioInterfaceAsyncOperation *op=NULL;
    HRESULT status=E_FAIL;
    IUnknown *result=NULL;
    if(SUCCEEDED(ActivateAudioInterfaceAsync(L"VAD\\Process_Loopback",&pet_iid_IAudioClient,
            &a->value,&a->iface,&op))){
        if(WaitForSingleObject(a->done,1500)==WAIT_OBJECT_0 &&
           SUCCEEDED(IActivateAudioInterfaceAsyncOperation_GetActivateResult(op,&status,&result)) &&
           SUCCEEDED(status) && result)
            IUnknown_QueryInterface(result,&pet_iid_IAudioClient,(void**)&client);
        if(result)IUnknown_Release(result);
        IActivateAudioInterfaceAsyncOperation_Release(op);
    }
    release(&a->iface);
    if(!client)return 0;
    WAVEFORMATEX fmt={WAVE_FORMAT_PCM,2,48000,192000,4,16,0};
    meter_reset(48000);
    return SUCCEEDED(IAudioClient_Initialize(client,AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK|AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,2000000,0,&fmt,NULL)) &&
        SUCCEEDED(IAudioClient_GetService(client,&pet_iid_IAudioCaptureClient,(void**)&stream)) &&
        SUCCEEDED(IAudioClient_Start(client));
}
int pet_meter_valid(int player){return pid && pid==player_pid(player);}
uint64_t pet_meter_read(void){
    for(int n=0;n<32;n++){
        BYTE *data=NULL;UINT32 frames=0;DWORD flags=0;
        HRESULT hr=IAudioCaptureClient_GetBuffer(stream,&data,&frames,&flags,NULL,NULL);
        if(hr==AUDCLNT_S_BUFFER_EMPTY)break;
        if(FAILED(hr)){pid=0;break;}
        const int16_t *p=(const int16_t*)data;
        for(UINT32 i=0;i<frames;i++)
            meter_push(!p || (flags&AUDCLNT_BUFFERFLAGS_SILENT)?0:(p[2*i]+p[2*i+1])/65536.f);
        IAudioCaptureClient_ReleaseBuffer(stream,frames);
    }
    return READ_LEVELS();
}
