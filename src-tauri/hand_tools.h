// Small native cursor details. Geometry is in 44-point cursor coordinates.
static NSColor *ink(unsigned rgb) {
    return [NSColor colorWithSRGBRed:(rgb>>16)/255. green:((rgb>>8)&255)/255. blue:(rgb&255)/255. alpha:1];
}
static void dot(double x,double y,double w,double h,unsigned rgb){
    [ink(rgb) setFill];
    [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(x-w/2,y-h/2,w,h)] fill];
}
static void line(double x,double y,double a,double b,double width,unsigned rgb){
    NSBezierPath *p=[NSBezierPath bezierPath];p.lineWidth=width;p.lineCapStyle=NSLineCapStyleRound;
    [p moveToPoint:NSMakePoint(x,y)];[p lineToPoint:NSMakePoint(a,b)];
    [ink(rgb) setStroke];[p stroke];
}
static void tool(HandMode mode,double phase){
    const unsigned gold=0xffba35,red=0xef4747,navy=0x24486a,white=0xffffff;
    switch(mode) {
        case HandWait: {
            line(17,19,26,7,3.5,0xb47019);line(17,18,26,6,2,gold);
            double a=cos(phase*2*M_PI)*12,b=sin(phase*2*M_PI)*3;
            line(26-a,7-b,26+a,7+b,4,0xc88722);
            line(26-a,6-b,26+a,6+b,3,0xffcf47);
            dot(26,6,5,5,gold);dot(25.5,5,2,1,white);break;
        }
        case HandSearch:
            line(16,21,24,13,5,navy);line(16,21,24,13,2.4,gold);
            dot(28,10,18,18,navy);dot(28,10,14,14,0x80d8ed);
            line(25,9,28,6,2.5,white);break;
        case HandText:
            line(9,9,27,26,5.5,0xa26620);line(10,9,27,25,4.4,gold);
            line(7,7,10,10,3,0xf4d29c);line(6,6,7,7,1.8,navy);
            line(24,23,25,24,5,0xacbfcc);line(26,25,28,27,5,0xff797d);break;
        case HandBlocked:
            line(17,21,26,9,3,navy);dot(27,10,20,20,white);dot(27,10,18,18,red);
            line(22,10,32,10,3.4,white);break;
        case HandGrow: case HandShrink:{
            unsigned color=mode==HandGrow?0xe65261:0x1686c2;
            line(16,20,28,9,7,color);line(19,19,26,12,2,0xffdb69);
            dot(28,10,18,18,color);dot(28,10,13,13,0xffef9b);
            line(24,10,32,10,2.2,navy);
            if(mode==HandGrow)line(28,6,28,14,2.2,navy);
            break;
        }
        case HandDrag:
            line(12,12,20,20,4,0xa96025);line(12,11,20,19,2,0xffba48);
            dot(11,11,10,10,0xe64042);
            line(2.5,12,12,2.5,3,0xb12d42);line(2,11,11,2,1.8,0xff7070);break;
        case HandSnack:
            dot(25,13,22,12,0xa35421);dot(25,11,22,11,0x692e27);
            dot(25,9,23,11,0xe69537);dot(25,8,20,9,0xc67025);
            line(20,7,24,6,1.5,0xffbe63);break;
        case HandSlap: case HandGive:
            line(8,2,10,5,1.8,gold);line(2,10,5,11,1.8,gold);line(3,3,6,6,2,gold);break;
        default:break;
    }
}
static int phaseCount(HandMode m){
    switch(m){
        case HandRelease:return 10;
        case HandWait:return 16;
        case HandDouble:case HandPocket:case HandPat:case HandShake:return 12;
        case HandScrollUp:case HandScrollDown:case HandSlap:case HandGive:return 8;
        default:return 1;
    }
}
// The hand stays pinned to the hotspot. Only the prop travels from the palm.
static void revealTool(HandMode mode,double phase,double progress,CGContextRef ctx){
    if(progress>=1){tool(mode,phase);return;}
    double u=progress*progress*(3-2*progress);
    double lift=sin(M_PI*u), scale=.16+.84*u+.18*lift+.075*pow(sin(M_PI*progress),2)*u;
    double angle=mode==HandText || mode==HandDrag ? -.42 : .5;
    CGContextSaveGState(ctx);
    CGContextSetAlpha(ctx,MIN(1,u*1.7));
    CGContextBeginTransparencyLayer(ctx,NULL);
    CGContextTranslateCTM(ctx,16+3*(1-u)-2*lift,16+6*(1-u)-3.6*lift);
    CGContextRotateCTM(ctx,angle*(1-u));
    CGContextScaleCTM(ctx,scale,scale);
    CGContextTranslateCTM(ctx,-16,-16);
    tool(mode,phase);
    CGContextEndTransparencyLayer(ctx);
    CGContextRestoreGState(ctx);
}
static void poseHand(HandMode mode,double phase,double progress,NSAffineTransform *t){
    double along=1,across=1,angle=0;
    switch (mode) {
        case HandPress:along=.82;across=1.10;break;
        case HandHold:along=.73;across=1.14;break;
        case HandRelease:along=1+.19*sin(phase*M_PI*2)*exp(-2.8*phase);across=2-along;break;
        case HandDrag:along=1.22;across=.9;break;
        case HandRight:angle=-19;along=.95;break;
        case HandDouble:along=1-.25*pow(sin(phase*M_PI*2),2);across=1+(1-along)*.45;break;
        case HandScrollUp:case HandScrollDown:angle=(mode==HandScrollDown?14:-14)*sin(phase*M_PI);break;
        case HandHover:angle=-10;along=1.05;break;
        case HandPat:angle=15*sin(phase*2*M_PI);along=.92;break;
        case HandSlap:along=1-.28*sin(phase*M_PI);across=1+(1-along)*.48;break;
        case HandGive:along=.55+.45*phase;across=along;break;
        case HandPocket:along=across=1-.66*sin(phase*M_PI);break;
        case HandShake:angle=5*sin(phase*2*M_PI);break;
        default:break;
    }
    double u=progress*progress*(3-2*progress);
    along=1+(along-1)*u;across=1+(across-1)*u;angle*=u;
    [t rotateByDegrees:45+angle];[t scaleXBy:along yBy:across];[t rotateByDegrees:-45];
}
