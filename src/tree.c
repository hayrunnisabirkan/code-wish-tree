/*
 * tree.c - Ağacın geometrisi ve animasyon durumu.
 *
 * Fikir: Ağacın yaprakları, bir C kodu parçasının karakterlerinden oluşur.
 * Yani ağaç kelimenin tam anlamıyla "kodla yazılmış" olur.
 */
#include "tree.h"

#include <stdlib.h>
#include <string.h>

/* Yapraklarda sırayla kullanılacak kod (boşluk içermez ki ağaç dolu görünsün). */
static const char LEAF_CODE[] =
    "for(i=0;i<2027;i++){wish[i]=hope;}"
    "while(alive){learn();build();share();}"
    "printf(\"MutluYillar!\");return(0);";

#define LIGHT_PERCENT 16        /* yaprakların yaklaşık %16'sı ışık olur */
#define FRAMES_PER_TWINKLE 3    /* ışıklar her 3 karede bir değişir     */
#define FRAMES_PER_SNOW_STEP 2  /* kar her 2 karede bir satır düşer     */
#define FRAMES_PER_STAR_BLINK 4

static const Color LIGHT_COLORS[] = {
    COLOR_RED, COLOR_YELLOW, COLOR_BLUE, COLOR_MAGENTA, COLOR_CYAN
};
#define LIGHT_COLOR_COUNT ((uint32_t)(sizeof LIGHT_COLORS / sizeof LIGHT_COLORS[0]))

uint32_t xorshift32(uint32_t *state)
{
    uint32_t x = *state;
    if (x == 0) {
        x = 0x9E3779B9u; /* xorshift 0 ile başlarsa sonsuza dek 0 üretir */
    }
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *state = x;
    return x;
}

uint32_t hash_cell(uint32_t seed, int x, int y)
{
    /* FNV-1a benzeri karıştırma + son bir "avalanche" adımı. */
    uint32_t h = seed ^ 0x811C9DC5u;
    h = (h ^ (uint32_t)x) * 0x01000193u;
    h = (h ^ (uint32_t)y) * 0x01000193u;
    h ^= h >> 15;
    h *= 0x2C1B3C6Du;
    h ^= h >> 12;
    return h;
}

int tree_row_width(int row)
{
    return row < 0 ? 0 : 2 * row + 1;
}

TreeLayout tree_layout(int height)
{
    TreeLayout l;

    if (height < TREE_MIN_HEIGHT) {
        height = TREE_MIN_HEIGHT;
    } else if (height > TREE_MAX_HEIGHT) {
        height = TREE_MAX_HEIGHT;
    }

    l.height = height;
    l.pad = 6;
    l.width = tree_row_width(height - 1) + 2 * l.pad;
    l.center = l.pad + height - 1;

    l.trunk_width = height / 4;
    if (l.trunk_width % 2 == 0) {
        l.trunk_width++; /* tek sayı olmalı ki eksene göre simetrik dursun */
    }
    if (l.trunk_width < 3) {
        l.trunk_width = 3;
    }
    l.trunk_height = height / 6;
    if (l.trunk_height < 2) {
        l.trunk_height = 2;
    }

    l.star_row = 1; /* 0. satır kar için gökyüzü boşluğu */
    l.foliage_top = l.star_row + 1;
    l.trunk_top = l.foliage_top + height;
    l.ground_row = l.trunk_top + l.trunk_height;
    l.rows = l.ground_row + 1;
    return l;
}

int tree_is_foliage(const TreeLayout *layout, int x, int y)
{
    int row = y - layout->foliage_top;
    if (row < 0 || row >= layout->height) {
        return 0;
    }
    return abs(x - layout->center) <= row;
}

int tree_is_trunk(const TreeLayout *layout, int x, int y)
{
    if (y < layout->trunk_top || y >= layout->trunk_top + layout->trunk_height) {
        return 0;
    }
    return abs(x - layout->center) <= layout->trunk_width / 2;
}

int tree_is_light(uint32_t seed, int x, int y)
{
    return hash_cell(seed, x, y) % 100u < LIGHT_PERCENT;
}

static void respawn_flake(Scene *scene, Flake *flake, int any_row)
{
    const TreeLayout *l = &scene->layout;
    flake->x = (int)(xorshift32(&scene->rng) % (uint32_t)l->width);
    flake->y = any_row ? (int)(xorshift32(&scene->rng) % (uint32_t)l->ground_row) : 0;
}

int scene_init(Scene *scene, int height, uint32_t seed)
{
    size_t cell_count;
    int i;

    if (scene == NULL) {
        return -1;
    }

    memset(scene, 0, sizeof *scene);
    scene->layout = tree_layout(height);
    scene->seed = seed;
    scene->rng = seed ? seed : 1u;

    cell_count = (size_t)scene->layout.rows * (size_t)scene->layout.width;
    scene->cells = calloc(cell_count, sizeof *scene->cells);
    if (scene->cells == NULL) {
        return -1;
    }

    scene->flake_count = scene->layout.width * scene->layout.rows / 14;
    if (scene->flake_count > SCENE_MAX_FLAKES) {
        scene->flake_count = SCENE_MAX_FLAKES;
    }
    for (i = 0; i < scene->flake_count; i++) {
        respawn_flake(scene, &scene->flakes[i], 1);
    }
    return 0;
}

static Cell *cell_at(Scene *scene, int x, int y)
{
    return &scene->cells[(size_t)y * (size_t)scene->layout.width + (size_t)x];
}

const Cell *scene_cell(const Scene *scene, int x, int y)
{
    const TreeLayout *l = &scene->layout;
    if (x < 0 || y < 0 || x >= l->width || y >= l->rows) {
        return NULL;
    }
    return &scene->cells[(size_t)y * (size_t)l->width + (size_t)x];
}

static void set_cell(Scene *scene, int x, int y, char ch, Color color)
{
    Cell *c = cell_at(scene, x, y);
    c->ch = ch;
    c->color = color;
}

static void update_snow(Scene *scene, unsigned long frame)
{
    const TreeLayout *l = &scene->layout;
    int i;

    if (frame == 0 || frame % FRAMES_PER_SNOW_STEP != 0) {
        return;
    }
    for (i = 0; i < scene->flake_count; i++) {
        Flake *f = &scene->flakes[i];
        int drift = (int)(xorshift32(&scene->rng) % 3u) - 1; /* -1, 0 veya +1 */

        f->y++;
        f->x = (f->x + drift + l->width) % l->width; /* kenardan taşarsa diğer yandan girsin */
        if (f->y >= l->ground_row) {
            respawn_flake(scene, f, 0);
        }
    }
}

static void draw_snow(Scene *scene)
{
    int i;
    for (i = 0; i < scene->flake_count; i++) {
        const Flake *f = &scene->flakes[i];
        set_cell(scene, f->x, f->y, (i % 3 == 0) ? '*' : '.', COLOR_SNOW);
    }
}

static void draw_tree(Scene *scene, unsigned long frame)
{
    const TreeLayout *l = &scene->layout;
    const size_t code_len = sizeof LEAF_CODE - 1;
    const uint32_t tick = (uint32_t)(frame / FRAMES_PER_TWINKLE);
    size_t leaf_index = 0;
    int x;
    int y;

    for (y = l->foliage_top; y < l->foliage_top + l->height; y++) {
        for (x = 0; x < l->width; x++) {
            uint32_t h;
            char leaf;

            if (!tree_is_foliage(l, x, y)) {
                continue;
            }
            h = hash_cell(scene->seed, x, y);
            leaf = LEAF_CODE[leaf_index % code_len];
            leaf_index++;

            if (tree_is_light(scene->seed, x, y) && ((h >> 8) + tick) % 4u != 0) {
                /* Işık = harfin kendisi parlar; harfi değiştirmiyoruz ki kod okunsun. */
                Color c = LIGHT_COLORS[((h >> 16) + tick / 2u) % LIGHT_COLOR_COUNT];
                set_cell(scene, x, y, leaf, c);
            } else {
                set_cell(scene, x, y, leaf, (h & 1u) ? COLOR_LEAF : COLOR_LEAF_DARK);
            }
        }
    }

    for (y = l->trunk_top; y < l->trunk_top + l->trunk_height; y++) {
        for (x = 0; x < l->width; x++) {
            if (tree_is_trunk(l, x, y)) {
                set_cell(scene, x, y, '#', COLOR_TRUNK);
            }
        }
    }

    for (x = 0; x < l->width; x++) {
        set_cell(scene, x, l->ground_row, '_', COLOR_SNOW);
    }

    /* Yıldız: "-*-" ile " + " arasında yanıp söner. */
    if ((frame / FRAMES_PER_STAR_BLINK) % 2 == 0) {
        set_cell(scene, l->center - 1, l->star_row, '-', COLOR_STAR);
        set_cell(scene, l->center, l->star_row, '*', COLOR_STAR);
        set_cell(scene, l->center + 1, l->star_row, '-', COLOR_STAR);
    } else {
        set_cell(scene, l->center, l->star_row, '+', COLOR_STAR);
    }
}

void scene_step(Scene *scene, unsigned long frame)
{
    size_t i;
    size_t count = (size_t)scene->layout.rows * (size_t)scene->layout.width;

    update_snow(scene, frame);

    for (i = 0; i < count; i++) {
        scene->cells[i].ch = ' ';
        scene->cells[i].color = COLOR_DEFAULT;
    }

    draw_snow(scene);       /* önce kar...                         */
    draw_tree(scene, frame); /* ...sonra ağaç: ağaç karın üstünü örter */
}

void scene_free(Scene *scene)
{
    if (scene != NULL) {
        free(scene->cells);
        scene->cells = NULL;
    }
}

size_t utf8_width(const char *text)
{
    size_t width = 0;
    const unsigned char *p = (const unsigned char *)text;

    /* UTF-8'de devam baytları 10xxxxxx biçimindedir; onları saymıyoruz. */
    for (; *p != '\0'; p++) {
        if ((*p & 0xC0u) != 0x80u) {
            width++;
        }
    }
    return width;
}
