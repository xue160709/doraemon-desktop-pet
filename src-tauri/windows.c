#define WIN32_LEAN_AND_MEAN
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#include <windows.h>
#include <shellapi.h>
#include <mmsystem.h>
#include <wchar.h>
#include <string.h>
#include "native.h"

static uint64_t ticks(FILETIME f) {
    return ((uint64_t)f.dwHighDateTime << 32) | f.dwLowDateTime;
}

static void foreground(PetSample *out) {
    HWND window = GetForegroundWindow();
    DWORD pid = 0;
    if (!window || !GetWindowThreadProcessId(window, &pid) || !pid) return;
    if (pid == GetCurrentProcessId()) {
        strcpy(out->app, "@self");
        return;
    }
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (process) {
        WCHAR path[1024];
        DWORD length = ARRAYSIZE(path);
        if (QueryFullProcessImageNameW(process, 0, path, &length)) {
            const WCHAR *base = wcsrchr(path, L'\\');
            WideCharToMultiByte(CP_UTF8, 0, base ? base+1 : path, -1,
                                out->app, sizeof(out->app), NULL, NULL);
        }
        CloseHandle(process);
    }
    if (window == GetShellWindow() || window == GetDesktopWindow()) {
        out->fullscreen = 0;
        return;
    }
    RECT r;
    MONITORINFO info = {0};
    info.cbSize = sizeof(info);
    HMONITOR screen = MonitorFromWindow(window, MONITOR_DEFAULTTONULL);
    if (screen && GetWindowRect(window, &r) && GetMonitorInfoW(screen, &info)) {
        RECT m = info.rcMonitor;
        out->fullscreen = r.left <= m.left && r.top <= m.top &&
                          r.right >= m.right && r.bottom >= m.bottom;
    }
}

void pet_sample(PetSample *out, int applications) {
    LASTINPUTINFO input = {sizeof(input), 0};
    if (GetLastInputInfo(&input)) {
        // Both values are 32-bit ticks. Modular subtraction survives rollover.
        DWORD elapsed = GetTickCount() - input.dwTime;
        if (elapsed < 0x80000000u) out->idle_seconds = (int)(elapsed / 1000);
    }
    ULONGLONG awake;
    if (QueryUnbiasedInterruptTime(&awake)) {
        int64_t slept = (int64_t)GetTickCount64() - (int64_t)(awake / 10000);
        out->slept_ms = slept > 0 ? slept : 0;
    }
    SYSTEM_POWER_STATUS power;
    if (GetSystemPowerStatus(&power)) {
        if (power.ACLineStatus <= 1) out->external_power = power.ACLineStatus;
        if (power.BatteryFlag != 255 && !(power.BatteryFlag & 128) && power.BatteryLifePercent <= 100)
            out->battery = power.BatteryLifePercent;
        out->saving = (power.SystemStatusFlag & 1) != 0;
    }
    FILETIME idle, kernel, user;
    if (GetSystemTimes(&idle, &kernel, &user)) {
        out->cpu_idle = ticks(idle);
        out->cpu_total = ticks(kernel) + ticks(user); // kernel includes idle
    }
    MEMORYSTATUSEX memory = {0};
    memory.dwLength = sizeof(memory);
    if (GlobalMemoryStatusEx(&memory)) out->memory_busy = memory.dwMemoryLoad >= 90;
    int displays = GetSystemMetrics(SM_CMONITORS);
    if (displays > 0) out->displays = displays;
    QUERY_USER_NOTIFICATION_STATE status;
    if (SUCCEEDED(SHQueryUserNotificationState(&status))) {
        out->quiet = status == QUNS_BUSY || status == QUNS_QUIET_TIME ||
                     status == QUNS_RUNNING_D3D_FULL_SCREEN || status == QUNS_PRESENTATION_MODE ||
                     status == QUNS_NOT_PRESENT;
    }
    if (applications) foreground(out);
}

// Only the current user's fixed app entry. Neither path nor arguments can be
// supplied from the webview. Never overwrite an unrelated registration.
int pet_login(int request) {
    const WCHAR *key = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const WCHAR *name = L"DoraemonDesktopPet";
    WCHAR expected[261] = {L'"'}, current[261] = {0};
    DWORD len = GetModuleFileNameW(NULL, expected+1, 259);
    if (!len || len >= 259) return -1;
    expected[len+1] = L'"';
    DWORD bytes = sizeof(current);
    LSTATUS result = RegGetValueW(HKEY_CURRENT_USER, key, name, RRF_RT_REG_SZ,
                                 NULL, current, &bytes);
    int active = result == ERROR_SUCCESS;
    if ((active && _wcsicmp(current, expected)) ||
        (!active && result != ERROR_FILE_NOT_FOUND)) return -1;
    if (request < 0 || request == active) return active;
    result = request ? RegSetKeyValueW(HKEY_CURRENT_USER, key, name, REG_SZ, expected,
                                      (len+3)*sizeof(WCHAR))
                     : RegDeleteKeyValueW(HKEY_CURRENT_USER, key, name);
    return result == ERROR_SUCCESS ? pet_login(-1) : -1;
}

// The Rust output worker owns a small queue. Waiting for a free block here
// keeps device I/O off the window thread and permits sample-accurate fades.
static HWAVEOUT device;
static HANDLE available;
static WAVEHDR blocks[PET_AUDIO_SLOTS];
static int16_t pcm[PET_AUDIO_SLOTS][PET_AUDIO_FRAMES];
static uint32_t next, prepared;

void pet_audio_close(void) {
    if (device) {
        waveOutReset(device);
        for (uint32_t i = 0; i < prepared; i++)
            waveOutUnprepareHeader(device, &blocks[i], sizeof(WAVEHDR));
        waveOutClose(device);
        device = NULL;
    }
    if (available) CloseHandle(available);
    available = NULL;
}

int pet_audio_open(uint32_t rate) {
    WAVEFORMATEX format = {WAVE_FORMAT_PCM, 1, rate, rate*2, 2, 16, 0};
    next = prepared = 0;
    available = CreateEventW(NULL, FALSE, FALSE, NULL);
    if (!available) return 0;
    if (waveOutOpen(&device, WAVE_MAPPER, &format, (DWORD_PTR)available, 0, CALLBACK_EVENT)) {
        device = NULL;
        pet_audio_close();
        return 0;
    }
    memset(blocks, 0, sizeof(blocks));
    for (; prepared < PET_AUDIO_SLOTS; prepared++) {
        WAVEHDR *block = &blocks[prepared];
        block->lpData = (LPSTR)pcm[prepared];
        block->dwBufferLength = sizeof(pcm[prepared]);
        if (waveOutPrepareHeader(device, block, sizeof(WAVEHDR))) {
            pet_audio_close();
            return 0;
        }
    }
    return 1;
}

int pet_audio_write(const int16_t *samples, uint32_t count) {
    if (!device || count != PET_AUDIO_FRAMES) return 0;
    WAVEHDR *block = &blocks[next];
    while (block->dwFlags & WHDR_INQUEUE) {
        if (WaitForSingleObject(available, 1000) != WAIT_OBJECT_0) return 0;
    }
    memcpy(block->lpData, samples, block->dwBufferLength);
    next = (next + 1) % PET_AUDIO_SLOTS;
    return waveOutWrite(device, block, sizeof(WAVEHDR)) == MMSYSERR_NOERROR;
}

// Observe Shell requests for attention on this process's own window. This
// needs no packaged identity or access to notification bodies.
#include <commctrl.h>
static volatile LONG alerts, listening;
static UINT shell_message;

static int pet_source(HWND window) {
    DWORD pid=0;
    if (!window || !GetWindowThreadProcessId(window,&pid) || !pid) return 0;
    HANDLE process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid);
    if (!process) return 0;
    WCHAR path[2048];
    DWORD n=ARRAYSIZE(path);
    BOOL ok=QueryFullProcessImageNameW(process,0,path,&n);
    CloseHandle(process);
    if (!ok) return 0;
    const WCHAR *name=wcsrchr(path,L'\\');
    name=name ? name+1 : path;
    if (!_wcsicmp(name,L"Weixin.exe") || !_wcsicmp(name,L"WeChat.exe")) return 5;
    if (!_wcsicmp(name,L"Feishu.exe") || !_wcsicmp(name,L"Lark.exe")) return 6;
    if (!_wcsicmp(name,L"Codex.exe")) return 1;
    if (!_wcsicmp(name,L"Claude.exe")) return 2;
    if (!_wcsicmp(name,L"Antigravity.exe")) return 3;
    if (!_wcsicmp(name,L"DeepSeek Harness.exe")) return 4;
    return 0;
}

static LRESULT CALLBACK attention_proc(HWND wnd,UINT msg,WPARAM wp,LPARAM lp,UINT_PTR id,DWORD_PTR data) {
    (void)data;
    if (msg==shell_message && wp==HSHELL_FLASH) {
        int app=pet_source((HWND)lp);
        LONG flag=app==5 ? 1 : app==6 ? 2 : 0;
        if (flag & listening) InterlockedOr(&alerts,flag);
    }
    if (msg==WM_NCDESTROY) {
        DeregisterShellHookWindow(wnd);
        RemoveWindowSubclass(wnd,attention_proc,id);
        InterlockedExchange(&listening,0);
    }
    return DefSubclassProc(wnd,msg,wp,lp);
}

void pet_subscribe(void *hwnd,int mask) {
    HWND wnd=(HWND)hwnd;
    if (mask==listening) return;
    if (mask && !listening) {
        shell_message=RegisterWindowMessageW(L"SHELLHOOK");
        if (!shell_message || !SetWindowSubclass(wnd,attention_proc,401,0)) return;
        if (!RegisterShellHookWindow(wnd)) {
            RemoveWindowSubclass(wnd,attention_proc,401);
            return;
        }
    } else if (!mask) {
        DeregisterShellHookWindow(wnd);
        RemoveWindowSubclass(wnd,attention_proc,401);
    }
    InterlockedAnd(&alerts,mask);
    InterlockedExchange(&listening,mask);
}

int pet_flashes(void) {
    if (!listening) return -1;
    int app=pet_source(GetForegroundWindow());
    return (int)InterlockedExchange(&alerts,0) | (app==5 ? 4 : app==6 ? 8 : 0);
}

struct TargetWindow { int source; HWND found; };
static BOOL CALLBACK search_window(HWND wnd,LPARAM param) {
    struct TargetWindow *t=(struct TargetWindow*)param;
    if (IsWindowVisible(wnd) && !GetWindow(wnd,GW_OWNER) && pet_source(wnd)==t->source) {
        t->found=wnd;
        return FALSE;
    }
    return TRUE;
}
int pet_activate(int source) {
    struct TargetWindow t={source,NULL};
    EnumWindows(search_window,(LPARAM)&t);
    if (!t.found) return 0;
    if (IsIconic(t.found)) ShowWindowAsync(t.found,SW_RESTORE);
    return SetForegroundWindow(t.found)!=0;
}

unsigned int pet_mouse_buttons(void) {
    return ((GetAsyncKeyState(VK_LBUTTON) & 0x8000) ? 1u : 0u)
         | ((GetAsyncKeyState(VK_RBUTTON) & 0x8000) ? 2u : 0u)
         | ((GetAsyncKeyState(VK_MBUTTON) & 0x8000) ? 4u : 0u);
}
