#pragma once
#include <math.h>
typedef enum {
    HandNormal,HandPress,HandDrag,HandRelease,HandWait,
    HandRight,HandDouble,HandHold,HandScrollUp,HandScrollDown,HandHover,
    HandSearch,HandText,HandBlocked,HandGrow,HandShrink,HandSnack,
    HandPat,HandSlap,HandPocket,HandShake,HandGive,HandModes
} HandMode;
typedef struct {
    double x,y,stamp,moved,anchorX,anchorY,up,pressed,lastTap,twice;
    int down,drag,started,wasDrag;
} HandInput;

// Button tracking and the reveal animation run at the timer rate. Reading
// and rasterizing the system cursor only needs its own slower clock.
static int inspectCursor(double *next,double now,int changed) {
    if(!changed && now<*next)return 0;
    *next=now+1./32;
    return 1;
}

static HandMode hand_sample(HandInput *s,double x,double y,int down,double now) {
    double dx=x-s->x,dy=y-s->y,distance=hypot(dx,dy);
    if (!s->started || now-s->stamp>.5) {
        *s=(HandInput){.started=1,.moved=now,.up=-1,.lastTap=-1};
    } else if (distance>.2) {
        s->moved=now;
    }
    if (down && !s->down) {
        if (down==1 && !s->wasDrag && now-s->lastTap<.36 && hypot(x-s->anchorX,y-s->anchorY)<6)
            s->twice=now+.24;
        else s->twice=0;
        s->lastTap=down==1?now:-1;
        s->anchorX=x;s->anchorY=y;s->drag=0;s->pressed=now;
    }
    if (!down && s->down) {
        s->up=now;s->moved=now;s->wasDrag=s->drag;
    }
    if (down && hypot(x-s->anchorX,y-s->anchorY)>=4) s->drag=1;
    s->x=x;s->y=y;s->stamp=now;s->down=down;
    if (down&2) return HandRight;
    if (down && s->drag) return HandDrag;
    if (now<s->twice && !s->wasDrag) return HandDouble;
    if (down) return now-s->pressed>=.38?HandHold:HandPress;
    if (now-s->up<.17) return HandRelease;
    return now-s->moved>=12?HandSnack:HandNormal;
}

// Anchor to a position, not the last sample. Tiny corrections stay in the
// same control, while slow deliberate movement still leaves the anchor.
typedef struct {
    double x,y,since;
    HandMode candidate,active;
    int anchored;
} HandContext;
static HandMode stableContext(HandContext *s,HandMode hint,double x,double y,double now){
    double radius=s->active==HandNormal?4:9;
    if(!s->anchored || hypot(x-s->x,y-s->y)>radius){
        *s=(HandContext){.x=x,.y=y,.since=now,.candidate=hint,.anchored=1};
    }
    if(s->candidate!=hint){s->candidate=hint;s->since=now;}
    // An intermittent accessibility response must not retract a tool.
    double delay=s->active==HandNormal?.32:.48;
    if(now-s->since>=delay)s->active=hint;
    return s->active;
}

// If a foreground app repeatedly restores its own cursor, leave it in
// control until the pointer actually moves away.
typedef struct {double x,y,stamp;int strikes;} HandOwnership;
static int yieldCursor(HandOwnership *s,double x,double y,double now,int replaced){
    if(hypot(x-s->x,y-s->y)>14)*s=(HandOwnership){0};
    if(s->strikes>=2)return 1;
    if(replaced){
        if(!s->strikes || now-s->stamp>.75)*s=(HandOwnership){.x=x,.y=y,.stamp=now};
        s->strikes++;
    }
    return s->strikes>=2;
}
