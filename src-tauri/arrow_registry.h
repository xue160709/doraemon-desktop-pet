// Mousecape-style registration. Private WindowServer entry points are optional.
// Keep the original representations in the same login session as the override.
#import <sys/file.h>
#import <unistd.h>

typedef CGError (*ReadCursor)(int,const char *,CGSize *,CGPoint *,NSUInteger *,CGFloat *,CFArrayRef *);
typedef CGError (*WriteCursor)(int,const char *,bool,bool,CGSize,CGPoint,NSUInteger,CGFloat,CFArrayRef,int *);
typedef CGError (*RemoveCursor)(int,const char *,bool);
typedef CGError (*ActivateCursor)(int,const char *,int *);
static ReadCursor readCursor;
static WriteCursor writeCursor;
static RemoveCursor removeCursor;
static ActivateCursor activateCursor;
static int connection, lease=-1;

@interface HandResource : NSObject
@property NSSize size;
@property NSPoint hotspot;
@property NSUInteger count;
@property CGFloat interval;
@property(nonatomic,strong) NSArray *images;
@end
@implementation HandResource
@end

static NSArray<NSString *> *arrowNames(void) {
    return @[@"com.apple.coregraphics.ArrowS",@"com.apple.coregraphics.Arrow"];
}
static NSString *savedName(NSString *name) {
    return [@"com.chinesedora.desktoppet.saved." stringByAppendingString:name];
}
static BOOL beginRegistry(void) {
    if (lease>=0) return NO;
    int (*mainID)(void)=dlsym(RTLD_DEFAULT,"CGSMainConnectionID");
    readCursor=dlsym(RTLD_DEFAULT,"CGSCopyRegisteredCursorImages");
    writeCursor=dlsym(RTLD_DEFAULT,"CGSRegisterCursorWithImages");
    removeCursor=dlsym(RTLD_DEFAULT,"CGSRemoveRegisteredCursor");
    activateCursor=dlsym(RTLD_DEFAULT,"CGSSetRegisteredCursor");
    if (!mainID || !readCursor || !writeCursor || !removeCursor || !activateCursor) return NO;
    connection=mainID();
    NSString *path=[NSTemporaryDirectory() stringByAppendingPathComponent:@"com.chinesedora.hand.lock"];
    int fd=open(path.fileSystemRepresentation,O_CREAT|O_RDWR|O_CLOEXEC|O_NOFOLLOW,0600);
    if (fd<0) return NO;
    if (flock(fd,LOCK_EX|LOCK_NB)) {close(fd);return NO;}
    lease=fd;
    return YES;
}
static void endRegistry(void) {
    if (lease>=0) close(lease);
    lease=-1;
}
static HandResource *readResource(NSString *name) {
    CGSize size=CGSizeZero;
    CGPoint hot=CGPointZero;
    NSUInteger count=0;
    CGFloat duration=0;
    CFArrayRef images=NULL;
    CGError err=readCursor(connection,name.UTF8String,&size,&hot,&count,&duration,&images);
    NSArray *reps=CFBridgingRelease(images);
    if (err || !reps.count || !count) return nil;
    HandResource *resource=[HandResource new];
    resource.size=size;resource.hotspot=hot;resource.images=reps;
    resource.count=count;resource.interval=duration;
    return resource;
}
static BOOL writeResource(NSString *name, HandResource *resource) {
    int seed=0;
    // Never force an I-beam, resize handle or another app's custom cursor to change.
    return resource && !writeCursor(connection,name.UTF8String,true,false,
        resource.size,resource.hotspot,resource.count,resource.interval,
        (__bridge CFArrayRef)resource.images,&seed);
}
static BOOL sameResource(HandResource *a,HandResource *b) {
    if (!a || !b || !NSEqualSizes(a.size,b.size) || !NSEqualPoints(a.hotspot,b.hotspot) ||
        a.count!=b.count || a.interval!=b.interval || a.images.count!=b.images.count) return NO;
    for (NSUInteger i=0;i<a.images.count;i++) {
        CGImageRef x=(__bridge CGImageRef)a.images[i],y=(__bridge CGImageRef)b.images[i];
        if (CGImageGetWidth(x)!=CGImageGetWidth(y) || CGImageGetHeight(x)!=CGImageGetHeight(y)) return NO;
        NSData *lhs=CFBridgingRelease(CGDataProviderCopyData(CGImageGetDataProvider(x)));
        NSData *rhs=CFBridgingRelease(CGDataProviderCopyData(CGImageGetDataProvider(y)));
        if (![lhs isEqualToData:rhs]) return NO;
    }
    return YES;
}
static BOOL registeredHand(HandResource *r) {
    return r && NSEqualSizes(r.size,extent) && NSEqualPoints(r.hotspot,contact) && r.count==1;
}
static NSString *sessionArrow;
static HandResource *installed;
static BOOL selectArrow(void) {
    int seed=0;
    return sessionArrow && activateCursor(connection,sessionArrow.UTF8String,&seed)==0;
}
static BOOL restoreResources(void) {
    BOOL ok=YES;
    BOOL redraw=matchesHand(NSCursor.currentSystemCursor);
    for (NSString *name in arrowNames()) {
        NSString *backup=savedName(name);
        HandResource *saved=readResource(backup);
        if (!saved) continue;
        HandResource *live=readResource(name);
        if (!live) {ok=NO;continue;}
        // Don't overwrite a theme applied by someone else during this session.
        if (installed?sameResource(live,installed):registeredHand(live)) {
            if (!writeResource(name,saved) || !sameResource(saved,readResource(name))) {
                ok=NO;continue;
            }
            if (!sessionArrow) sessionArrow=name;
        }
        if (removeCursor(connection,backup.UTF8String,true) || readResource(backup)) ok=NO;
    }
    if (redraw && sessionArrow && !selectArrow()) [NSCursor.arrowCursor set];
    if (ok) {sessionArrow=nil;installed=nil;}
    return ok;
}
static BOOL installResources(NSCursor *base) {
    if (!restoreResources()) return NO;
    NSMutableDictionary *originals=[NSMutableDictionary dictionary];
    for (NSString *name in arrowNames()) {
        HandResource *resource=readResource(name);
        if (!resource) continue;
        if (registeredHand(resource)) return NO;
        originals[name]=resource;
        if (!sessionArrow) sessionArrow=name;
    }
    if (!originals.count) return NO;
    for (NSString *name in originals) {
        NSString *backup=savedName(name);
        if (!writeResource(backup,originals[name]) ||
            !sameResource(originals[name],readResource(backup))) return NO;
    }
    NSCursor *current=NSCursor.currentSystemCursor;
    HandResource *orig=originals[sessionArrow];
    BOOL isArrow=NSEqualSizes(current.image.size,orig.size) && NSEqualPoints(current.hotSpot,orig.hotspot);
    NSBitmapImageRep *rep=(NSBitmapImageRep *)base.image.representations.firstObject;
    HandResource *hand=[HandResource new];
    hand.size=extent;hand.hotspot=contact;hand.count=1;
    hand.images=@[(__bridge id)rep.CGImage];
    for (NSString *name in arrowNames()) {
        if (!originals[name]) continue;
        if (!writeResource(name,hand)) return NO;
        HandResource *check=readResource(name);
        if (!registeredHand(check)) return NO;
        if (!installed) installed=check;
        if (!sameResource(check,installed)) return NO;
    }
    return !isArrow || (selectArrow() && matchesHand(NSCursor.currentSystemCursor));
}
