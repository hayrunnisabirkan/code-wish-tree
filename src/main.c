/*
 * main.c - Kod Ağacı: terminalde animasyonlu, kodla yazılmış yılbaşı ağacı.
 *
 * Akış:  argümanları oku -> sahneyi kur -> her karede
 *        (sahneyi güncelle -> metne çevir -> ekrana bas -> bekle)
 */
#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "render.h"
#include "term.h"
#include "tree.h"

#define DEFAULT_HEIGHT 14
#define DEFAULT_FPS 8
#define DEFAULT_MESSAGE "Mutlu Yıllar 2027!"
#define MAX_FPS 60
#define MAX_MESSAGE_BYTES 120

typedef struct {
    int height;
    int fps;
    long frames;      /* 0 = sonsuz döngü */
    uint32_t seed;
    int seed_given;
    const char *message;
    int use_color;
} Options;

/* Sinyal yakalayıcıdan (signal handler) sadece bu tipte bir bayrak değiştirmek güvenlidir. */
static volatile sig_atomic_t g_stop = 0;

static void on_signal(int signum)
{
    (void)signum;
    g_stop = 1;
}

static void print_usage(FILE *out, const char *program)
{
    fprintf(out,
            "Kullanım: %s [seçenekler]\n"
            "\n"
            "Terminalde, yaprakları C kodundan oluşan animasyonlu bir yılbaşı ağacı çizer.\n"
            "\n"
            "Seçenekler:\n"
            "  -H, --height <n>     ağaç yüksekliği (%d-%d, varsayılan %d)\n"
            "  -f, --fps <n>        saniyedeki kare sayısı (1-%d, varsayılan %d)\n"
            "  -n, --frames <n>     n kare çizip çık (0 = Ctrl+C'ye kadar, varsayılan)\n"
            "  -s, --seed <n>       ışık dizilimi için tohum (aynı tohum = aynı ağaç)\n"
            "  -m, --message <yazı> ağacın altındaki mesaj (varsayılan \"%s\")\n"
            "      --no-color       renksiz çıktı\n"
            "  -h, --help           bu yardımı göster\n",
            program, TREE_MIN_HEIGHT, TREE_MAX_HEIGHT, DEFAULT_HEIGHT,
            MAX_FPS, DEFAULT_FPS, DEFAULT_MESSAGE);
}

/* Metni tam sayıya çevirir; "12abc" gibi hatalı girdileri reddeder. */
static int parse_long(const char *text, long min, long max, long *out)
{
    char *end = NULL;
    long value;

    errno = 0;
    value = strtol(text, &end, 10);
    if (errno != 0 || end == text || *end != '\0' || value < min || value > max) {
        return -1;
    }
    *out = value;
    return 0;
}

static int is_flag(const char *arg, const char *short_name, const char *long_name)
{
    return (short_name != NULL && strcmp(arg, short_name) == 0) ||
           (long_name != NULL && strcmp(arg, long_name) == 0);
}

/* Dönüş: 0 = devam, 1 = yardım istendi, -1 = hatalı kullanım. */
static int parse_args(int argc, char **argv, Options *opt)
{
    int i;

    for (i = 1; i < argc; i++) {
        const char *arg = argv[i];
        const char *value;
        long number;

        if (is_flag(arg, "-h", "--help")) {
            return 1;
        }
        if (is_flag(arg, NULL, "--no-color")) {
            opt->use_color = 0;
            continue;
        }

        if (i + 1 >= argc) {
            fprintf(stderr, "hata: '%s' tanınmıyor ya da bir değer bekliyor\n", arg);
            return -1;
        }
        value = argv[i + 1];

        if (is_flag(arg, "-H", "--height")) {
            if (parse_long(value, TREE_MIN_HEIGHT, TREE_MAX_HEIGHT, &number) != 0) {
                fprintf(stderr, "hata: yükseklik %d ile %d arasında olmalı\n",
                        TREE_MIN_HEIGHT, TREE_MAX_HEIGHT);
                return -1;
            }
            opt->height = (int)number;
        } else if (is_flag(arg, "-f", "--fps")) {
            if (parse_long(value, 1, MAX_FPS, &number) != 0) {
                fprintf(stderr, "hata: fps 1 ile %d arasında olmalı\n", MAX_FPS);
                return -1;
            }
            opt->fps = (int)number;
        } else if (is_flag(arg, "-n", "--frames")) {
            if (parse_long(value, 0, 1000000L, &number) != 0) {
                fprintf(stderr, "hata: kare sayısı 0 ile 1000000 arasında olmalı\n");
                return -1;
            }
            opt->frames = number;
        } else if (is_flag(arg, "-s", "--seed")) {
            if (parse_long(value, 0, 2147483647L, &number) != 0) {
                fprintf(stderr, "hata: tohum 0 ile 2147483647 arasında olmalı\n");
                return -1;
            }
            opt->seed = (uint32_t)number;
            opt->seed_given = 1;
        } else if (is_flag(arg, "-m", "--message")) {
            if (strlen(value) > MAX_MESSAGE_BYTES) {
                fprintf(stderr, "hata: mesaj en fazla %d bayt olabilir\n", MAX_MESSAGE_BYTES);
                return -1;
            }
            opt->message = value;
        } else {
            fprintf(stderr, "hata: bilinmeyen seçenek '%s'\n", arg);
            return -1;
        }
        i++; /* değeri de tükettik */
    }
    return 0;
}

int main(int argc, char **argv)
{
    Options opt = { DEFAULT_HEIGHT, DEFAULT_FPS, 0, 0, 0, DEFAULT_MESSAGE, 1 };
    Scene scene;
    char *frame_buf;
    size_t capacity;
    unsigned long frame;
    int status = parse_args(argc, argv, &opt);

    if (status == 1) {
        print_usage(stdout, argv[0]);
        return EXIT_SUCCESS;
    }
    if (status < 0) {
        print_usage(stderr, argv[0]);
        return 2;
    }
    if (!opt.seed_given) {
        opt.seed = (uint32_t)time(NULL);
    }

    if (scene_init(&scene, opt.height, opt.seed) != 0) {
        fprintf(stderr, "hata: sahne için bellek ayrılamadı\n");
        return EXIT_FAILURE;
    }
    capacity = render_capacity(&scene.layout, opt.message);
    frame_buf = malloc(capacity);
    if (frame_buf == NULL) {
        fprintf(stderr, "hata: kare tamponu için bellek ayrılamadı\n");
        scene_free(&scene);
        return EXIT_FAILURE;
    }

    signal(SIGINT, on_signal);  /* Ctrl+C */
    signal(SIGTERM, on_signal);
    term_init();

    for (frame = 0; !g_stop && (opt.frames == 0 || frame < (unsigned long)opt.frames); frame++) {
        size_t length;

        scene_step(&scene, frame);
        length = render_scene(&scene, opt.message, opt.use_color, frame_buf, capacity);
        term_home();
        fwrite(frame_buf, 1, length, stdout);
        fflush(stdout);

        if (opt.frames == 0 || frame + 1 < (unsigned long)opt.frames) {
            term_sleep_ms(1000 / opt.fps);
        }
    }

    term_restore();
    free(frame_buf);
    scene_free(&scene);
    return EXIT_SUCCESS;
}
