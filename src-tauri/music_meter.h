// One writer on the audio thread. Publish only three RMS levels every 10 ms.
// The UI never receives samples, paths, titles or process identifiers.
#include <math.h>
#include <stdint.h>
#include <string.h>
#ifdef _WIN32
static volatile LONG64 levels;
#define PUBLISH(x) InterlockedExchange64(&levels,(x))
#define READ_LEVELS() InterlockedCompareExchange64(&levels,0,0)
#else
#include <stdatomic.h>
static _Atomic uint64_t levels;
#define PUBLISH(x) atomic_store(&levels,(x))
#define READ_LEVELS() atomic_load(&levels)
#endif
static struct {
    float low, body, a, b, sums[3];
    unsigned count, period;
    uint16_t serial;
} meter;
static void meter_reset(double rate) {
    memset(&meter,0,sizeof meter);
    meter.a=1-exp(-6.283185*300/rate);
    meter.b=1-exp(-6.283185*1400/rate);
    meter.period=(unsigned)(rate/100);
    PUBLISH(0);
}
static inline void meter_push(float x) {
    meter.low+=meter.a*(x-meter.low);
    meter.body+=meter.b*(x-meter.body);
    float mid=meter.body-meter.low, high=x-meter.body;
    meter.sums[0]+=meter.low*meter.low;
    meter.sums[1]+=mid*mid;
    meter.sums[2]+=high*high;
    if (++meter.count>=meter.period) {
        uint64_t packed=++meter.serial;
        for(int k=0;k<3;k++){
            packed=(packed<<16)|(uint16_t)fminf(65535,65535*sqrtf(meter.sums[k]/meter.count));
            meter.sums[k]=0;
        }
        PUBLISH(packed);
        meter.count=0;
    }
}
