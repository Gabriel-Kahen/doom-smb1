# Can the SMB1 credits replay start the native raycaster?

**The current replay reaches the SMB1 ending. No test has shown it starting the raycaster.** A tool-assisted speedrun (TAS) movie records controller inputs. Mesen plays those inputs against the loaded game. The credits movie has no setting for choosing another program.

[Christian Sparks demonstrated Pong](https://x.com/csparks1919/status/2136194787359469905) and [described his custom Mesen tooling](https://x.com/csparks1919/status/2136195391473299714). That demonstration establishes what he achieved with Pong. It leaves compatibility with our game open.

## What the tests established

| Test | Verified result | Limit |
|---|---|---|
| SMB1 credits replay in Mesen 2.1.1 | [AIOvernight’s revision](https://x.com/AIOvernight/status/2136150562274000902) reached “Your quest is over” with the local SMB1 ROM. The format conversion preserved all 4,090 input frames. | This revision was reported to be 66 frames faster than Lysenko’s original. We did not obtain the original movie. |
| Native raycaster in Mesen 2.1.1 | All nine standalone cartridges passed victory and restart tests using controller inputs. | Each cartridge boots its own program and uses a simplified 16 × 16 map. The tests start independently of SMB1. |
| Full Episode 1 in the browser | The host computer runs Doom from the local WAD. JSNES displays the game using SMB1 graphics. | This player uses an emulator debugger at startup and a continuous stream of display data during play. |

## Recheck the native game

1. [Build a standalone E1M1 cartridge](source/IMPORT.md#build-and-play) from your local WAD. Keep the generated cartridge private because it contains converted map data.
2. Open the generated `.nes` file in Mesen. Use the D-pad to move and turn, B plus left or right to strafe, and A to fire.
3. Hold Select to view the map. P marks the player, X marks each sentry, and E marks the exit.
4. Defeat all three sentries, reach the exit, and press Start. Confirm that the original spawn position and three sentries return.

The [automated Mesen test](source/check_mesen.lua) checks the same behavior. The credits replay and the native game were tested in separate sessions.

## What would count as success

A successful demonstration would show one uninterrupted session starting with the unmodified SMB1 cartridge, reaching the native raycaster through recorded controller input alone, and continuing under live player control. It would need to rule out a cartridge swap, a loaded save state, debugger intervention, or a host-rendered video feed. A playable level, victory and restart would establish that the game remained functional after startup.

**The two independent tests passed. The combined startup remains unverified.**
