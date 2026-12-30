#import <AppKit/AppKit.h>
#import <AudioToolbox/AudioToolbox.h>
#import <dispatch/dispatch.h>
#import <IOKit/ps/IOPowerSources.h>
#import <IOKit/ps/IOPSKeys.h>
#import <ServiceManagement/ServiceManagement.h>
#import <mach/mach.h>
#import <mach/mach_time.h>
#import "native.h"

// Same top-left coordinates as Tao's window position, before its conversion
// to physical pixels. A primary-display switch cannot leave a stale scale.
void pet_cursor(double *x, double *y) {
    NSPoint p = NSEvent.mouseLocation;
    *x = p.x;
    *y = CGDisplayPixelsHigh(CGMainDisplayID()) - p.y;
}

static void power(PetSample *out) {
    CFTypeRef snapshot = IOPSCopyPowerSourcesInfo();
    if (!snapshot) return;
    CFStringRef source = IOPSGetProvidingPowerSourceType(snapshot);
    if (source && CFEqual(source, CFSTR(kIOPMACPowerKey))) out->external_power = 1;
    if (source && CFEqual(source, CFSTR(kIOPMBatteryPowerKey))) out->external_power = 0;
    NSArray *sources = CFBridgingRelease(IOPSCopyPowerSourcesList(snapshot));
    for (id item in sources) {
        NSDictionary *info = (__bridge NSDictionary *)IOPSGetPowerSourceDescription(snapshot, (__bridge CFTypeRef)item);
        if (![info[@kIOPSTypeKey] isEqual:@kIOPSInternalBatteryType]) continue;
        NSNumber *capacity = info[@kIOPSCurrentCapacityKey], *max = info[@kIOPSMaxCapacityKey];
        if (capacity && max.doubleValue > 0)
            out->battery = (int)lround(100.0 * capacity.doubleValue / max.doubleValue);
        break;
    }
    CFRelease(snapshot);
}

static void foreground(PetSample *out) {
    NSRunningApplication *front = NSWorkspace.sharedWorkspace.frontmostApplication;
    if (!front) return;
    if (front.processIdentifier == getpid()) {
        strcpy(out->app, "@self");
        return;
    }
    [front.bundleIdentifier getCString:out->app maxLength:sizeof(out->app) encoding:NSUTF8StringEncoding];
    // Only compare the first normal window of the active process to display
    // bounds, in Quartz coordinates. No AX access, images or window names.
    NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
    for (NSDictionary *win in windows) {
        if ([win[(__bridge NSString *)kCGWindowOwnerPID] intValue] != front.processIdentifier ||
            [win[(__bridge NSString *)kCGWindowLayer] intValue] != 0) continue;
        CGRect bounds;
        if (!CGRectMakeWithDictionaryRepresentation(
                (__bridge CFDictionaryRef)win[(__bridge NSString *)kCGWindowBounds], &bounds)) return;
        if (bounds.size.width < 80 || bounds.size.height < 80) continue;
        CGDirectDisplayID display;
        uint32_t count = 0;
        if (CGGetDisplaysWithPoint(CGPointMake(CGRectGetMidX(bounds), CGRectGetMidY(bounds)),
                                   1, &display, &count) == kCGErrorSuccess && count)
            out->fullscreen = CGRectContainsRect(CGRectInset(bounds,-1,-1), CGDisplayBounds(display));
        return;
    }
}

void pet_sample(PetSample *out, int applications) {
    @autoreleasepool {
        double idle = CGEventSourceSecondsSinceLastEventType(kCGEventSourceStateCombinedSessionState,
                                                            kCGAnyInputEventType);
        if (idle >= 0 && idle < INT32_MAX) out->idle_seconds = (int)idle;
        NSProcessInfo *process = NSProcessInfo.processInfo;
        out->saving = process.lowPowerModeEnabled;
        out->hot = process.thermalState >= NSProcessInfoThermalStateSerious;
        mach_timebase_info_data_t base;
        if (mach_timebase_info(&base) == KERN_SUCCESS) {
            uint64_t awake = mach_absolute_time();
            out->slept_ms = (int64_t)((mach_continuous_time() - awake) *
                                       (double)base.numer / base.denom / 1e6);
        }
        mach_port_t host = mach_host_self();
        host_cpu_load_info_data_t cpu;
        mach_msg_type_number_t count = HOST_CPU_LOAD_INFO_COUNT;
        if (host_statistics(host, HOST_CPU_LOAD_INFO, (host_info_t)&cpu, &count) == KERN_SUCCESS) {
            out->cpu_idle = cpu.cpu_ticks[CPU_STATE_IDLE];
            for (int i=0; i<CPU_STATE_MAX; i++) out->cpu_total += cpu.cpu_ticks[i];
        }
        mach_port_deallocate(mach_task_self(), host);
        uint32_t displays = 0;
        if (CGGetActiveDisplayList(0, NULL, &displays) == kCGErrorSuccess && displays)
            out->displays = (int)displays;
        power(out);
        if (applications) foreground(out);
    }
}

int pet_writable_volume(const char *path) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithFileSystemRepresentation:path isDirectory:NO relativeToURL:nil];
        NSNumber *readOnly = nil;
        return [url getResourceValue:&readOnly forKey:NSURLVolumeIsReadOnlyKey error:nil] &&
               readOnly && !readOnly.boolValue;
    }
}

int pet_login(int request) {
    @autoreleasepool {
        if (![NSBundle.mainBundle.bundlePath.pathExtension isEqualToString:@"app"]) return -1;
        SMAppService *service = SMAppService.mainAppService;
        if (request == 1 && service.status != SMAppServiceStatusEnabled &&
            service.status != SMAppServiceStatusRequiresApproval &&
            ![service registerAndReturnError:nil] && service.status != SMAppServiceStatusRequiresApproval)
            return -1;
        if (request == 0 && service.status != SMAppServiceStatusNotRegistered &&
            ![service unregisterAndReturnError:nil]) return -1;
        switch (service.status) {
            case SMAppServiceStatusEnabled: return 1;
            case SMAppServiceStatusNotRegistered: return 0;
            case SMAppServiceStatusRequiresApproval: return 2;
            default: return -1;
        }
    }
}

// Pull PCM on the system's render clock. Opening and closing the output unit
// can block, so they stay on the player's worker. The callback never waits
// for a producer to refill a queue and never owns a pointer after disposal.
#include <stdatomic.h>

typedef struct {
    PetAudioFill fill;
    void *context;
    dispatch_semaphore_t finished;
    atomic_uint callbacks;
    bool drained;
} PetOutput;

static OSStatus render_sound(void *ref, AudioUnitRenderActionFlags *flags,
                             const AudioTimeStamp *time, UInt32 bus, UInt32 frames,
                             AudioBufferList *buffers) {
    (void)time;
    (void)bus;
    PetOutput *out = ref;
    if (!frames) return noErr;
    if (!buffers || buffers->mNumberBuffers != 1) return kAudio_ParamError;
    AudioBuffer *buffer = &buffers->mBuffers[0];
    if (!buffer->mData || buffer->mNumberChannels != 1 ||
        frames > buffer->mDataByteSize / sizeof(int16_t)) return kAudio_ParamError;
    memset(buffer->mData, 0, frames * sizeof(int16_t));
    if (!out->drained) {
        atomic_fetch_add_explicit(&out->callbacks, 1, memory_order_relaxed);
        if (!out->fill(out->context, buffer->mData, frames)) {
            out->drained = true;
            dispatch_semaphore_signal(out->finished);
        }
    }
    if (out->drained) *flags |= kAudioUnitRenderAction_OutputIsSilence;
    return noErr;
}

int pet_audio_run(uint32_t rate, PetAudioFill fill, void *context) {
    AudioComponentDescription desc = {
        .componentType = kAudioUnitType_Output,
        .componentSubType = kAudioUnitSubType_DefaultOutput,
        .componentManufacturer = kAudioUnitManufacturer_Apple
    };
    AudioComponent output = AudioComponentFindNext(NULL, &desc);
    AudioUnit unit;
    if (!output || AudioComponentInstanceNew(output, &unit)) return 0;
    AudioStreamBasicDescription format = {
        .mSampleRate = rate,
        .mFormatID = kAudioFormatLinearPCM,
        .mFormatFlags = kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
        .mBytesPerPacket = 2, .mFramesPerPacket = 1, .mBytesPerFrame = 2,
        .mChannelsPerFrame = 1, .mBitsPerChannel = 16
    };
    PetOutput stream = {.fill = fill, .context = context, .finished = dispatch_semaphore_create(0)};
    AURenderCallbackStruct source = {render_sound, &stream};
    int ok = 0;
    if (!AudioUnitSetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input,
                              0, &format, sizeof(format)) &&
        !AudioUnitSetProperty(unit, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input,
                              0, &source, sizeof(source)) &&
        !AudioUnitInitialize(unit)) {
        if (!AudioOutputUnitStart(unit)) {
            // Normally the renderer signals once, after the last cue and idle
            // grace period. Also exit if the device disappears mid-stream.
            unsigned int previous = 0;
            while (true) {
                dispatch_time_t until = dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC);
                if (!dispatch_semaphore_wait(stream.finished, until)) {
                    ok = 1;
                    break;
                }
                unsigned int current = atomic_load_explicit(&stream.callbacks, memory_order_relaxed);
                if (previous == current) break;
                previous = current;
            }
            AudioOutputUnitStop(unit);
        }
        AudioUnitUninitialize(unit);
    }
    AudioComponentInstanceDispose(unit);
    return ok;
}

#ifdef PET_NATIVE_CHECK
int pet_tray_matches(void *pointer, int marked) {
    NSStatusItem *item = (__bridge NSStatusItem *)pointer;
    return [item.button.title isEqualToString:marked ? @"⏰" : @""];
}
#endif

unsigned int pet_mouse_buttons(void) {
    return (unsigned int)(NSEvent.pressedMouseButtons & 7);
}

#ifdef PET_NATIVE_CHECK
int pet_mouse_ignored(void *window) {
    return [(__bridge NSWindow *)window ignoresMouseEvents] ? 1 : 0;
}
#endif
