# Native feasibility gate • untested

This host has Blender 4.3.2. UnrealEditor, a GPU device under /dev/dri and the native Unreal toolchain were unavailable. No Epic account or licence was used. No engine download, package, visual comparison or cost measurement was performed.

Use an isolated local UE5 Vehicle template with Chaos Vehicles, Enhanced Input, Interchange glTF and Editor Python enabled. Keep all networking disabled. Set DAKAR_REK_ROOT to the checkout, then run import_atelier.py from Execute Python Script. Verify a 600 cm shop width, ground pivot, PBR channels and orientation before saving. Assign the second import as LOD1 and add a simple 600 × 400 × 360 cm box. Use UE (X,Y,Z) = 100 × web (z,x,y), then check winding and forward vector.

1. Recreate the two 60 m blocks along x = −60 in Almadies with a 14 m street and 2 m sidewalks. Place the workshop and garage checkpoint from src/coast. Keep a single level until profiling shows a streaming need.
2. Make a copy of the original vehicle source, rig chassis and wheel bones and export a skeletal FBX with transforms applied. A static GLB alone cannot drive Chaos. Set wheel radii from the mesh, a chassis physics body, wheel animation controller and a torque curve matching the web berline acceleration. Bind steering, throttle, brake, camera and exit.
3. Export a copy of character_rig_v4.blend with its walk, idle and seat clips. Retarget to a locomotion state machine and test door alignment. Start with 8 NavMesh pedestrians. Compare 16 and 32 before adding a crowd manager.
4. Reproduce sillage:01, mirage:01 and the ordered checkpoints in src/coast/contracts.ts. Keep ow2.v1 counters in a disposable local slot. No production saves, server writes or reward transfers.
5. After the editor pass, substitute the actual paths and run RunUAT.bat BuildCookRun -project="DakarTest.uproject" -platform=Win64 -clientconfig=Development -build -cook -stage -pak -archive -archivedirectory="DakarBuild". Capture the same walk and drive at 17 h with Unreal Insights and stat unit.

Compare frame p50/p95, controller delay, draw calls, RAM, package bytes and hours spent on the same machine. Separately test Android thermal throttling and iPhone packaging on appropriate devices. Keep web delivery until parity, device access, package distribution and owner approval. Pixel Streaming needs an encoder host, concurrency and latency tests plus a per-player-hour quote. No infrastructure spending is authorized.

References: [Epic vehicle setup](https://dev.epicgames.com/documentation/unreal-engine/how-to-set-up-vehicles-in-unreal-engine) and [streaming hardware](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-pixel-streaming-reference).
