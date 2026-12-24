-- Standalone NES 2K Raycaster cartridges only. Read game state and drive port 1.
local function read(offset) return emu.read(offset,emu.memType.nesInternalRam) end
local function cell() return math.floor(read(0)/16)+16*math.floor(read(1)/16) end
local function tile(c)
  if c<16 or c>=240 then return 1 end
  return read(240+c)
end
local dirs={1,16,-1,-16}
local function path()
  local start=cell()
  local queue, seen={{start}},{[start]=true}
  local i=1
  while queue[i] do
    local pos,first=table.unpack(queue[i])
    for j,d in ipairs(dirs) do
      local next=pos+d
      if not seen[next] then
        seen[next]=true
        local t=tile(next)
        if t>=128 or t==4 then return first or j end
        if t==0 then queue[#queue+1]={next,first or j} end
      end
    end
    i=i+1
  end
  error("No route to a sentry or exit")
end
local function push(buttons,done,count)
  for _=1,count or 350 do
    coroutine.yield(buttons)
    if done and (read(28)~=0 or done()) then return end
  end
  assert(not done,"Timed out")
end
local function play()
  push({},nil,40)
  local x,y,angle=read(0),read(1),read(2)
  assert(read(26)==3 and read(28)==0,"Unexpected startup")
  for _=1,256 do
    if read(28)~=0 then break end
    local j=path()
    local d,heading=dirs[j],(j-1)*16
    if read(2)~=heading then
      local key=(heading-read(2))%64<=32 and "right" or "left"
      push({a=true,[key]=true},function() return read(2)==heading end)
    end
    push({},nil,7)
    local target=read(7)
    if tile(target)>=128 then
      push({a=true},function() return tile(target)<128 end)
    elseif tile(cell()+d)==0 or tile(cell()+d)==4 then
      local axis=math.abs(d)==1 and 0 or 1
      local goal=read(axis)+(d>0 and 16 or -16)
      push({up=true},function()
        return read(axis)==goal or (tile(cell()+d)>=128 and read(axis)%16==8)
      end)
    end
  end
  assert(read(28)==2 and read(26)==0,"Failed to win")
  push({start=true},nil,20)
  assert(read(28)==0 and read(26)==3 and read(0)==x and read(1)==y and read(2)==angle,"Restart failed")
end
local driver=coroutine.create(play)
local frames=0
emu.addEventCallback(function()
  frames=frames+1
  local ok,buttons=coroutine.resume(driver)
  if not ok then print(buttons) emu.stop(1)
  elseif not buttons then print("Won and restarted",frames) emu.stop(0)
  else emu.setInput(buttons,0) end
end,emu.eventType.inputPolled)
