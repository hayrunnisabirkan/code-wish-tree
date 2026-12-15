/*
 * term.h - İşletim sistemine bağlı terminal işlemleri.
 *
 * Platforma özel (#ifdef _WIN32) kodu tek bir dosyada topluyoruz;
 * böylece programın geri kalanı Windows/Linux/macOS farkını bilmez.
 */
#ifndef CODETREE_TERM_H
#define CODETREE_TERM_H

void term_init(void);      /* ANSI desteğini aç, imleci gizle, ekranı temizle */
void term_restore(void);   /* renkleri sıfırla, imleci geri getir             */
void term_home(void);      /* imleci sol üst köşeye taşı                      */
void term_sleep_ms(int milliseconds);

#endif /* CODETREE_TERM_H */
