; A RAM-resident display terminal. A custom peripheral on controller 2
; presents one new byte per latch, high bit first, on the standard data pin.
.segment "HEADER"
.byte "NES",$1a,2,1,1,0,0,0,0,0,0,0,0,0
.import __CORE_LOAD__
.segment "CODE"
reset:
  sei
  ldx #0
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
.incbin "build/quads.chr"

.ifdef CART
; Blocks 0..2: 208 tiles, 16 attributes, 16 status bytes, 48 sprite bytes.
; Block 3: 144 tiles and 112 sprite bytes. Only swap complete pictures.
oam=$0700
bits=$f0
pad=$f1
page=$f2
part=$f3
limit=$f4
; Five bits then three. D1..D4 are clear on this custom peripheral.
; Shifting the first group and masking the second removes open-bus D5..D7.
.macro byteIn
  sty $4016
  lda #0
  sta $4016
  lda $4017
  .repeat 4
    asl
    ora $4017
  .endrepeat
  asl
  asl
  asl
  sta bits
  lda $4017
  .repeat 2
    asl
    ora $4017
  .endrepeat
  and #7
  ora bits
.endmacro
.else
; 212 bytes of current display list and a few registers in zero page.
bits=$d4
pad=$d5
page=$d6
part=$d7
.endif
.segment "CORE"
start:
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
  jsr waitV
  jsr waitV
  lda #$20
  sta $2006
  stx $2006
  ldy #8
clear:
  lda #0
.ifdef CART
  cpx #192
  bcc blank
  tya
  and #3
  cmp #1
  bne blank
  lda #0
  beq put
blank:
  lda #$24
put:
.endif
  sta $2007
  inx
  bne clear
  dey
  bne clear
  lda #$3f
  sta $2006
  stx $2006
: lda palette,x
  sta $2007
  inx
  .ifdef CART
    cpx #32
    bne :-
    ; Hide the old game sprites until the first page flip.
    ldx #0
    stx $2003
    lda #$ff
:   sta $2004
    inx
    bne :-
  .else
    cpx #16
    bne :-
  .endif
  lda #0
  sta part
  sta page
packet:
  lda #1
  sta $4016
  sta pad
  lsr
  sta $4016
: lda $4016
  lsr
  rol pad
  bcc :-
.ifdef CART
  ldx part
  lda lengths,x
  sta limit
  ldx #0
  ldy #1
: byteIn
  sta $00,x
  inx
  cpx limit
  bne :-
  ldx part
  lda spriteEnd,x
  sta limit
  lda spriteStart,x
  tax
: byteIn
  sta oam,x
  inx
  cpx limit
  bne :-

  ldy part
  lda tileEnd,y
  sta limit
  jsr waitV
  lda page
  eor #1
  asl
  asl
  ora addrHi,y
  sta $2006
  lda addrLo,y
  sta $2006
  ldx #0
row:
  .repeat 32,I
    lda $00+I,x
    sta $2007
  .endrepeat
  txa
  clc
  adc #32
  tax
  cpx limit
  beq :+
  jmp row
: .repeat 16,I
    lda $00+I,x
    sta $2007
  .endrepeat
  cpy #3
  bne extras
  lda #0
  sta $2003
  lda #>oam
  sta $4014
  ; Five cycles keep the seven-cycle status poll phase stable over
  ; four NTSC video frames. Recheck cadence if the packet loop changes.
  bit bits
  nop
  lda page
  eor #1
  sta page
  ldy #0
  jmp scroll
extras:
  lda page
  eor #1
  asl
  asl
  ora #$23
  sta $2006
  lda attr,y
  sta $2006
  .repeat 16,I
    lda $d0+I
    sta $2007
  .endrepeat
  cpy #2
  beq next
  lda page
  eor #1
  asl
  asl
  ora #$23
  sta $2006
  lda hud,y
  sta $2006
  .repeat 16,I
    lda $e0+I
    sta $2007
  .endrepeat
next:
  iny
scroll:
  sty part
  lda page
  ora #$10
  sta $2000
  lda #0
  sta $2005
  sta $2005
  lda #$1e
  sta $2001
  jmp packet
lengths: .byte 240,240,240,144
tileEnd: .byte 192,192,192,128
spriteStart: .byte 0,48,96,144
spriteEnd: .byte 48,96,144,0
addrHi: .byte $20,$21,$22,$22
addrLo: .byte $80,$50,$20,$f0
attr: .byte $c8,$d8,$e8
hud: .byte $80,$90
.else
  ldx #0
  ldy #1
receive:
  sty $4016
  lda #0
  sta $4016
  .repeat 8
    lda $4017
    lsr
    rol bits
  .endrepeat
  lda bits
  sta $00,x
  inx
  cpx #212
  bne receive

  jsr waitV
  ldy part
  lda page
  eor #1
  asl
  asl
  ora addrHi,y
  sta $2006
  lda addrLo,y
  sta $2006
  ldx #0
row:
  .repeat 16,I
    lda $00+I,x
    sta $2007
  .endrepeat
  txa
  clc
  adc #16
  tax
  cpx #192
  bne row
  lda page
  eor #1
  asl
  asl
  ora #$23
  sta $2006
  lda attr,y
  sta $2006
  .repeat 12,I
    lda $c0+I
    sta $2007
  .endrepeat
  iny
  cpy #4
  bne :+
  ldy #0
  lda page
  eor #1
  sta page
: sty part
  lda page
  sta $2000
  lda #0
  sta $2005
  sta $2005
  lda #$0a
  sta $2001
  jmp packet
.endif
waitV:
  bit $2002
: bit $2002
  bpl :-
  rts
.ifndef CART
addrHi: .byte $20,$21,$22,$22
addrLo: .byte $80,$40,$00,$c0
attr: .byte $c8,$d4,$e0,$ec
.endif
palette:
.ifdef CART
  .incbin "build/colors.bin"
.else
  .byte $0f,$10,$00,$2d, $0f,$07,$17,$27
  .byte $0f,$06,$16,$26, $0f,$01,$11,$21
.endif
