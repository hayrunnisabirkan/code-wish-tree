# Kod Ağacı - derleme kuralları
#
#   make          -> build/codetree programını derler
#   make run      -> derler ve çalıştırır
#   make test     -> birim testlerini derler ve çalıştırır
#   make clean    -> build/ klasörünü siler
#
# CI'da uyarıları hataya çevirmek için:  make EXTRA_CFLAGS=-Werror

CC       ?= cc
CFLAGS   ?= -std=c11 -O2
WARNINGS := -Wall -Wextra -Wpedantic -Wshadow -Wstrict-prototypes

BUILD    := build
BIN      := $(BUILD)/codetree
TEST_BIN := $(BUILD)/test_tree

CORE_SRCS := src/tree.c src/render.c
APP_SRCS  := src/main.c src/term.c $(CORE_SRCS)
TEST_SRCS := tests/test_tree.c $(CORE_SRCS)
HEADERS   := $(wildcard src/*.h)

.PHONY: all run test clean

all: $(BIN)

$(BIN): $(APP_SRCS) $(HEADERS) | $(BUILD)
	$(CC) $(CFLAGS) $(WARNINGS) $(EXTRA_CFLAGS) -o $@ $(APP_SRCS)

$(TEST_BIN): $(TEST_SRCS) $(HEADERS) | $(BUILD)
	$(CC) $(CFLAGS) $(WARNINGS) $(EXTRA_CFLAGS) -Isrc -o $@ $(TEST_SRCS)

$(BUILD):
	mkdir -p $@

run: $(BIN)
	./$(BIN)

test: $(TEST_BIN)
	./$(TEST_BIN)

clean:
	rm -rf $(BUILD)
