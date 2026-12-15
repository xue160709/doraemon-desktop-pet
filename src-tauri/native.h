#pragma once
#include <stdint.h>

// Keep in sync with RawSample in src/computer.rs. All flags use -1 for unknown.
// The platform writes only known fields. No window titles or input contents.
typedef struct {
    uint64_t cpu_idle, cpu_total;
    int64_t slept_ms;
    int32_t idle_seconds, battery, external_power, saving, hot;
    int32_t memory_busy, fullscreen, quiet, displays;
    char app[256];
} PetSample;

void pet_sample(PetSample *out, int applications);
// -1 reads only, 0 disables, 1 enables. Result: off/on/needs approval/unavailable.
int pet_login(int request);
// Application activity. The badge mask uses bit 0 for WeChat and bit 1 for Feishu.
int pet_activate(int source);
#ifdef __APPLE__
void pet_badges(int mask,int32_t *out);
void pet_access(void);
int pet_music(void);
void pet_cursor(double *x, double *y);
int pet_writable_volume(const char *path);
// Calls fill serially until it returns zero. No callback can outlive run.
typedef int (*PetAudioFill)(void *context, int16_t *samples, uint32_t count);
int pet_audio_run(uint32_t rate, PetAudioFill fill, void *context);
#else
void pet_subscribe(void *hwnd,int mask);
int pet_flashes(void);
enum { PET_AUDIO_FRAMES = 192, PET_AUDIO_SLOTS = 8 };
int pet_audio_open(uint32_t rate);
int pet_audio_write(const int16_t *samples, uint32_t count);
void pet_audio_close(void);
#endif
