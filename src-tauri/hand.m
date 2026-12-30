#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
#import "hand_state.h"
#import <dlfcn.h>

// WindowServer positions the actual cursor. Sampling only selects the artwork.
static const NSPoint contact = {6,6};
static const NSSize extent = {44,44};
static NSArray<NSCursor *> *frames;
static NSTimer *tick;
static HandInput input;
static NSInteger selected;
static BOOL backgroundEnabled;
#import "hand_tools.h"
static NSInteger firstFrame[HandModes];
static HandMode symbolMode;
static NSCursor *underlying;
static NSPoint symbolPoint;
static double inspectAt;
static NSData *basePixels;
static void (*interrupted)(int);
static HandContext context;
static HandOwnership ownership;

// Optional, process-local permission to set our cursor while another app has focus.
static BOOL backgroundCursor(BOOL enabled) {
    typedef int (*Connection)(void);
    typedef CGError (*SetProperty)(int,int,CFStringRef,CFTypeRef);
    Connection connection=(Connection)dlsym(RTLD_DEFAULT,"CGSMainConnectionID");
    SetProperty set=(SetProperty)dlsym(RTLD_DEFAULT,"CGSSetConnectionProperty");
    if (!connection || !set) return NO;
    int own=connection();
    return own && set(own,own,CFSTR("SetsCursorInBackground"),
        enabled?kCFBooleanTrue:kCFBooleanFalse)==kCGErrorSuccess;
}

static NSCursor *makeCursor(NSImage *image, HandMode mode, double phase, double progress) {
    NSBitmapImageRep *rep=[[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
        pixelsWide:88 pixelsHigh:88 bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES
        isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    NSGraphicsContext *bitmap=[NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    CGContextRef ctx=bitmap.CGContext;
    CGContextClearRect(ctx,CGRectMake(0,0,88,88));
    CGContextTranslateCTM(ctx,0,88);
    CGContextScaleCTM(ctx,2,-2);
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext.currentContext=[NSGraphicsContext graphicsContextWithCGContext:ctx flipped:YES];
    CGContextSaveGState(ctx);
    NSAffineTransform *t=[NSAffineTransform transform];
    [t translateXBy:contact.x yBy:contact.y];
    poseHand(mode,phase,progress,t);
    [t concat];
    [image drawInRect:NSMakeRect(-5.5,-5.5,44,44) fromRect:NSZeroRect
        operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES
        hints:@{NSImageHintInterpolation:@(NSImageInterpolationHigh)}];
    CGContextRestoreGState(ctx);
    [NSGraphicsContext restoreGraphicsState];
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext.currentContext=[NSGraphicsContext graphicsContextWithCGContext:ctx flipped:YES];
    revealTool(mode,phase,progress,ctx);
    [NSGraphicsContext restoreGraphicsState];
    rep.size=extent;
    NSImage *result=[[NSImage alloc] initWithSize:extent];
    [result addRepresentation:rep];
    return [[NSCursor alloc] initWithImage:result hotSpot:contact];
}

enum { RevealSteps=16 };
static const HandMode props[]={HandWait,HandSearch,HandText,HandBlocked,HandGrow,
    HandShrink,HandDrag,HandSnack,HandHover};
static NSInteger revealStart[HandModes];
static int variants(HandMode mode){return mode==HandWait?8:1;}
static NSArray<NSCursor *> *makeFrames(NSImage *image) {
    NSMutableArray *out=[NSMutableArray array];
    for(int m=0;m<HandModes;m++){
        firstFrame[m]=out.count;
        int count=phaseCount(m);
        for(int i=0;i<count;i++)
            [out addObject:makeCursor(image,m,(i+.5)/count,1)];
    }
    // Cache native cursors up front. No image drawing in the pointer timer.
    for(size_t i=0;i<sizeof(props)/sizeof(props[0]);i++){
        HandMode mode=props[i];
        revealStart[mode]=out.count;
        for(int step=1;step<RevealSteps;step++)
            for(int v=0;v<variants(mode);v++)
                [out addObject:makeCursor(image,mode,(v+.5)/phaseCount(mode),(double)step/RevealSteps)];
    }
    return out;
}

static BOOL matchesHand(NSCursor *cursor) {
    return cursor && NSEqualSizes(cursor.image.size,extent) && NSEqualPoints(cursor.hotSpot,contact);
}

#import "arrow_registry.h"
#import "hand_context.h"

void pet_hand_recover(void) {
    if (!beginRegistry()) return;
    // A previous copy may have exited before it could restore the login session.
    BOOL redraw=matchesHand(NSCursor.currentSystemCursor) && backgroundCursor(YES);
    restoreResources();
    if (redraw) backgroundCursor(NO);
    endRegistry();
}

static NSInteger chooseFrame(HandMode mode,double now) {
    double phase=0;
    if(mode==HandRelease)phase=(now-input.up)/.17;
    if(mode==HandDouble)phase=(now-input.pressed)/.24;
    if(mode==HandNormal || mode==HandSnack){
        if(context.active!=HandNormal)mode=context.active;
    }
    if(now<pulseEnd && !(input.down && input.drag)) {
        mode=pulseMode;phase=(now-pulseStart)/(pulseEnd-pulseStart);
    }
    if(now<cueEnd) {
        mode=cueMode;phase=(now-cueStart)/(cueEnd-cueStart);
        if(mode==HandPat)phase=fmod(phase*2,1);
        if(mode==HandShake)phase=fmod(phase*4,1);
    } else if(cueMode==HandPocket && now<cueEnd+1.45 && !input.down)mode=prizeMode;
    if(symbolMode==HandBlocked && now>=cueEnd)mode=HandBlocked;
    if(mode==HandWait)phase=fmod(now*2.2,1);

    int count=phaseCount(mode);
    return firstFrame[mode]+MAX(0,MIN(count-1,(int)(phase*count)));
}

typedef struct {HandMode shown;double progress,stamp;} ToolMotion;
static ToolMotion motion;

// Reverse in place on interruption. A new request replaces the pending
// target, so rapid changes never queue up obsolete tools.
static NSInteger transitionFrame(NSInteger target,double now){
    HandMode wanted=HandNormal;
    for(size_t i=0;i<sizeof(props)/sizeof(props[0]);i++){
        HandMode m=props[i];
        if(target>=firstFrame[m] && target<firstFrame[m]+phaseCount(m)){wanted=m;break;}
    }
    double dt=MIN(.04,MAX(0,now-motion.stamp));
    motion.stamp=now;
    if(motion.shown==HandNormal){
        if(wanted==HandNormal)return target;
        motion.shown=wanted;
        dt=0;
    }
    HandMode m=motion.shown;
    if(wanted==m){
        motion.progress=MIN(1,motion.progress+dt/(m==HandDrag?.14:m==HandHover?.15:.26));
    }else{
        double duration=target==0?.19:wanted!=HandNormal?.145:.095;
        motion.progress=MAX(0,motion.progress-dt/duration);
        if(motion.progress<=0){
            motion.shown=wanted;
            return wanted==HandNormal?target:0;
        }
    }
    int step=(int)round(motion.progress*RevealSteps);
    if(step==0)return 0;
    int rotor=m==HandWait?(int)(fmod(now*2.2,1)*phaseCount(m)):0;
    if(step==RevealSteps)return firstFrame[m]+rotor;
    return revealStart[m]+(step-1)*variants(m)+rotor%variants(m);
}

static void refresh(void) {
    NSPoint p=NSEvent.mouseLocation;
    double now=NSProcessInfo.processInfo.systemUptime;
    int wasDown=input.down;
    HandMode mode=hand_sample(&input,p.x,p.y,NSEvent.pressedMouseButtons&7,now);
    updateRole(p,now);
    BOOL explicitCue=now<cueEnd || (cueMode==HandPocket && now<cueEnd+1.45 && !input.down);
    BOOL foreign=NO;
    if(inspectCursor(&inspectAt,now,wasDown!=input.down)){
        NSCursor *current=NSCursor.currentSystemCursor;
        foreign=!matchesHand(current);
        BOOL baseReturned=!foreign && selected>0 && [cursorSample(current) isEqualToData:basePixels];
        BOOL replaced=selected>0 && (foreign || baseReturned);
        if(yieldCursor(&ownership,p.x,p.y,now,replaced)){
            underlying=nil;symbolMode=HandNormal;selected=-1;
            context=(HandContext){0};motion=(ToolMotion){0};return;
        }
        if(foreign){
            symbolMode=systemHint(current);
            underlying=current;symbolPoint=p;
            selected=-1;
            if(symbolMode==HandNormal && !explicitCue){
                underlying=nil;context=(HandContext){0};motion=(ToolMotion){0};return;
            }
        }else if(selected<0 || baseReturned || (underlying && hypot(p.x-symbolPoint.x,p.y-symbolPoint.y)>9)){
            underlying=nil;symbolMode=HandNormal;
            if(selected<0 || baseReturned)selected=0;
        }
    }else if(selected<0)return; // A foreign cursor still owns this interval.
    HandMode hint=symbolMode;
    if(roleHint!=HandNormal && (hint==HandNormal || hint==HandText))hint=roleHint;
    stableContext(&context,hint,p.x,p.y,now);
    // Never fight a native I-beam or pointing hand while passing through.
    // Wait for one stable target before starting the reveal.
    if(foreign && !explicitCue && context.active==HandNormal && !input.down &&
       now>=pulseEnd && symbolMode!=HandBlocked){
        motion=(ToolMotion){0};return;
    }
    NSInteger index=chooseFrame(mode,now);
    index=transitionFrame(index,now);
    if(index==selected || (index==0 && foreign))return;
    if(index==0 && underlying && symbolMode==HandNormal){
        [underlying set];underlying=nil;selected=-1;return;
    }
    if(index==0)selectArrow();
    else [frames[index] set];
    selected=index;
}

void pet_hand_stop(void) {
    [tick invalidate];tick=nil;
    stopEvents();
    if(underlying && matchesHand(NSCursor.currentSystemCursor)) [underlying set];
    underlying=nil;symbolMode=HandNormal;
    if (lease>=0 && restoreResources()) endRegistry();
    if (backgroundEnabled) {backgroundCursor(NO);backgroundEnabled=NO;}
    selected=-1;
}

void pet_hand_on_interrupt(void (*callback)(int)) {
    interrupted=callback;
}

static void stopForSessionChange(void) {
    if(!tick && lease<0)return;
    pet_hand_stop();
    if(interrupted)interrupted(lease<0?0:-2);
}

int pet_hand_toggle(const unsigned char *png, size_t len) {
    NSCAssert(NSThread.isMainThread,@"main thread required");
    if (tick || lease>=0) {pet_hand_stop();return lease<0?0:-1;}
    if (!frames) {
        NSImage *source=[[NSImage alloc] initWithData:[NSData dataWithBytes:png length:len]];
        if (!source.valid) return -1;
        frames=makeFrames(source);
    }
    if(!basePixels)basePixels=cursorSample(frames.firstObject);
    if(!basePixels)return -1;
    if (!beginRegistry()) return -1;
    backgroundEnabled=backgroundCursor(YES);
    if (!backgroundEnabled || !installResources(frames.firstObject)) {pet_hand_stop();return -1;}
    context=(HandContext){0};ownership=(HandOwnership){0};
    motion=(ToolMotion){0};input=(HandInput){0};selected=0;inspectAt=0;startEvents();
    refresh();
    tick=[NSTimer timerWithTimeInterval:1./120 repeats:YES block:^(NSTimer *timer){
        (void)timer;
        refresh();
    }];
    [NSRunLoop.mainRunLoop addTimer:tick forMode:NSRunLoopCommonModes];
    static dispatch_once_t once;
    dispatch_once(&once,^{
        [NSNotificationCenter.defaultCenter addObserverForName:NSApplicationWillTerminateNotification
            object:nil queue:nil usingBlock:^(NSNotification *n){(void)n;pet_hand_stop();}];
        for (NSString *name in @[NSWorkspaceWillSleepNotification,NSWorkspaceSessionDidResignActiveNotification])
            [NSWorkspace.sharedWorkspace.notificationCenter addObserverForName:name object:nil
                queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *n){(void)n;stopForSessionChange();}];
    });
    return 1;
}
#ifdef PET_NATIVE_CHECK
int pet_hand_check(void) {
    NSCursor *current=NSCursor.currentSystemCursor;
    if (!tick) return lease<0 && !backgroundEnabled && !matchesHand(current) ? 0 : -1;
    if (!tick.valid || !backgroundEnabled || !sameResource(installed,readResource(sessionArrow))) return -1;
    if (!matchesHand(current)) {
        if (!selectArrow()) return -1;
        current=NSCursor.currentSystemCursor;
        if (!matchesHand(current)) return -1;
    }
    // Read the system's image, not the source sprite or a window screenshot.
    NSBitmapImageRep *bitmap=[NSBitmapImageRep imageRepWithData:current.image.TIFFRepresentation];
    if (!bitmap) return -1;
    // Tools cover different parts of the palm. Compare the complete native
    // image with the selected frame, including the tool and sleeve.
    if (sameSymbol(current,frames.firstObject)) return 1;
    return selected>=0 && selected<(NSInteger)frames.count && sameSymbol(current,frames[selected]) ? 1:-1;
}
#endif
