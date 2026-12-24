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
; Two packets per picture. The first 192 bytes go in zero page. The next
; 192 tiles, 24 attributes and 16 HUD bytes use $0100-$01e7 below the stack.
oam=$0700
pad=$f1
page=$f2
part=$f3

; Each read clocks three lines on port two (D0, D3 and D4). Absolute reads
; also leave $40 on the upper open-bus lines. Four reads shift that into $c0.
.macro byteIn
  lda $4017
  .repeat 3
    asl
    eor $4017
  .endrepeat
  eor #$c0
.endmacro

.macro tiles base
  .local row, done
  ldx #0
row:
  .repeat 32,I
    lda base+I,x
    sta $2007
  .endrepeat
  txa
  clc
  adc #32
  tax
  cpx #192
  beq done
  jmp row
done:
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
    ; Align the first status poll after the 96-frame JSNES handoff.
    nop
    nop
    nop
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
  ldx #0
: byteIn
  sta $00,x
  inx
  cpx #192
  bne :-
  ldx #0
: byteIn
  sta $100,x
  inx
  cpx #232
  bne :-
  ldy part
  ldx spriteStart,y
: byteIn
  sta oam,x
  inx
  txa
  cmp spriteEnd,y
  bne :-

  ; Extend blanking into the unused 32-line top margin. Both halves
  ; write the hidden page. Only the second also commits sprites and flips.
  jsr waitV
  lda #0
  sta $2001
  lda page
  eor #4
  ora addrHi,y
  sta $2006
  lda addrLo,y
  sta $2006
  tiles $00
  tiles $100
  lda page
  eor #4
  ora #$23
  sta $2006
  lda attr,y
  sta $2006
  .repeat 24,I
    lda $01c0+I
    sta $2007
  .endrepeat
  lda page
  eor #4
  ora #$23
  sta $2006
  lda hud,y
  sta $2006
  .repeat 16,I
    lda $01d8+I
    sta $2007
  .endrepeat

  tya
  eor #1
  sta part
  bne hold
  sta $2003
  lda #>oam
  sta $4014
  lda page
  eor #4
  sta page
  jmp scroll
hold:
  ; Match the time taken by DMA and the page change on the other half.
  ldx #105
: dex
  bne :-
scroll:
  ; Resume in line 16 before dot 256. $0040/$0440 set coarse Y to 2
  ; and fine Y to zero. The first 8x8 game tiles start at line 32.
  ldx #3
: dex
  bne :-
  lda #$10
  sta $2000
  lda #0
  sta $2005
  sta $2005
  lda page
  sta $2006
  lda #$40
  sta $2006
  lda #$1e
  sta $2001
  jmp packet
spriteStart: .byte 0,128
spriteEnd: .byte 128,0
addrHi: .byte $20,$22
addrLo: .byte $80,$00
attr: .byte $c8,$e0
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
: .ifdef CART
    ; Eleven cycles per poll. Changing loop timing can put a status
    ; read on the vblank edge and suppress a frame. See verify.mjs.
    nop
    nop
  .endif
  bit $2002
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
