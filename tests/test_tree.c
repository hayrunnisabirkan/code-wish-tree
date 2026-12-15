/*
 * test_tree.c - Model ve render katmanları için birim testleri (unit tests).
 *
 * Harici bir test kütüphanesi kullanmıyoruz; küçük bir CHECK makrosu yeterli.
 * Çalıştırmak için:  make test
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "render.h"
#include "tree.h"

static int g_checks = 0;
static int g_failures = 0;

#define CHECK(cond)                                                          \
    do {                                                                     \
        g_checks++;                                                          \
        if (!(cond)) {                                                       \
            g_failures++;                                                    \
            fprintf(stderr, "%s:%d: BAŞARISIZ: %s\n", __FILE__, __LINE__, #cond); \
        }                                                                    \
    } while (0)

static void test_row_width(void)
{
    CHECK(tree_row_width(0) == 1);
    CHECK(tree_row_width(3) == 7);
    CHECK(tree_row_width(-1) == 0);
}

static void test_layout(void)
{
    TreeLayout l = tree_layout(10);

    CHECK(l.height == 10);
    CHECK(l.width == tree_row_width(9) + 2 * l.pad);
    CHECK(l.center == l.pad + 9);
    CHECK(l.trunk_width % 2 == 1);
    CHECK(l.trunk_width >= 3);
    CHECK(l.trunk_top == l.foliage_top + l.height);
    CHECK(l.rows == l.ground_row + 1);

    CHECK(tree_layout(1).height == TREE_MIN_HEIGHT);
    CHECK(tree_layout(999).height == TREE_MAX_HEIGHT);
}

static void test_foliage_shape(void)
{
    TreeLayout l = tree_layout(10);
    int bottom = l.foliage_top + l.height - 1;
    int x;
    int y;

    CHECK(tree_is_foliage(&l, l.center, l.foliage_top));
    CHECK(!tree_is_foliage(&l, l.center - 1, l.foliage_top));
    CHECK(!tree_is_foliage(&l, l.center, l.foliage_top - 1));
    CHECK(tree_is_foliage(&l, l.center - 9, bottom));
    CHECK(tree_is_foliage(&l, l.center + 9, bottom));
    CHECK(!tree_is_foliage(&l, l.center + 10, bottom));
    CHECK(!tree_is_foliage(&l, l.center, bottom + 1));

    /* Ağaç eksene göre simetrik olmalı. */
    for (y = 0; y < l.rows; y++) {
        for (x = 0; x <= l.center; x++) {
            int mirror = 2 * l.center - x;
            CHECK(tree_is_foliage(&l, x, y) == tree_is_foliage(&l, mirror, y));
        }
    }
}

static void test_trunk(void)
{
    TreeLayout l = tree_layout(12);

    CHECK(tree_is_trunk(&l, l.center, l.trunk_top));
    CHECK(tree_is_trunk(&l, l.center + l.trunk_width / 2, l.trunk_top));
    CHECK(!tree_is_trunk(&l, l.center + l.trunk_width / 2 + 1, l.trunk_top));
    CHECK(!tree_is_trunk(&l, l.center, l.trunk_top - 1));
    CHECK(!tree_is_trunk(&l, l.center, l.ground_row));
}

static void test_lights(void)
{
    int lights = 0;
    int x;
    int y;

    CHECK(tree_is_light(42, 5, 7) == tree_is_light(42, 5, 7)); /* deterministik */
    for (y = 0; y < 100; y++) {
        for (x = 0; x < 100; x++) {
            lights += tree_is_light(2027, x, y);
        }
    }
    /* Hedef ~%16; karma fonksiyonu makul bir dağılım vermeli. */
    CHECK(lights > 1000 && lights < 2200);
}

static void test_xorshift(void)
{
    uint32_t state = 0;
    uint32_t a = xorshift32(&state);
    uint32_t b = xorshift32(&state);

    CHECK(a != 0);
    CHECK(b != 0);
    CHECK(a != b);
}

static void test_utf8_width(void)
{
    CHECK(utf8_width("") == 0);
    CHECK(utf8_width("abc") == 3);
    CHECK(utf8_width("Yıl") == 3);
    CHECK(utf8_width("Mutlu Yıllar 2027!") == 18);
    CHECK(utf8_width("çğüşöİ") == 6);
}

static void test_scene(void)
{
    Scene s;
    const TreeLayout *l;
    int x;
    int y;
    unsigned long frame;
    int ok = 1;

    CHECK(scene_init(NULL, 8, 1) == -1);
    CHECK(scene_init(&s, 8, 123) == 0);
    l = &s.layout;

    scene_step(&s, 0);
    CHECK(scene_cell(&s, l->center, l->star_row)->ch == '*');
    CHECK(scene_cell(&s, l->center, l->trunk_top)->ch == '#');
    CHECK(scene_cell(&s, 0, l->ground_row)->ch == '_');
    CHECK(scene_cell(&s, -1, 0) == NULL);
    CHECK(scene_cell(&s, l->width, 0) == NULL);

    for (y = 0; y < l->rows; y++) {
        for (x = 0; x < l->width; x++) {
            if (tree_is_foliage(l, x, y) && scene_cell(&s, x, y)->ch == ' ') {
                ok = 0; /* yapraklarda boşluk olmamalı */
            }
        }
    }
    CHECK(ok);

    /* Kar taneleri 500 kare boyunca tuvalin içinde kalmalı. */
    ok = 1;
    for (frame = 1; frame <= 500; frame++) {
        int i;
        scene_step(&s, frame);
        for (i = 0; i < s.flake_count; i++) {
            const Flake *f = &s.flakes[i];
            if (f->x < 0 || f->x >= l->width || f->y < 0 || f->y >= l->ground_row) {
                ok = 0;
            }
        }
    }
    CHECK(ok);
    scene_free(&s);
}

static void test_render(void)
{
    Scene s;
    size_t cap;
    size_t len;
    char *buf;
    int lines = 0;
    size_t i;

    CHECK(scene_init(&s, 6, 7) == 0);
    scene_step(&s, 0);
    cap = render_capacity(&s.layout, "Mutlu Yıllar 2027!");
    buf = malloc(cap + 1);
    CHECK(buf != NULL);
    if (buf == NULL) {
        scene_free(&s);
        return;
    }

    len = render_scene(&s, "Mutlu Yıllar 2027!", 0, buf, cap);
    buf[len] = '\0';
    CHECK(strstr(buf, "Mutlu Yıllar 2027!") != NULL);
    CHECK(strchr(buf, '\x1b') == NULL); /* renksiz modda kaçış kodu yok */
    for (i = 0; i < len; i++) {
        lines += buf[i] == '\n';
    }
    CHECK(lines == s.layout.rows + 1);

    len = render_scene(&s, "Mutlu Yıllar 2027!", 1, buf, cap);
    CHECK(len < cap); /* kapasite hesabı yeterli olmalı */
    buf[len] = '\0';
    CHECK(strchr(buf, '\x1b') != NULL);

    /* Küçük tampon verilse bile taşma olmamalı. */
    CHECK(render_scene(&s, "x", 1, buf, 10) == 10);

    free(buf);
    scene_free(&s);
}

int main(void)
{
    test_row_width();
    test_layout();
    test_foliage_shape();
    test_trunk();
    test_lights();
    test_xorshift();
    test_utf8_width();
    test_scene();
    test_render();

    if (g_failures > 0) {
        fprintf(stderr, "\n%d / %d kontrol BAŞARISIZ\n", g_failures, g_checks);
        return EXIT_FAILURE;
    }
    printf("Tüm testler geçti (%d kontrol)\n", g_checks);
    return EXIT_SUCCESS;
}
