/*
 * render.h - Sahneyi (Scene) terminale basılacak metne çevirir.
 *
 * Her kareyi önce tek bir bellek tamponuna (buffer) yazıp sonra tek
 * seferde ekrana basıyoruz. Karakter karakter yazmak ekranın
 * titremesine (flicker) yol açar.
 */
#ifndef CODETREE_RENDER_H
#define CODETREE_RENDER_H

#include <stddef.h>

#include "tree.h"

/* Bir kare için gereken en büyük tampon boyutu (bayt). */
size_t render_capacity(const TreeLayout *layout, const char *message);

/*
 * Sahneyi `out` tamponuna yazar ve yazılan bayt sayısını döner.
 * use_color == 0 ise hiçbir ANSI kaçış kodu (escape code) üretilmez.
 */
size_t render_scene(const Scene *scene, const char *message, int use_color,
                    char *out, size_t capacity);

#endif /* CODETREE_RENDER_H */
