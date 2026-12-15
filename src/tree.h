/*
 * tree.h - Kod Ağacı'nın "model" katmanı (model layer).
 *
 * Ağacın geometrisi, ışıkları ve kar taneleri burada hesaplanır.
 * Bu modül ekrana hiçbir şey yazmaz; sadece bir hücre ızgarası
 * (cell grid) doldurur. Bu ayrım sayesinde mantığı terminal olmadan
 * test edebiliriz (bkz. tests/test_tree.c).
 */
#ifndef CODETREE_TREE_H
#define CODETREE_TREE_H

#include <stddef.h>
#include <stdint.h>

#define TREE_MIN_HEIGHT 5
#define TREE_MAX_HEIGHT 40
#define SCENE_MAX_FLAKES 160

/* Renkler mantıksal olarak tanımlanır; ANSI kodlarına render.c çevirir. */
typedef enum {
    COLOR_DEFAULT = 0,
    COLOR_LEAF,
    COLOR_LEAF_DARK,
    COLOR_TRUNK,
    COLOR_STAR,
    COLOR_SNOW,
    COLOR_RED,
    COLOR_YELLOW,
    COLOR_BLUE,
    COLOR_MAGENTA,
    COLOR_CYAN,
    COLOR_COUNT
} Color;

/* Tuvaldeki (canvas) tek bir karakter kutusu. */
typedef struct {
    char ch;
    Color color;
} Cell;

/* Ağacın tuval üzerindeki yerleşimi (layout). Tüm değerler satır/sütun cinsindendir. */
typedef struct {
    int height;       /* yaprak (foliage) satır sayısı                 */
    int pad;          /* ağacın iki yanında bırakılan boşluk           */
    int width;        /* tuval genişliği                               */
    int rows;         /* tuval yüksekliği                              */
    int center;       /* ağacın dikey ekseninin sütunu                 */
    int star_row;     /* yıldızın satırı                               */
    int foliage_top;  /* ilk yaprak satırı                             */
    int trunk_top;    /* gövdenin (trunk) ilk satırı                   */
    int trunk_width;  /* gövde genişliği (her zaman tek sayı)          */
    int trunk_height; /* gövde yüksekliği                              */
    int ground_row;   /* zemin (karlı yer) satırı                      */
} TreeLayout;

typedef struct {
    int x;
    int y;
} Flake;

/* Animasyonun bir anlık durumu: yerleşim + hücreler + kar taneleri. */
typedef struct {
    TreeLayout layout;
    Cell *cells;      /* rows * width elemanlı dizi (heap) */
    uint32_t seed;    /* ışıkların yerini belirleyen tohum */
    uint32_t rng;     /* kar için sözde-rastgele durum      */
    Flake flakes[SCENE_MAX_FLAKES];
    int flake_count;
} Scene;

/* Küçük, hızlı ve tekrarlanabilir sözde-rastgele sayı üreteci (PRNG). */
uint32_t xorshift32(uint32_t *state);

/* (x, y) hücresi için deterministik bir karma (hash) değeri. */
uint32_t hash_cell(uint32_t seed, int x, int y);

/* Yaprak satırı `row` kaç karakter genişliğinde? (2*row + 1) */
int tree_row_width(int row);

/* Verilen yükseklik için yerleşimi hesaplar; yükseklik sınırlara kırpılır. */
TreeLayout tree_layout(int height);

int tree_is_foliage(const TreeLayout *layout, int x, int y);
int tree_is_trunk(const TreeLayout *layout, int x, int y);
int tree_is_light(uint32_t seed, int x, int y);

/* Başarıda 0, hata durumunda -1 döner. scene_free ile serbest bırakılmalı. */
int scene_init(Scene *scene, int height, uint32_t seed);
void scene_step(Scene *scene, unsigned long frame);
const Cell *scene_cell(const Scene *scene, int x, int y);
void scene_free(Scene *scene);

/* UTF-8 metnin ekranda kaç sütun kaplayacağını sayar ("Yıl" -> 3). */
size_t utf8_width(const char *text);

#endif /* CODETREE_TREE_H */
