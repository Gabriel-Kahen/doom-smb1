// SPDX-License-Identifier: GPL-2.0-only
// A read-only in-memory IWAD, platform hooks and a single-tic ABI for PureDOOM.
#define DOOM_IMPLEMENTATION
#include "silent.h"
#define EXPORT(name) __attribute__((export_name(#name)))

void *memcpy(void *dst, const void *src, unsigned n) { return doom_memcpy(dst,src,n); }
void *memset(void *dst, int v, unsigned n) { doom_memset(dst,v,n); return dst; }

static unsigned char wad[4196020];
static int pos;
EXPORT(input) void *input(void) { return wad; }
static void *wad_open(const char *path, const char *mode) {
    if (*mode!='r' || doom_strcmp(path, "./doom1.wad")) return 0;
    pos=0;
    return wad;
}
static int wad_read(void *handle, void *dst, int n) {
    if (n<0) return -1;
    if (n>sizeof(wad)-pos) n=sizeof(wad)-pos;
    doom_memcpy(dst,wad+pos,n);
    pos+=n;
    return n;
}
static int wad_seek(void *handle, int offset, doom_seek_t origin) {
    unsigned base=origin==DOOM_SEEK_CUR?pos:origin==DOOM_SEEK_END?sizeof(wad):0;
    if (base+offset>sizeof(wad)) return -1;
    pos=base+offset;
    return 0;
}
static int wad_tell(void *handle) { return pos; }
static int wad_eof(void *handle) { return pos==sizeof(wad); }

__attribute__((import_module("host"), import_name("exit"))) void halt(int code);
__attribute__((import_module("host"), import_name("print"))) void logmsg(const char *str);

// The engine owns a six MiB zone. Reuse freed platform buffers outside the zone.
typedef struct block { unsigned capacity; struct block *next; } block;
static unsigned char pool[12*1024*1024] __attribute__((aligned(8)));
static unsigned used;
static block *available;
static void *allocate(int n) {
    if (n<0 || n>sizeof(pool)) halt(2);
    unsigned size=(n+7u)&~7u;
    for (block **p=&available; *p; p=&(*p)->next) {
        block *b=*p;
        if (b->capacity>=size) { *p=b->next; return b+1; }
    }
    if (used+sizeof(block)+size>sizeof(pool)) halt(2);
    block *b=(block *)(pool+used);
    used+=sizeof(block)+size;
    b->capacity=size;
    return b+1;
}
static void release(void *ptr) {
    if (!ptr) return;
    block *b=(block *)ptr-1;
    b->next=available;
    available=b;
}
static char *env(const char *name) { return "."; }
EXPORT(boot) void boot(int map, int skill) {
    static char m[2], s[2];
    static char *args[]={"doom","-warp","1",m,"-skill",s,0};
    m[0]='0'+map; s[0]='0'+skill;
    doom_set_getenv(env);
    doom_set_malloc(allocate,release);
    doom_set_file_io(wad_open,doom_close_impl,wad_read,doom_write_impl,wad_seek,wad_tell,wad_eof);
    doom_set_exit(halt);
    doom_set_print(logmsg);
    doom_set_default_int("screenblocks",10);
    doom_init(6,args,DOOM_FLAG_HIDE_SOUND_OPTIONS|DOOM_FLAG_HIDE_MUSIC_OPTIONS|DOOM_FLAG_HIDE_MOUSE_OPTIONS);
    singletics=true;
    doom_force_update();
    while (is_wiping_screen) doom_force_update();
}
EXPORT(tick) void tick(void) { doom_force_update(); }
EXPORT(frame) const unsigned char *frame(void) { return doom_get_framebuffer(4); }
EXPORT(key) void key(int code,int down) {
    if (down) doom_key_down(code); else doom_key_up(code);
}
EXPORT(status) const int *status(void) {
    static int result[15];
    player_t *p=players+consoleplayer;
    result[0]=gamemap;
    result[1]=p->health;
    int ammo=weaponinfo[p->readyweapon].ammo;
    result[2]=ammo==am_noammo?-1:p->ammo[ammo];
    if (gamestate==GS_LEVEL && p->mo) {
        result[3]=p->mo->x;
        result[4]=p->mo->y;
        result[5]=p->mo->angle;
    }
    result[6]=gamestate;
    result[7]=p->readyweapon;
    result[8]=p->killcount;
    result[9]=leveltime;
    result[10]=p->armorpoints;
    result[11]=menuactive;
    result[12]=gameskill+1;
    result[13]=gametic;
    result[14]=automapactive;
    return result;
}
