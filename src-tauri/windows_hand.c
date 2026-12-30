// Only the normal arrow is borrowed. Text, link, busy and resize cursors
// remain owned by Windows. All handles below belong to the guard process.
#define WIN32_LEAN_AND_MEAN
#define OEMRESOURCE
#include <windows.h>
#include <stdint.h>

static HCURSOR backup;
static HANDLE session;
static uint64_t installed;

static HCURSOR arrow(void) {
    return LoadCursorW(NULL, MAKEINTRESOURCEW(OCR_NORMAL));
}

// Detect a theme change during the session. Never restore over another
// cursor when the user has already replaced the hand.
static uint64_t fingerprint(HCURSOR cursor) {
    ICONINFO info = {0};
    if (!cursor || !GetIconInfo(cursor, &info)) return 0;
    BITMAP bm = {0};
    uint64_t result = 0;
    if (info.hbmColor && GetObjectW(info.hbmColor, sizeof(bm), &bm) &&
        bm.bmWidthBytes > 0 && bm.bmWidthBytes <= 4096 && bm.bmHeight > 0 && bm.bmHeight <= 1024) {
        LONG size = bm.bmWidthBytes * bm.bmHeight;
        BYTE *bits = HeapAlloc(GetProcessHeap(), 0, size);
        if (bits && GetBitmapBits(info.hbmColor, size, bits) == size) {
            result = 1 + info.xHotspot + 1024ull * info.yHotspot;
            for (LONG i = 0; i < size; ++i) result = result * 131 + bits[i];
        }
        if (bits) HeapFree(GetProcessHeap(), 0, bits);
    }
    if (info.hbmColor) DeleteObject(info.hbmColor);
    if (info.hbmMask) DeleteObject(info.hbmMask);
    return result;
}

static HCURSOR make_hand(const BYTE *rgba, UINT width) {
    // Respect the user's system pointer size. Supersample the baked model
    // into premultiplied BGRA including its translucent edge and shadow.
    int n = GetSystemMetrics(SM_CXCURSOR);
    if (n < 16 || n > 512) return NULL;
    BITMAPINFO bi = {0};
    bi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bi.bmiHeader.biWidth = n;
    bi.bmiHeader.biHeight = -n;
    bi.bmiHeader.biPlanes = 1;
    bi.bmiHeader.biBitCount = 32;
    bi.bmiHeader.biCompression = BI_RGB;
    BYTE *dst = NULL;
    ICONINFO icon = {0};
    icon.xHotspot = icon.yHotspot = (DWORD)MulDiv(n, 6, 44);
    icon.hbmColor = CreateDIBSection(NULL, &bi, DIB_RGB_COLORS, (void **)&dst, NULL, 0);
    icon.hbmMask = CreateBitmap(n, n, 1, 1, NULL);
    HCURSOR hand = NULL;
    if (dst && icon.hbmMask) {
        for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
            UINT r=0, g=0, b=0, a=0;
            for (int j=0; j<4; j++) for (int i=0; i<4; i++) {
                UINT u = (8*x+2*i+1)*width/(8*n);
                UINT v = (8*y+2*j+1)*width/(8*n);
                const BYTE *p = rgba+4*(v*width+u);
                r+=p[0]*p[3]; g+=p[1]*p[3]; b+=p[2]*p[3]; a+=p[3];
            }
            *dst++=(BYTE)(b/(255*16)); *dst++=(BYTE)(g/(255*16));
            *dst++=(BYTE)(r/(255*16)); *dst++=(BYTE)(a/16);
        }
        hand = (HCURSOR)CreateIconIndirect(&icon);
    }
    if (icon.hbmMask) DeleteObject(icon.hbmMask);
    if (icon.hbmColor) DeleteObject(icon.hbmColor);
    return hand;
}

int pet_arrow_stop(void) {
    int restored = 1;
    if (backup) {
        uint64_t current = fingerprint(arrow());
        if (!installed || current == installed) {
            // SetSystemCursor consumes the handle. Keep our own copy until
            // success and never reload/reset the entire system pointer scheme.
            restored = 0;
            for (int i = 0; i < 3 && !restored; i++) {
                HCURSOR copy = CopyCursor(backup);
                if (copy && SetSystemCursor(copy, OCR_NORMAL)) restored = 1;
                else Sleep(30);
            }
        }
        DestroyCursor(backup);
        backup = NULL;
    }
    installed = 0;
    if (session) CloseHandle(session);
    session = NULL;
    return restored;
}

int pet_arrow_start(const BYTE *rgba, UINT width) {
    if (!rgba || width != 176 || session) return 0;
    session = CreateMutexW(NULL, FALSE, L"Local\\ChineseDora.RoundCursor.v1");
    if (!session) return 0;
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        pet_arrow_stop();
        return 0;
    }
    HCURSOR original = arrow();
    if (!original || !(backup = CopyCursor(original))) {
        pet_arrow_stop();
        return 0;
    }
    HCURSOR hand = make_hand(rgba, width);
    if (!hand || !SetSystemCursor(hand, OCR_NORMAL)) {
        DestroyCursor(backup);
        backup = NULL;
        pet_arrow_stop();
        return 0;
    }
    installed = fingerprint(arrow());
    if (!installed) {
        pet_arrow_stop();
        return 0;
    }
    return 1;
}
