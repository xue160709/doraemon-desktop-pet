#import <ApplicationServices/ApplicationServices.h>

// Only ask for roles and busy state. Never read labels, contents, URLs or keystrokes.
static id handAttribute(AXUIElementRef element,CFStringRef name) {
    CFTypeRef v=NULL;
    if (AXUIElementCopyAttributeValue(element,name,&v)!=kAXErrorSuccess) return nil;
    return CFBridgingRelease(v);
}
static HandMode roleMode(NSString *role,NSString *subrole,BOOL busy) {
    if (busy || [role isEqual:@"AXProgressIndicator"] || [role isEqual:@"AXBusyIndicator"]) return HandWait;
    if ([subrole isEqual:@"AXSearchField"] || [role isEqual:@"AXSearchField"]) return HandSearch;
    if ([role isEqual:@"AXTextField"] || [role isEqual:@"AXTextArea"] || [role isEqual:@"AXComboBox"]) return HandText;
    if ([role isEqual:@"AXButton"] || [role isEqual:@"AXLink"] || [role isEqual:@"AXPopUpButton"]) return HandHover;
    return HandNormal;
}
static HandMode roleAt(CGPoint point) {
    if (!AXIsProcessTrusted()) return HandNormal;
    AXUIElementRef root=AXUIElementCreateSystemWide(),item=NULL;
    AXUIElementSetMessagingTimeout(root,.06);
    AXUIElementCopyElementAtPosition(root,point.x,point.y,&item);
    CFRelease(root);
    HandMode result=HandNormal;
    for(int i=0;item && i<3;i++) {
        AXUIElementSetMessagingTimeout(item,.06);
        NSString *role=handAttribute(item,kAXRoleAttribute);
        NSString *sub=handAttribute(item,kAXSubroleAttribute);
        id busy=handAttribute(item,CFSTR("AXElementBusy"));
        HandMode candidate=roleMode(role,sub,[busy isEqual:@YES]);
        if(candidate!=HandNormal && (result==HandNormal || candidate==HandSearch || candidate==HandWait))result=candidate;
        id parent=(result==HandNormal || result==HandText)?handAttribute(item,kAXParentAttribute):nil;
        CFRelease(item);item=parent?CFBridgingRetain(parent):NULL;
    }
    if(item) CFRelease(item);
    return result;
}
static BOOL rolePending;
static NSUInteger generation;
static NSPoint rolePoint;
static double nextRole;
static HandMode roleHint;
static void updateRole(NSPoint p,double now) {
    if (hypot(rolePoint.x-p.x,rolePoint.y-p.y)>9) roleHint=HandNormal;
    if (rolePending || now<nextRole || now-input.moved<.085) return;
    rolePending=YES;nextRole=now+.32;
    NSUInteger token=generation;
    CGPoint point=CGPointMake(p.x,NSMaxY(NSScreen.screens.firstObject.frame)-p.y);
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
        HandMode found=roleAt(point);
        dispatch_async(dispatch_get_main_queue(),^{
            rolePending=NO;
            if(token==generation && hypot(input.x-p.x,input.y-p.y)<=6){rolePoint=p;roleHint=found;}
        });
    });
}
static BOOL sameShape(NSCursor *a,NSCursor *b) {
    return a && b && NSEqualSizes(a.image.size,b.image.size) && NSEqualPoints(a.hotSpot,b.hotSpot);
}
// Some system cursors share a hotspot and canvas. Compare their actual pixels too.
static NSData *cursorSample(NSCursor *c) {
    unsigned char pixels[88*88*4]={0};
    CGColorSpaceRef space=CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx=CGBitmapContextCreate(pixels,88,88,8,352,space,(CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    if (!ctx) return nil;
    NSImageRep *rep=c.image.representations.firstObject;
    CGImageRef image=[rep isKindOfClass:NSBitmapImageRep.class]?((NSBitmapImageRep *)rep).CGImage:
        [c.image CGImageForProposedRect:NULL context:nil hints:nil];
    if (image) CGContextDrawImage(ctx,CGRectMake(0,0,88,88),image);
    CGContextRelease(ctx);
    return image?[NSData dataWithBytes:pixels length:sizeof(pixels)]:nil;
}
static BOOL sameSymbol(NSCursor *a,NSCursor *b) {
    return sameShape(a,b) && [cursorSample(a) isEqualToData:cursorSample(b)];
}
static HandMode systemHint(NSCursor *cursor) {
    if(sameShape(cursor,NSCursor.IBeamCursor) || sameShape(cursor,NSCursor.IBeamCursorForVerticalLayout))return HandText;
    if(sameShape(cursor,NSCursor.pointingHandCursor))return HandHover;
    if(sameSymbol(cursor,NSCursor.operationNotAllowedCursor))return HandBlocked;
    if(sameSymbol(cursor,NSCursor.dragCopyCursor) || sameSymbol(cursor,NSCursor.dragLinkCursor))return HandDrag;
    if(@available(macOS 15.0,*)){
        if(sameSymbol(cursor,NSCursor.zoomInCursor))return HandGrow;
        if(sameSymbol(cursor,NSCursor.zoomOutCursor))return HandShrink;
    }
    return HandNormal;
}
static id globalHandEvents,localHandEvents;
static HandMode pulseMode,cueMode,prizeMode;
static double pulseStart,pulseEnd,cueStart,cueEnd;
static void handPulse(HandMode mode,double length) {
    double now=NSProcessInfo.processInfo.systemUptime;
    if((mode==HandScrollUp || mode==HandScrollDown) && now<pulseEnd &&
       (pulseMode==HandScrollUp || pulseMode==HandScrollDown))return;
    pulseStart=now;pulseEnd=now+length;pulseMode=mode;
    inspectAt=0;
}
static void handEvent(NSEvent *e) {
    if(e.type==NSEventTypeScrollWheel) {
        double d=e.scrollingDeltaY;
        if(fabs(d)<.01)return;
        BOOL zoom=(e.modifierFlags & NSEventModifierFlagCommand)!=0;
        handPulse(zoom?(d>0?HandGrow:HandShrink):(d>0?HandScrollUp:HandScrollDown),zoom?.45:.19);
    } else if(e.type==NSEventTypeMagnify) {
        if(fabs(e.magnification)>.0001)handPulse(e.magnification>0?HandGrow:HandShrink,.48);
    } else if(e.type==NSEventTypeRightMouseDown) handPulse(HandRight,.22);
    else if(e.type==NSEventTypeLeftMouseDown && e.clickCount==2) handPulse(HandDouble,.24);
}
static void startEvents(void) {
    generation++;roleHint=HandNormal;nextRole=pulseEnd=cueEnd=0;
    NSEventMask mask=NSEventMaskScrollWheel|NSEventMaskMagnify|NSEventMaskRightMouseDown|NSEventMaskLeftMouseDown;
    globalHandEvents=[NSEvent addGlobalMonitorForEventsMatchingMask:mask handler:^(NSEvent *e){handEvent(e);}];
    localHandEvents=[NSEvent addLocalMonitorForEventsMatchingMask:mask handler:^NSEvent *(NSEvent *e){handEvent(e);return e;}];
}
static void stopEvents(void) {
    generation++;
    if(globalHandEvents)[NSEvent removeMonitor:globalHandEvents];
    if(localHandEvents)[NSEvent removeMonitor:localHandEvents];
    globalHandEvents=localHandEvents=nil;
}
void pet_hand_cue(int kind,int prize) {
    if(!tick)return;
    static const HandMode cues[]={HandNormal,HandGive,HandPat,HandSlap,HandPocket,HandShake,HandPress,
        HandWait,HandSearch,HandText,HandBlocked,HandGrow,HandShrink,HandDrag,HandSnack,HandHover};
    if(kind<0 || (size_t)kind>=sizeof(cues)/sizeof(cues[0]))return;
    const double lengths[]={0,.42,.65,.32,.46,.68,.20};
    if(kind>=7)ownership=(HandOwnership){0};
    cueMode=cues[kind];cueStart=NSProcessInfo.processInfo.systemUptime;
    inspectAt=0;
    cueEnd=cueStart+(kind>=7?2.2:lengths[kind]);
    if(cueMode==HandPocket){
        // The pet and the cursor share one draw. A preview never starts a walk.
        prizeMode=(prize>=7 && prize<=14)?cues[prize]:HandNormal;
    }
}
