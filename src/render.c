/*
 * render.c - Hücre ızgarasını ANSI renkli metne dönüştürür.
 */
#include "render.h"

#include <string.h>

/* 256 renk ANSI kodları: ESC[38;5;<n>m ön plan rengini seçer. */
static const char *const COLOR_CODES[COLOR_COUNT] = {
    [COLOR_DEFAULT]   = "\x1b[0m",
    [COLOR_LEAF]      = "\x1b[0;38;5;34m",
    [COLOR_LEAF_DARK] = "\x1b[0;38;5;28m",
    [COLOR_TRUNK]     = "\x1b[0;38;5;94m",
    [COLOR_STAR]      = "\x1b[1;38;5;220m",
    [COLOR_SNOW]      = "\x1b[0;38;5;255m",
    [COLOR_RED]       = "\x1b[1;38;5;196m",
    [COLOR_YELLOW]    = "\x1b[1;38;5;226m",
    [COLOR_BLUE]      = "\x1b[1;38;5;39m",
    [COLOR_MAGENTA]   = "\x1b[1;38;5;201m",
    [COLOR_CYAN]      = "\x1b[1;38;5;51m",
};

#define LONGEST_COLOR_CODE 16

/* Taşmaya (overflow) karşı korumalı basit bir yazıcı. */
typedef struct {
    char *buf;
    size_t len;
    size_t cap;
} Writer;

static void put_bytes(Writer *w, const char *s, size_t n)
{
    if (w->len + n > w->cap) {
        n = w->cap - w->len; /* sığmayan kısmı kesiyoruz, asla taşmıyoruz */
    }
    memcpy(w->buf + w->len, s, n);
    w->len += n;
}

static void put_str(Writer *w, const char *s)
{
    put_bytes(w, s, strlen(s));
}

static void put_char(Writer *w, char c)
{
    put_bytes(w, &c, 1);
}

size_t render_capacity(const TreeLayout *layout, const char *message)
{
    size_t per_cell = LONGEST_COLOR_CODE + 1;
    size_t grid = (size_t)layout->rows * ((size_t)layout->width * per_cell + LONGEST_COLOR_CODE + 2);
    size_t msg = (message ? strlen(message) : 0) + (size_t)layout->width + 2 * LONGEST_COLOR_CODE + 2;
    return grid + msg;
}

size_t render_scene(const Scene *scene, const char *message, int use_color,
                    char *out, size_t capacity)
{
    const TreeLayout *l = &scene->layout;
    Writer w = { out, 0, capacity };
    int x;
    int y;

    for (y = 0; y < l->rows; y++) {
        Color current = COLOR_DEFAULT;

        for (x = 0; x < l->width; x++) {
            const Cell *c = scene_cell(scene, x, y);

            /* Renk kodunu sadece renk değiştiğinde yazmak çıktıyı ciddi küçültür. */
            if (use_color && c->color != current) {
                put_str(&w, COLOR_CODES[c->color]);
                current = c->color;
            }
            put_char(&w, c->ch);
        }
        if (use_color && current != COLOR_DEFAULT) {
            put_str(&w, COLOR_CODES[COLOR_DEFAULT]);
        }
        put_char(&w, '\n');
    }

    if (message != NULL && message[0] != '\0') {
        size_t msg_width = utf8_width(message);
        size_t pad = msg_width < (size_t)l->width ? ((size_t)l->width - msg_width) / 2 : 0;

        while (pad-- > 0) {
            put_char(&w, ' ');
        }
        if (use_color) {
            put_str(&w, COLOR_CODES[COLOR_STAR]);
        }
        put_str(&w, message);
        if (use_color) {
            put_str(&w, COLOR_CODES[COLOR_DEFAULT]);
        }
        put_char(&w, '\n');
    }
    return w.len;
}
