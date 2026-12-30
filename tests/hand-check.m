// Run as a standalone macOS accessory. No synthetic input, and always restore the original cursor.
#define PET_NATIVE_CHECK
#import "../src-tauri/hand.m"
#include <assert.h>
static int resets;
static void didStop(int result) {
    assert(result==0);
    resets++;
}
int main(int argc, const char **argv) {
    @autoreleasepool {
        HandInput s={0};
        assert(hand_sample(&s,10,10,0,1)==HandNormal);
        assert(hand_sample(&s,10,10,1,1.01)==HandPress);
        assert(hand_sample(&s,12,10,1,1.03)==HandPress);
        assert(hand_sample(&s,15,10,1,1.04)==HandDrag);
        assert(hand_sample(&s,15,10,0,1.05)==HandRelease);
        assert(hand_sample(&s,15,10,0,1.25)==HandNormal);
        assert(hand_sample(&s,95,10,0,1.27)==HandNormal);
        for(int i=1;i<32;i++)hand_sample(&s,95,10,0,1.27+i*.1);
        assert(hand_sample(&s,95,10,0,4.48)==HandNormal);
        for(int i=1;i<=90;i++)hand_sample(&s,95,10,0,4.48+i*.1);
        assert(hand_sample(&s,95,10,0,13.5)==HandSnack);
        assert(hand_sample(&s,96,10,0,13.52)==HandNormal);
        assert(hand_sample(&s,96,10,2,13.54)==HandRight);
        hand_sample(&s,96,10,0,13.6);
        assert(hand_sample(&s,96,10,1,14)==HandPress);
        assert(hand_sample(&s,96,10,1,14.4)==HandHold);
        hand_sample(&s,96,10,0,14.42);
        hand_sample(&s,96,10,1,14.5);
        hand_sample(&s,96,10,0,14.55);
        assert(hand_sample(&s,96,10,1,14.6)==HandDouble);
        assert(roleMode(@"AXTextField",@"AXSearchField",NO)==HandSearch);
        assert(roleMode(@"AXTextArea",nil,NO)==HandText);
        assert(roleMode(@"AXButton",nil,NO)==HandHover);
        assert(roleMode(@"AXGroup",nil,YES)==HandWait);
        double next=0;
        int probes=0;
        for(int i=0;i<1200;i++)probes+=inspectCursor(&next,i/120.,0);
        assert(probes==300);
        assert(inspectCursor(&next,9.999,1));
        assert(!inspectCursor(&next,10.001,0));
        NSLog(@"PASS %d ownership checks for 1200 timer ticks, immediate button check",probes);
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        [NSApp finishLaunching];
        frames=makeFrames([[NSImage alloc] initWithContentsOfFile:@"dist/hand-cursor.png"]);
        for(int i=0;i<2400;i++){
            double now=20+i/120.;
            HandMode mode=hand_sample(&input,i%2?1:90,i*.5,0,now);
            symbolMode=i%3==0?HandHover:i%3==1?HandText:HandNormal;
            roleHint=i%4==0?HandSearch:HandNormal;
            stableContext(&context,roleHint==HandNormal?symbolMode:roleHint,input.x,input.y,now);
            assert(chooseFrame(mode,now)==firstFrame[HandNormal]);
        }
        symbolMode=HandHover;roleHint=HandNormal;
        stableContext(&context,HandHover,0,0,41);
        assert(stableContext(&context,HandHover,1,0,41.2)==HandNormal);
        assert(stableContext(&context,HandHover,1,0,41.33)==HandHover);
        assert(chooseFrame(HandNormal,41.33)==firstFrame[HandHover]);
        for(int i=0;i<1200;i++){
            double now=42+i/120.;
            HandMode hint=(i/38)%2?HandText:HandNormal;
            assert(stableContext(&context,hint,6*sin(i),3*cos(i),now)==HandHover);
            assert(chooseFrame(HandNormal,now)==firstFrame[HandHover]);
        }
        assert(stableContext(&context,HandNormal,12,0,52)==HandNormal);
        assert(stableContext(&context,HandSearch,12,0,52.01)==HandNormal);
        assert(stableContext(&context,HandSearch,12,0,52.35)==HandSearch);
        context=(HandContext){0};
        HandOwnership owner={0};
        assert(!yieldCursor(&owner,0,0,10,1));
        assert(yieldCursor(&owner,1,1,10.05,1));
        for(int i=0;i<600;i++)assert(yieldCursor(&owner,i%8,1,10.06+i*.01,0));
        assert(!yieldCursor(&owner,15,0,17,0));
        NSLog(@"PASS jitter, unstable roles, sustained override and recovery after departure");
        symbolMode=HandNormal;input=(HandInput){0};
        NSLog(@"PASS 2400 moving samples on one frame, hover after settling");
        double t=50;
        for(size_t i=0;i<sizeof(props)/sizeof(props[0]);i++){
            HandMode m=props[i];
            assert(transitionFrame(firstFrame[m],t)==0);
            for(int n=1;n<=36;n++){
                double prev=motion.progress;
                NSInteger frame=transitionFrame(firstFrame[m],t+=1./120);
                assert(frame>=0 && frame<(NSInteger)frames.count);
                assert(motion.progress>=prev && motion.progress-prev<.07);
                assert(NSEqualPoints(frames[frame].hotSpot,contact));
            }
            assert(motion.progress==1 && motion.shown==m);
            for(int n=1;n<=24;n++){
                double prev=motion.progress;
                transitionFrame(0,t+=1./120);
                assert(motion.progress<=prev && prev-motion.progress<.05);
            }
            assert(motion.shown==HandNormal && motion.progress==0);
        }
        for(int i=0;i<14;i++)transitionFrame(firstFrame[HandText],t+=.01);
        double half=motion.progress;
        transitionFrame(0,t+=.01);
        assert(motion.progress>0 && motion.progress<half);
        double reversing=motion.progress;
        transitionFrame(firstFrame[HandText],t+=.01);
        assert(motion.progress>reversing && motion.progress<half+.05);
        transitionFrame(firstFrame[HandSnack],t+=.01);
        assert(motion.shown==HandText);
        for(int i=0;i<50;i++)transitionFrame(firstFrame[HandSearch],t+=.01);
        assert(motion.shown==HandSearch && motion.progress==1);
        motion=(ToolMotion){0};
        NSLog(@"PASS nine transitions, reversal, replacement and fixed hotspot");
        if(argc>1 && !strcmp(argv[1],"motion")){
            // Model the session notification without installing a cursor.
            pet_hand_on_interrupt(didStop);
            tick=[NSTimer timerWithTimeInterval:1 repeats:NO block:^(NSTimer *timer){(void)timer;}];
            stopForSessionChange();
            stopForSessionChange();
            assert(resets==1 && !tick);
            NSLog(@"PASS one reset notification for an interrupted active session");
            return 0;
        }
        if (argc>1 && !strcmp(argv[1],"abandon")) {
            NSData *data=[NSData dataWithContentsOfFile:@"dist/hand-cursor.png"];
            int started=pet_hand_toggle(data.bytes,data.length);
            _exit(started==1?0:4);
        }
        if (argc>1) {
            if (!backgroundCursor(YES)) return 2;
            int hits=0, text=0, resize=0;
            for(int i=0;i<100;i++){
                [NSCursor.IBeamCursor set];
                text+=!matchesHand(NSCursor.currentSystemCursor);
                [NSCursor.resizeLeftRightCursor set];
                resize+=!matchesHand(NSCursor.currentSystemCursor);
                [NSCursor.arrowCursor set];
                hits+=matchesHand(NSCursor.currentSystemCursor);
            }
            backgroundCursor(NO);
            NSLog(@"peer immediate system readback: %d hands, %d text, %d resize",hits,text,resize);
            return hits==100 && text==100 && resize==100 ? 0:3;
        }
        pet_hand_recover();
        NSMutableDictionary *before=[NSMutableDictionary dictionary];
        for(NSString *key in arrowNames())before[key]=readResource(key);
        NSData *png=[NSData dataWithContentsOfFile:@"dist/hand-cursor.png"];
        assert(png.length);
        NSUInteger windows=NSApp.windows.count;
        NSCursor *prior=NSCursor.currentSystemCursor;
        int start=pet_hand_toggle(png.bytes,png.length);
        if(start!=1){NSLog(@"could not register");pet_hand_stop();return 1;}
        [NSCursor.arrowCursor set];
        int active=pet_hand_check();
        NSLog(@"system image %@ hotspot %@, foreground %d, hand pixels %d",
            NSStringFromSize(NSCursor.currentSystemCursor.image.size),
            NSStringFromPoint(NSCursor.currentSystemCursor.hotSpot),NSApp.active,active);
        BOOL valid=NSApp.windows.count==windows;
        NSArray *symbols=@[NSCursor.IBeamCursor,NSCursor.pointingHandCursor,NSCursor.operationNotAllowedCursor,NSCursor.dragCopyCursor,NSCursor.resizeLeftRightCursor];
        HandMode expected[]={HandText,HandHover,HandBlocked,HandDrag,HandNormal};
        for(NSUInteger i=0;i<symbols.count;i++){
            [(NSCursor *)symbols[i] set];
            HandMode actual=systemHint(NSCursor.currentSystemCursor);
            NSLog(@"symbol %lu mode %d expected %d",i,actual,expected[i]);
            if(actual!=expected[i])valid=NO;
        }
        for (NSCursor *frame in frames) {
            selected=[frames indexOfObjectIdenticalTo:frame];
            [frame set];
            if (pet_hand_check()!=1 || !sameSymbol(NSCursor.currentSystemCursor,frame)) {
                valid=NO;
                NSLog(@"unexpected system pixels at %lu",(unsigned long)[frames indexOfObjectIdenticalTo:frame]);
            }
        }
        // Block the owner run loop so no polling or repair can mask a failure.
        NSTask *peer=[NSTask new];
        peer.executableURL=[NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[0]]];
        peer.arguments=@[@"peer"];
        [tick setFireDate:NSDate.distantFuture];
        NSError *error=nil;
        BOOL launched=[peer launchAndReturnError:&error];
        if (launched) [peer waitUntilExit];
        BOOL passed=launched && peer.terminationStatus==0;
        NSCursor *live=NSCursor.currentSystemCursor;
        pet_hand_stop();
        for(NSString *key in before){
            BOOL restored=sameResource(before[key],readResource(key));
            NSLog(@"%@ restored %d",key,restored);
            assert(restored && !readResource(savedName(key)));
        }
        NSLog(@"restored %@, %lu native frames, no overlay",NSStringFromSize(NSCursor.currentSystemCursor.image.size),(unsigned long)frames.count);
        assert(active==1 && valid && passed && matchesHand(live) && pet_hand_check()==0);
        if (prior && !matchesHand(prior) && backgroundCursor(YES)) {
            [prior set];backgroundCursor(NO);
        }
        NSTask *interrupted=[NSTask new];
        interrupted.executableURL=peer.executableURL;
        interrupted.arguments=@[@"abandon"];
        assert([interrupted launchAndReturnError:&error]);
        [interrupted waitUntilExit];
        pet_hand_recover();
        assert(interrupted.terminationStatus==0);
        for(NSString *key in before) {
            assert(sameResource(before[key],readResource(key)) && !readResource(savedName(key)));
        }
        NSLog(@"PASS gestures and tools, registration, peer, hotspot, cleanup and interrupted session recovery");
    }
}
