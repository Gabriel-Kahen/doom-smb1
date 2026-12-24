; NTSC NROM-256. Only the cold start and interrupt vectors live in PRG ROM.
.segment "HEADER"
.byte "NES",$1a,2,1,1,0,0,0,0,0,0,0,0,0
.import __CORE_LOAD__
.segment "CODE"
reset:
  sei
  cld
  ldx #$ff
  txs
  inx
  stx $2000
  stx $2001
  stx $4015
  lda #$40
  sta $4017
  bit $2002
: bit $2002
  bpl :-
: .repeat 6,I
    lda __CORE_LOAD__+256*I,x
    sta $200+256*I,x
  .endrepeat
  inx
  bne :-
  jmp start
.segment "VECTORS"
.word reset,reset,reset
.segment "TILES"
.incbin "tiles.bin"

; All runtime code, map and tables below execute from CPU RAM.
.segment "CORE"
px=0
py=1
angle=2
buttons=3
front=4
column=5
offset=6
target=7
rx=8
ry=10
vx=12
vy=14
sx=16
sy=18
tmp=20
material=21
height=22
hit=23
firing=24
buffer=$40

.macro add16 dst,src
  clc
  lda dst
  adc src
  sta dst
  lda dst+1
  adc src+1
  sta dst+1
.endmacro

start:
  lda #0
  sta $2000
  sta $2001
  sta $4015
  sta front
  sta hit
  jsr blank
  lda #$3f
  sta $2006
  lda #0
  sta $2006
  ldx #0
: lda palette,x
  sta $2007
  inx
  cpx #4
  bne :-
  lda #$20
  sta $2006
  lda #0
  sta $2006
  ldx #8
  ldy #0
: sta $2007
  iny
  bne :-
  dex
  bne :-
restart:
  lda #0
  sta target
  sta firing
  lda #48
  sta px
  lda #112
  sta py
  lda #0
  sta angle
  lda #3
  sta level+8*3+7
  sta level+8*1+3
  sta level+8*6+4
  lda #0
  sta buttons
  jmp renderStart
frame:
  lda #1
  sta $4016
  sta buttons
  lsr
  sta $4016
: lda $4016
  lsr
  rol buttons
  bcc :-
  lda buttons
  and #$10
  bne restart
  lda #0
  sta firing
  lda buttons
  bpl :+
  lda #1
  sta firing
  ldx target
  lda level,x
  cmp #3
  bne :+
  lda #2
  sta level,x
  lda #1
  sta hit
: lda buttons
  lsr
  bcc :+
  inc angle
: lsr
  bcc :+
  dec angle
: lda angle
  and #63
  sta angle
  tax
  jsr direction
  lda buttons
  and #12
  beq render
  cmp #4
  bne :+
  txa
  eor #32
  tax
  jsr direction
: lda vy
  asl
  lda vy+1
  adc py
  sta ry+1
  lda px
  sta rx+1
  jsr lookup
  bne :+
  lda ry+1
  sta py
: lda py
  sta ry+1
  lda vx
  asl
  lda vx+1
  adc px
  sta rx+1
  jsr lookup
  bne :+
  lda rx+1
  sta px
:
renderStart:
  ldx angle
  jsr direction
render:
  ; Begin at the left edge of a planar camera. Advance by 1/24 per ray.
  lda #0
  sta column
  ldx #16
: sec
  lda vx
  sbc sx
  sta vx
  lda vx+1
  sbc sx+1
  sta vx+1
  sec
  lda vy
  sbc sy
  sta vy
  lda vy+1
  sbc sy+1
  sta vy+1
  dex
  bne :-
group:
  lda #0
  sta offset
ray:
  lda px
  sta rx+1
  lda py
  sta ry+1
  lda #128
  sta rx
  sta ry
  ldy #0
march:
  add16 rx,vx
  add16 ry,vy
  iny
  jsr lookup
  beq march
  sta material
  lda column
  cmp #16
  bne :+
  stx target
: lda projection,y
  sta height
  ldx offset
  ldy #10
upper:
  lda #0
  cpy height
  bcc wall
  beq wall
  bne store
wall:
  lda material
store:
  sta buffer,x
  inx
  dey
  bne upper
lower:
  lda material
  cpy height
  bcc :+
  lda #4
: sta buffer,x
  inx
  iny
  cpy #10
  bne lower
  lda column
  cmp #16
  bne :+
  ldy hit
  lda sight,y
  sta buffer-11,x
: ; Draw the sight housing with the same patterns as the walls.
  lda column
  sec
  sbc #13
  cmp #7
  bcs noTool
  tay
  lda rim,y
  sta buffer-1,x
  lda body,y
  sta buffer-2,x
  lda neck,y
  sta buffer-3,x
  cpy #3
  bne noTool
  lda #3
  sta buffer-2,x
  ldy firing
  lda tip,y
  sta buffer-4,x
noTool:
  stx offset
  add16 vx,sx
  add16 vy,sy
  inc column
  lda column
  and #7
  beq upload
  jmp ray

upload:
  jsr blank
  lda #4
  sta $2000
  lda front
  eor #1
  asl
  asl
  ora #$20
  sta tmp
  lda column
  clc
  adc #152
  tay
  ldx #0
writeColumn:
  lda tmp
  sta $2006
  sty $2006
  .repeat 20,I
    lda buffer+I,x
    sta $2007
  .endrepeat
  iny
  txa
  clc
  adc #20
  tax
  cpx #160
  bne writeColumn
  lda column
  cmp #32
  bne :+
  lda front
  eor #1
  sta front
  lda #0
  sta hit
: lda front
  sta $2000
  lda #0
  sta $2005
  sta $2005
  lda #$0a
  sta $2001
  lda column
  cmp #32
  beq :+
  jmp group
: jmp frame

blank:
  bit $2002
: bit $2002
  bpl :-
  rts
lookup:
  lda ry+1
  and #$e0
  lsr
  lsr
  sta tmp
  lda rx+1
  .repeat 5
    lsr
  .endrepeat
  ora tmp
  tax
  lda level,x
  rts
direction:
  lda sineLo+16,x
  sta vx
  lda sineHi+16,x
  sta vx+1
  lda sineLo,x
  sta vy
  lda sineHi,x
  sta vy+1
  lda shift+16,x
  sta sy
  asl
  lda #0
  sbc #0
  eor #$ff
  sta sy+1
  lda shift+32,x
  sta sx
  asl
  lda #0
  sbc #0
  eor #$ff
  sta sx+1
  rts
palette: .byte $0f,$0c,$2c,$27
sight: .byte 5,6
rim:   .byte 1,0,2,2,2,0,1
body:  .byte 0,1,0,3,0,1,0
neck:  .byte 4,0,1,2,1,0,4
tip:   .byte 1,6
level:
  .byte 1,2,1,2,2,1,2,1
  .byte 2,0,0,3,0,0,0,2
  .byte 2,0,1,2,0,1,0,2
  .byte 1,0,0,0,0,0,0,3
  .byte 2,0,0,1,0,2,0,1
  .byte 1,0,0,2,0,1,0,2
  .byte 2,0,0,0,3,0,0,2
  .byte 1,2,1,1,1,2,1,2
.include "tables.inc"
