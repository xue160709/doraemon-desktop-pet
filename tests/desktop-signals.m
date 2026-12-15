// A standalone local app with its own Dock tile and silent audio graph.
// Exercise the production AX and HAL readers without sending a chat or
// borrowing the bundle identifier of any third-party application.
#import "../src-tauri/activity.m"
#import <AVFoundation/AVFoundation.h>

static NSRunningApplication *lookup(int number) {
    return number==6 ? NSRunningApplication.currentApplication : nil;
}
static int identify(NSString *bundle) {
    return [bundle isEqual:NSBundle.mainBundle.bundleIdentifier] ? 10 : 0;
}
static void waitFor(double seconds) {
    [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:seconds]];
}
static BOOL badgeTransition(NSString *label,int expected) {
    NSApp.dockTile.badgeLabel=label;
    for(int i=0;i<25;i++){
        waitFor(.12);
        int32_t out[2]={0,0};
        dockBadges(2,out,lookup);
        if(out[1]==expected) {
            // A disabled subscription must not keep a cached result.
            dockBadges(1,out,lookup);
            if(out[1]!=-3 || out[0]!=-3) return NO;
            dockBadges(2,out,lookup);
            if(out[1]!=expected) continue;
            fprintf(stderr,"Dock test tile: %d\n",expected);
            return YES;
        }
        if(out[1]==-2) {fprintf(stderr,"No AX permission for test host\n");return NO;}
        if(i==24) fprintf(stderr,"Expected %d, observed %d\n",expected,out[1]);
    }
    return NO;
}
static BOOL outputTransition(int expected) {
    for(int i=0;i<25;i++){
        waitFor(.12);
        if(activePlayer(identify)==expected) {
            fprintf(stderr,"HAL test output: %s\n",expected?"active":"inactive");
            return YES;
        }
    }
    return NO;
}
int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        [NSApp finishLaunching];
        if (![identifiers(5) containsObject:@"com.tencent.xinWeChat"] ||
            ![identifiers(6) containsObject:@"com.electron.lark"] ||
            ![identifiers(6) containsObject:@"com.larksuite.larkApp"]) return 2;
        if (musicSource(@"com.apple.Music")!=1 || musicSource(@"com.spotify.client.helper")!=2 ||
            musicSource(@"com.netease.163music.helper.renderer")!=3 ||
            musicSource(@"com.tencent.QQMusicMac")!=4 || musicSource(@"com.apple.Safari")!=0) return 3;
        if (wechatCount(@" 1")!=1 || wechatCount(@" 23 ")!=23 || wechatCount(@"99+")!=-1 ||
            wechatCount(@"WeChat")!=0 || wechatCount(@"42 messages")!=0 || wechatCount(nil)!=0 ||
            wechatCount(@"0")!=0 || wechatCount(@"")!=0 || wechatCount(@"•")!=-1) return 4;
        waitFor(1);
        BOOL dock=badgeTransition(@"3",3) && badgeTransition(@"7",7) &&
                  badgeTransition(@"•",-1) && badgeTransition(nil,0);
        NSApp.dockTile.badgeLabel=nil;
        AVAudioEngine *engine=[AVAudioEngine new];
        AVAudioPlayerNode *node=[AVAudioPlayerNode new];
        [engine attachNode:node];
        AVAudioFormat *fmt=[[AVAudioFormat alloc] initStandardFormatWithSampleRate:44100 channels:1];
        [engine connect:node to:engine.mainMixerNode format:fmt];
        AVAudioPCMBuffer *silence=[[AVAudioPCMBuffer alloc] initWithPCMFormat:fmt frameCapacity:4410];
        silence.frameLength=4410;
        memset(silence.floatChannelData[0],0,sizeof(float)*4410);
        BOOL audio=outputTransition(0);
        NSError *err=nil;
        if ([engine startAndReturnError:&err]) {
            [node scheduleBuffer:silence atTime:nil options:AVAudioPlayerNodeBufferLoops completionHandler:nil];
            [node play];
            audio=audio && outputTransition(10);
            [node stop]; [engine stop];
            audio=audio && outputTransition(0);
        } else audio=NO;
        fprintf(stderr,"Dock: %s, silent audio: %s\n",dock?"PASS":"FAIL",audio?"PASS":"FAIL");
        return dock && audio ? 0 : 1;
    }
}
