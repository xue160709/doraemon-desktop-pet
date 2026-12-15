#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <CoreAudio/CoreAudio.h>
#import "native.h"

// Integer-only ABI. AX reads selected Dock tiles and WeChat’s status item. No windows,
// notification bodies, messages or music titles enter the app.
static NSArray<NSString *> *identifiers(int source) {
    switch (source) {
        case 1: return @[@"com.openai.codex"];
        case 2: return @[@"com.anthropic.claudefordesktop"];
        case 3: return @[@"com.google.antigravity", @"com.google.antigravity.ide"];
        case 4: return @[@"com.deepseek.dsh"];
        case 5: return @[@"com.tencent.xinWeChat", @"com.tencent.WeChat"];
        case 6: return @[@"com.electron.lark", @"com.larksuite.larkApp", @"com.bytedance.lark", @"com.larksuite.lark", @"com.bytedance.feishu"];
        default: return @[];
    }
}

static NSRunningApplication *running(int source) {
    for (NSString *bundle in identifiers(source)) {
        NSRunningApplication *app=[NSRunningApplication runningApplicationsWithBundleIdentifier:bundle].firstObject;
        if (app) return app;
    }
    return nil;
}

int pet_activate(int source) {
    @autoreleasepool {
        NSRunningApplication *client=running(source);
        if (!client) return 0;
        if (source==5) {
            // Activating a menu-bar-only WeChat process can succeed with no
            // visible window. Reopen the running app as a Dock click would.
            NSURL *url=client.bundleURL;
            if (!url.isFileURL) return 0;
            __block BOOL opened=NO;
            void (^reopen)(void)=^{
                if (client.hidden) [client unhide];
                opened=[NSWorkspace.sharedWorkspace openURL:url];
            };
            if (NSThread.isMainThread) reopen();
            else dispatch_sync(dispatch_get_main_queue(),reopen);
            return opened;
        }
        return [client activateWithOptions:NSApplicationActivateAllWindows];
    }
}

void pet_access(void) {
    @autoreleasepool {
        NSURL *url=[NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"];
        if (!AXIsProcessTrusted()) {
            AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)@{(__bridge NSString *)kAXTrustedCheckOptionPrompt:@YES});
            [NSWorkspace.sharedWorkspace openURL:url];
        }
    }
}

static id value(AXUIElementRef obj,CFStringRef key) {
    CFTypeRef v=NULL;
    if (AXUIElementCopyAttributeValue(obj,key,&v)!=kAXErrorSuccess) return nil;
    return CFBridgingRelease(v);
}

static int badge(AXUIElementRef tile) {
    CFTypeRef raw=NULL;
    AXError err=AXUIElementCopyAttributeValue(tile,CFSTR("AXStatusLabel"),&raw);
    if (err==kAXErrorNoValue) return 0;
    if (err!=kAXErrorSuccess) return -4;
    id label=CFBridgingRelease(raw);
    if (![label isKindOfClass:NSString.class]) return -4;
    NSString *s=[label stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    if (!s.length || [s isEqualToString:@"0"]) return 0;
    NSScanner *scanner=[NSScanner scannerWithString:s];
    NSInteger count=0;
    if ([scanner scanInteger:&count] && scanner.isAtEnd && count>0 && count<=99999) return (int)count;
    return -1; // dot, "99+" or another nonnumeric label
}

static NSString *tilePath(AXUIElementRef tile) {
    id url=value(tile,kAXURLAttribute);
    if ([url isKindOfClass:NSString.class]) url=[NSURL URLWithString:url];
    return [url isKindOfClass:NSURL.class] ? [url standardizedURL].path : nil;
}

static void dockBadges(int mask,int32_t *out,NSRunningApplication *(*lookup)(int)) {
    @autoreleasepool {
        // Serialized by the monitor mutex. Only retain the two selected AX
        // handles, and recheck their URLs in case the Dock was rearranged.
        static id cached[2];
        if (!mask || !AXIsProcessTrusted()) {
            cached[0]=cached[1]=nil;
            out[0]=out[1]=-2;
            return;
        }
        NSMutableDictionary<NSString *,NSNumber *> *paths=[NSMutableDictionary dictionary];
        for (int i=0;i<2;i++) {
            out[i]=-3;
            if (!(mask & (1<<i))) {cached[i]=nil;continue;}
            NSString *path=lookup(5+i).bundleURL.standardizedURL.path;
            if (!path) {cached[i]=nil;continue;}
            if (cached[i]) {
                AXUIElementRef tile=(__bridge AXUIElementRef)cached[i];
                if ([tilePath(tile) isEqualToString:path] && (out[i]=badge(tile))!=-4) continue;
                cached[i]=nil;
            }
            paths[path]=@(i);
            out[i]=-4;
        }
        if (!paths.count) return;
        NSRunningApplication *dock=[NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.apple.dock"].firstObject;
        if (!dock) return;
        AXUIElementRef app=AXUIElementCreateApplication(dock.processIdentifier);
        if (!app) return;
        AXUIElementSetMessagingTimeout(app,0.15);
        NSArray *groups=value(app,kAXChildrenAttribute);
        CFRelease(app);
        for (id group in groups) {
            AXUIElementRef list=(__bridge AXUIElementRef)group;
            if (![value(list,kAXRoleAttribute) isEqual:@"AXList"]) continue;
            for (id item in value(list,kAXChildrenAttribute)) {
                AXUIElementRef tile=(__bridge AXUIElementRef)item;
                NSString *path=tilePath(tile);
                NSNumber *index=path ? paths[path] : nil;
                if (!index) continue;
                AXUIElementSetMessagingTimeout(tile,0.15);
                out[index.intValue]=badge(tile);
                if (out[index.intValue]!=-4) cached[index.intValue]=item;
                [paths removeObjectForKey:path];
                if (!paths.count) return;
            }
        }
    }
}

// WeChat can show a numeric menu extra while its Dock tile is empty.
// Only accept a count from the status item's title, never open its menu.
static int wechatCount(id title) {
    if (![title isKindOfClass:NSString.class]) return 0;
    NSString *s=[title stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    if ([s isEqualToString:@"•"] || [s isEqualToString:@"●"]) return -1;
    BOOL capped=[s hasSuffix:@"+"];
    if (capped) s=[s substringToIndex:s.length-1];
    if (!s.length || s.length>5 || [s rangeOfCharacterFromSet:
            [NSCharacterSet characterSetWithCharactersInString:@"0123456789"].invertedSet].location!=NSNotFound) return 0;
    int n=s.intValue;
    return capped && n>0 ? -1 : n;
}

static int menuUnread(NSRunningApplication *client) {
    if (!client || client.terminated || client.processIdentifier<=0) return 0;
    AXUIElementRef app=AXUIElementCreateApplication(client.processIdentifier);
    if (!app) return 0;
    AXUIElementSetMessagingTimeout(app,0.15);
    id bar=value(app,kAXExtrasMenuBarAttribute);
    CFRelease(app);
    if (!bar) return 0;
    AXUIElementRef menu=(__bridge AXUIElementRef)bar;
    AXUIElementSetMessagingTimeout(menu,0.15);
    for (id child in value(menu,kAXChildrenAttribute)) {
        AXUIElementRef item=(__bridge AXUIElementRef)child;
        AXUIElementSetMessagingTimeout(item,0.15);
        int n=wechatCount(value(item,kAXTitleAttribute));
        if (n) return n;
    }
    return 0;
}

void pet_badges(int mask,int32_t *out) {
    dockBadges(mask,out,running);
    @autoreleasepool {
        if ((mask&1) && out[0]!=-2 && out[0]!=-3) {
            int n=menuUnread(running(5));
            if (n>0 || (n==-1 && out[0]<=0)) out[0]=n;
        }
    }
}

static int musicSource(NSString *bundle) {
    NSString *s=bundle.lowercaseString;
    if ([s isEqualToString:@"com.apple.music"]) return 1;
    if ([s isEqualToString:@"com.spotify.client"] || [s hasPrefix:@"com.spotify.client."]) return 2;
    if ([s isEqualToString:@"com.netease.163music"] || [s hasPrefix:@"com.netease.163music."]) return 3;
    if ([s isEqualToString:@"com.tencent.qqmusicmac"] || [s hasPrefix:@"com.tencent.qqmusicmac."]) return 4;
    return 0;
}

// HAL process output is available since 14.2. No taps, microphone, audio
// buffers or Apple Events. Opening a player by itself is not a play event.
static int activePlayer(int wanted, AudioObjectID *object) {
    @autoreleasepool {
        if (@available(macOS 14.2,*)) {
            AudioObjectPropertyAddress a={kAudioHardwarePropertyProcessObjectList,kAudioObjectPropertyScopeGlobal,kAudioObjectPropertyElementMain};
            UInt32 size=0;
            if (AudioObjectGetPropertyDataSize(kAudioObjectSystemObject,&a,0,NULL,&size)!=noErr ||
                size>4096*sizeof(AudioObjectID)) return -1;
            if (!size) return 0;
            NSMutableData *processes=[NSMutableData dataWithLength:size];
            if (AudioObjectGetPropertyData(kAudioObjectSystemObject,&a,0,NULL,&size,processes.mutableBytes)!=noErr) return -1;
            const AudioObjectID *list=processes.bytes;
            for (unsigned i=0;i<size/sizeof(AudioObjectID);i++) {
                UInt32 active=0, len=sizeof(active);
                a.mSelector=kAudioProcessPropertyIsRunningOutput;
                if (AudioObjectGetPropertyData(list[i],&a,0,NULL,&len,&active)!=noErr || !active) continue;
                CFStringRef bundle=NULL;
                len=sizeof(bundle);
                a.mSelector=kAudioProcessPropertyBundleID;
                if (AudioObjectGetPropertyData(list[i],&a,0,NULL,&len,&bundle)!=noErr) continue;
                int app=musicSource(CFBridgingRelease(bundle));
                if (app && (!wanted || wanted==app)) {
                    if (object) *object=list[i];
                    return app;
                }
            }
            return 0;
        }
        return -1;
    }
}

int pet_music(void) {
    return activePlayer(0,NULL);
}

AudioObjectID pet_player_object(int player) {
    AudioObjectID object=0;
    if(player>0) activePlayer(player,&object);
    return object;
}
