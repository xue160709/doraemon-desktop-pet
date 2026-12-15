#import <Foundation/Foundation.h>
#import <CoreAudio/CoreAudio.h>
#import <CoreAudio/AudioHardwareTapping.h>
#import <CoreAudio/CATapDescription.h>
#include "music_meter.h"

extern AudioObjectID pet_player_object(int player);
static AudioObjectID tap, device, source;
static AudioDeviceIOProcID proc;
static OSStatus analyse(AudioObjectID id,const AudioTimeStamp *now,const AudioBufferList *in,
    const AudioTimeStamp *start,AudioBufferList *out,const AudioTimeStamp *end,void *ctx) {
    (void)id; (void)now; (void)start; (void)out; (void)end; (void)ctx;
    if (!in || !in->mNumberBuffers) return noErr;
    const AudioBuffer *b=&in->mBuffers[0];
    const float *p=b->mData;
    unsigned channels=b->mNumberChannels;
    if (p && channels) {
        for (unsigned j=0;j+channels<=b->mDataByteSize/sizeof(float);j+=channels)
            meter_push(channels==1?p[j]:(p[j]+p[j+1])*.5f);
    }
    return noErr;
}
void pet_meter_close(void) {
    if (@available(macOS 14.2,*)) {
        if(proc) {
            AudioDeviceStop(device,proc);
            AudioDeviceDestroyIOProcID(device,proc);
            proc=NULL;
        }
        if(device) AudioHardwareDestroyAggregateDevice(device);
        if(tap) AudioHardwareDestroyProcessTap(tap);
    }
    device=tap=source=0;
    PUBLISH(0);
}
int pet_meter_open(int player) {
    @autoreleasepool {
        if (@available(macOS 14.2,*)) {
            source=pet_player_object(player);
            if (!source) return 0;
            CATapDescription *desc=[[CATapDescription alloc] initMonoMixdownOfProcesses:@[@(source)]];
            desc.name=@"Dora Pet Music";
            desc.privateTap=YES;
            desc.muteBehavior=CATapUnmuted;
            if(AudioHardwareCreateProcessTap(desc,&tap)!=noErr) return 0;
            AudioStreamBasicDescription format={0};
            UInt32 size=sizeof format;
            AudioObjectPropertyAddress addr={kAudioTapPropertyFormat,kAudioObjectPropertyScopeGlobal,kAudioObjectPropertyElementMain};
            if(AudioObjectGetPropertyData(tap,&addr,0,NULL,&size,&format)!=noErr ||
               format.mFormatID!=kAudioFormatLinearPCM || !(format.mFormatFlags&kAudioFormatFlagIsFloat) ||
               format.mBitsPerChannel!=32 || format.mSampleRate<8000) return 0;
            meter_reset(format.mSampleRate);
            NSDictionary *config=@{
                @kAudioAggregateDeviceNameKey:desc.name,
                @kAudioAggregateDeviceUIDKey:NSUUID.UUID.UUIDString,
                @kAudioAggregateDeviceIsPrivateKey:@YES,
                @kAudioAggregateDeviceTapAutoStartKey:@YES,
                @kAudioAggregateDeviceTapListKey:@[@{@kAudioSubTapUIDKey:desc.UUID.UUIDString,
                    @kAudioSubTapDriftCompensationKey:@YES}]
            };
            return AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)config,&device)==noErr &&
                AudioDeviceCreateIOProcID(device,analyse,NULL,&proc)==noErr &&
                AudioDeviceStart(device,proc)==noErr;
        }
        return 0;
    }
}
uint64_t pet_meter_read(void) { return READ_LEVELS(); }
int pet_meter_valid(int player) { return source && source==pet_player_object(player); }
