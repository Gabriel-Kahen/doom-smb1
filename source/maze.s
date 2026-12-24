; NROM-256. PRG is used only for cold boot.
.segment "HEADER"
.byte "NES",$1a,2,1,1,0,0,0,0,0,0,0,0,0
.import __CORE_LOAD__, __DATA_LOAD__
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
: lda __DATA_LOAD__,x
  sta $100,x
  .repeat 6,I
    lda __CORE_LOAD__+256*I,x
    sta $200+256*I,x
  .endrepeat
  inx
  bne :-
  jmp start
.segment "VECTORS"
.word reset, reset, reset
.segment "TILES"
.incbin "tiles.bin"

; Zero page. Positions use 32 world units per cell, rays use 8.8 arithmetic.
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
wound=23
cool=24
hp=25
foes=26
deck=27
state=28
timer=29
seen=30
axis=31
hurt=32
cell=33
dir=34
stepy=36
texture=37
depth=38
active=39
hud=$28
buffer=$40
level=$100
gate=55
enemy=$82
.ifdef GLYPHS
  ; Only background bank 1, tiles $00..$24. 0-9, A-Z, blank.
  digits=0
  letters=10
  space=36
  bank=$10
  ceiling=space
  ground=space
  crosshair=1
  impact=letters+23
.else
  digits=176
  letters=193
  space=0
  bank=0
  ceiling=6
  ground=5
  crosshair=7
  impact=8
.endif
.repeat 10,I
  .charmap 48+I,digits+I
.endrepeat
.repeat 26,I
  .charmap 65+I,letters+I
.endrepeat
.charmap 32,space

.macro add16 dst,src
  clc
  lda dst
  adc src
  sta dst
  lda dst+1
  adc src+1
  sta dst+1
.endmacro

.segment "DATA"
.res 64,0
.include "tables.inc"
.segment "CORE"
start:
  lda #0
  sta $2000
  sta $2001
  sta $4015
  sta front
  jsr blank
  lda #$20
  sta $2006
  lda #0
  sta $2006
  ldx #8
  ldy #0
clear:
  lda #space
.ifdef GLYPHS
  cpy #192
  bcc :+
  txa
  and #3
  cmp #1
  beq attr
  lda #space
  bne :+
attr:
  lda #0
:
.endif
  sta $2007
  iny
  bne clear
  dex
  bne clear
restart:
  lda #0
  sta deck
next:
  inc deck
  lda #6
  sta hp
  lda #3
  sta foes
  lda #48
  sta px
  lda #112
  sta py
  lda #0
  sta angle
  sta buttons
  sta target
  sta cool
  sta wound
  sta hurt
  sta timer
  sta seen
  sta state
  sta active
  lda deck
  asl
  asl
  asl
  tay
  ldx #0
loadRow:
  lda maps-8,y
  sta tmp
: asl tmp
  lda #0
  rol
  sta level,x
  inx
  txa
  and #7
  bne :-
  iny
  cpx #64
  bne loadRow
  lda #enemy
  sta level+29
  sta level+11
  sta level+52
  lda #3
  sta level+gate
  jmp prepare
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
  lda state
  beq :+
  jmp prepare
: lda buttons
  beq :+
  sta active
: lda active
  bne :+
  jmp prepare
: lda hurt
  beq :+
  dec hurt
: lda cool
  beq shoot
  dec cool
  lda #0
  sta wound
  jmp move
shoot:
  lda buttons
  bpl move
  lda #5
  sta cool
  ldx target
  lda level,x
  bpl move
  inc wound
  dec level,x
  lda level,x
  cmp #$80
  bne move
  lda #0
  sta level,x
  sta seen
  dec foes
  bne move
  inc level+gate
move:
  lda buttons
  and #3
  beq forward
  cmp #1
  beq right
  lda #$ff
right:
  bit buttons
  bvc turn
  asl
  asl
  asl
  asl
  clc
  adc angle
  jmp travel
turn:
  clc
  adc angle
  and #63
  sta angle
forward:
  lda buttons
  and #12
  beq think
  lda buttons
  and #8
  bne :+
  lda angle
  eor #32
  jmp travel
: lda angle
travel:
  jsr direction
  lda vy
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
  cmp #4
  beq exit
  cmp #0
  bne think
  lda rx+1
  sta px
think:
  inc timer
  lda timer
  and #15
  bne prepare
  ldx seen
  lda level,x
  bpl prepare
  jsr locate
  txa
  sec
  sbc seen
  lda #8
  bcs :+
  lda #$f8
: sta stepy
  lda cell
  and #7
  sta tmp
  lda seen
  and #7
  cmp tmp
  beq vertical
  lda #1
  bcc :+
  lda #$ff
: jsr chase
  bcc prepare
vertical:
  lda cell
  eor seen
  and #$38
  beq prepare
  lda stepy
  jsr chase
  jmp prepare
exit:
  lda deck
  cmp #3
  beq :+
  jmp next
: lda #2
  sta state
prepare:
  ldx #20
: lda status,x
  sta hud,x
  dex
  bpl :-
  lda hp
  ora #digits
  sta hud+3
  lda foes
  ora #digits
  sta hud+12
  lda deck
  ora #digits
  sta hud+20
  lda state
  bne message
  lda foes
  bne camera
  lda #3
message:
  asl
  asl
  asl
  tay
  ldx #0
: lda messages-8,y
  sta hud+7,x
  iny
  inx
  cpx #8
  bne :-
camera:
  jsr locate
  lda #0
  sta column
  lda angle
  jsr direction
  lda angle
  clc
  adc #8
  and #16
  lsr
  lsr
  lsr
  sta axis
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
  bpl solid
  ; Only the middle plane of a guard's cell blocks a ray.
  stx tmp
  ldx axis
  lda rx+1,x
  sec
  sbc #13
  and #31
  cmp #6
  bcs march
  txa
  eor #2
  tax
  lda rx+1,x
  and #31
  lsr
  lsr
  sta texture
  ldx tmp
  stx seen
  lda #0
  beq found
solid:
  cmp #1
  bne found
  lda rx+1
  and #31
  clc
  adc #4
  and #31
  cmp #8
  lda #1
  adc #0
found:
  sta material
.ifdef GLYPHS
  stx tmp
  tax
  lda surfaces,x
  sta depth
  ldx tmp
.endif
  lda column
  cmp #16
  bne :+
  stx target
: lda projection,y
  sta height
  ldx offset
  ldy #10
upper:
  lda #ceiling
  cpy height
  bcc wall
  beq wall
  bne store
wall:
.ifdef GLYPHS
  lda depth
.else
  lda material
.endif
store:
  sta buffer,x
  inx
  dey
  bne upper
lower:
.ifdef GLYPHS
  lda depth
.else
  lda material
.endif
  cpy height
  bcc :+
  lda #ground
: sta buffer,x
  inx
  iny
  cpy #10
  bne lower
  lda material
  beq guard
.ifdef GLYPHS
  jmp sight
guard:
  ldy texture
  lda helmet,y
  sta buffer-12,x
  lda visor,y
  sta buffer-11,x
  lda armor,y
  sta buffer-10,x
  sta buffer-9,x
  lda boots,y
  sta buffer-8,x
  sta buffer-7,x
.else
  cmp #3
  bcs sight
  ; Cap the metal walls with light strips and a skirting rail.
  txa
  sec
  sbc #10
  sbc height
  tay
  lda #9
  sta buffer,y
  tya
  clc
  adc height
  adc height
  tay
  lda #10
  sta buffer-1,y
  jmp sight
guard:
  lda height
  cmp #4
  bcc small
  lda texture
  asl
  asl
  asl
  clc
  adc #16
  ldy #8
  jsr actor
  jmp sight
small:
  lda texture
  asl
  asl
  clc
  adc #80
  ldy #4
  jsr actor
.endif
sight:
  lda column
  cmp #16
  bne :+
  lda wound
  bne marker
  lda material
  beq :+
  lda #crosshair
  bne cross
marker:
  lda #impact
cross:
  sta buffer-11,x
: lda column
  sec
  sbc #12
  cmp #8
  bcs noTool
  tay
.ifdef GLYPHS
  lda stock,y
  sta buffer-1,x
  lda barrel,y
  sta buffer-2,x
  sta buffer-3,x
  lda cool
  cmp #5
  bne noTool
  lda flame,y
  sta buffer-4,x
.else
  lda cool
  cmp #5
  bne :+
  tya
  ora #152
  sta buffer-6,x
: tya
  asl
  asl
  sta tmp
  tya
  clc
  adc tmp
  adc #112
  ldy cool
  cpy #4
  bne :+
  pha
  lda #5
  sta buffer-1,x
  pla
  dex
: .repeat 5,I
    sta buffer-5+I,x
    clc
    adc #1
  .endrepeat
  cpy #4
  bne noTool
  inx
.endif
noTool:
  stx offset
  ; Hold Select for a live north-up map, centered over the viewport.
  lda buttons
  and #32
  beq advance
  lda column
  sec
  sbc #12
  cmp #8
  bcs advance
  tay
mapRow:
  lda level,y
  bmi red
  beq empty
  cmp #3
  bcs door
  lda #digits+8
  bne place
red:
  lda #letters+23
  bne place
door:
  lda #letters+4
  bne place
empty:
  lda #space
place:
  cpy cell
  bne :+
  lda #letters+15
: sta buffer-14,x
  inx
  tya
  clc
  adc #8
  tay
  cpy #64
  bcc mapRow
advance:
  add16 vx,sx
  add16 vy,sy
  inc column
  lda column
  and #7
  beq upload
  jmp ray

upload:
  jsr blank
  lda front
  eor #1
  asl
  asl
  ora #$20
  sta tmp
  lda column
  cmp #8
  bne paletteCheck
  lda tmp
  ora #3
  sta $2006
  lda #$45
  sta $2006
  ldx #0
: lda hud,x
  sta $2007
  inx
  cpx #21
  bne :-
paletteCheck:
  lda column
  cmp #32
  bne send
  lda #$3f
  sta $2006
  lda #0
  sta $2006
  lda deck
  asl
  asl
  tax
  lda hurt
  beq :+
  ldx #0
: ldy #4
: lda palette,x
  sta $2007
  inx
  dey
  bne :-
send:
  lda #4
  sta $2000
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
: lda front
  ora #bank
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
locate:
  lda px
  sta rx+1
  lda py
  sta ry+1
  jsr lookup
  stx cell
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
 .ifdef GLYPHS
surfaces: .byte " IHXE"
helmet:   .byte "  VMMV  "
visor:    .byte " W0XX0W "
armor:    .byte "M88XX88M"
boots:    .byte " VV  VV "
stock:    .byte "UHM88MHU"
barrel:   .byte "  H00H  "
flame:    .byte " WXMMXW "
.else
actor:
  stx tmp
  pha
  tya
  lsr
  sta depth
  lda height
  cmp #8
  bcc :+
  lda #7
  sta depth
: txa
  sec
  sbc depth
  tax
  pla
draw:
  sta buffer-9,x
  inx
  pha
  lda height
  cmp #8
  pla
  bcc :+
  sta buffer-9,x
  inx
: clc
  adc #1
  dey
  bne draw
  ldx tmp
  rts
.endif
chase:
  clc
  adc seen
  tax
  cpx cell
  beq damage
  lda level,x
  beq :+
  sec
  rts
: ldy seen
  lda level,y
  sta level,x
  lda #0
  sta level,y
  stx seen
  clc
  rts
damage:
  lda #3
  sta hurt
  dec hp
  bne :+
  inc state
: clc
  rts

direction:
  and #63
  tax
  lda sine,x
  sta vy
  lda sine+16,x
  sta vx
  sta sy
  lda #0
  sec
  sbc vy
  sta sx
  ldx #2
component:
  lda sx,x
  asl
  lda #0
  sbc #0
  eor #$ff
  sta sx+1,x
  lda vx,x
  sta dir
  asl
  lda #0
  sbc #0
  eor #$ff
  sta dir+1
  lda #0
  sta vx,x
  sta vx+1,x
  ldy #24
: clc
  lda vx,x
  adc dir
  sta vx,x
  lda vx+1,x
  adc dir+1
  sta vx+1,x
  dey
  bne :-
  dex
  dex
  bpl component
  rts

palette:
  .byte $06,$07,$27,$30
  .byte $0f,$00,$10,$26
  .byte $0f,$0c,$2c,$27
  .byte $0f,$04,$24,$28
maps:
  .byte $ff,$81,$b5,$81,$95,$a1,$81,$ff
  .byte $ff,$85,$a1,$89,$ab,$81,$a1,$ff
  .byte $ff,$a1,$8b,$81,$ad,$81,$a5,$ff
status: .byte "HP     FOES    DECK  "
messages: .byte "YOU DIED","YOU WON ","TO EXIT "
