/*
 * term.c - Terminal kontrolü (Windows + POSIX).
 */
#ifndef _WIN32
#define _POSIX_C_SOURCE 200809L /* nanosleep için; tüm #include'lardan önce olmalı */
#endif

#include "term.h"

#include <stdio.h>

#ifdef _WIN32
#include <windows.h>
#ifndef ENABLE_VIRTUAL_TERMINAL_PROCESSING
#define ENABLE_VIRTUAL_TERMINAL_PROCESSING 0x0004
#endif
#else
#include <time.h>
#endif

void term_init(void)
{
#ifdef _WIN32
    /* Windows 10+ terminali ANSI kodlarını ancak bu mod açılınca anlar. */
    HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE);
    DWORD mode = 0;
    if (out != INVALID_HANDLE_VALUE && GetConsoleMode(out, &mode)) {
        SetConsoleMode(out, mode | ENABLE_VIRTUAL_TERMINAL_PROCESSING);
    }
    SetConsoleOutputCP(CP_UTF8); /* "Yıllar" gibi Türkçe karakterler için */
#endif
    fputs("\x1b[?25l" /* imleci gizle */
          "\x1b[2J"   /* ekranı temizle */
          "\x1b[H",   /* sol üst köşeye git */
          stdout);
    fflush(stdout);
}

void term_restore(void)
{
    fputs("\x1b[0m\x1b[?25h", stdout);
    fflush(stdout);
}

void term_home(void)
{
    fputs("\x1b[H", stdout);
}

void term_sleep_ms(int milliseconds)
{
    if (milliseconds <= 0) {
        return;
    }
#ifdef _WIN32
    Sleep((DWORD)milliseconds);
#else
    {
        struct timespec ts;
        ts.tv_sec = milliseconds / 1000;
        ts.tv_nsec = (long)(milliseconds % 1000) * 1000000L;
        /* Ctrl+C gelirse uyku erken biter; bu bizim işimize gelir. */
        nanosleep(&ts, NULL);
    }
#endif
}
