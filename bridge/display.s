; A RAM-resident background terminal. A custom peripheral on controller 2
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

; 212 bytes of current display list and a few registers in zero page.
bits=$d4
pad=$d5
page=$d6
part=$d7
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
  cpx #16
  bne :-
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
.ifdef CART
  lda page
  eor #1
  asl
  asl
  ora #$23
  sta $2006
  tya
  asl
  asl
  asl
  ora #$80
  sta $2006
  .repeat 8,I
    lda $cc+I
    sta $2007
  .endrepeat
.endif
  iny
  cpy #4
  bne :+
  ldy #0
  lda page
  eor #1
  sta page
: sty part
  lda page
.ifdef CART
  ora #$10
.endif
  sta $2000
  lda #0
  sta $2005
  sta $2005
  lda #$0a
  sta $2001
  jmp packet
waitV:
  bit $2002
: bit $2002
  bpl :-
  rts
addrHi: .byte $20,$21,$22,$22
addrLo: .byte $80,$40,$00,$c0
attr: .byte $c8,$d4,$e0,$ec
palette:
  .byte $0f,$10,$00,$2d, $0f,$07,$17,$27
  .byte $0f,$06,$16,$26, $0f,$01,$11,$21
