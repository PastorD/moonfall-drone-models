# MoonFall drone models

**v0.1.0** is the first release of the three-legged MoonFall model and **Lunar Hoper**, a browser simulator for planning and flying lunar hops. Inspect the assembly, fly across south polar terrain, or compare the fuel cost of one long flight with several short hops.

[Explorer](https://pastord.github.io/moonfall-drone-models/) · [Simulation](https://pastord.github.io/moonfall-drone-models/?view=mujoco) · [Hop optimizer](https://pastord.github.io/moonfall-drone-models/?view=optimizer) · [Analysis](https://pastord.github.io/moonfall-drone-models/?view=analysis)

![Three-legged MoonFall lunar drone](previews/moonfall.png)

This independent reconstruction uses [NASA/JPL-Caltech MoonFall imagery](https://www.nasa.gov/gallery/moonfall-drones/) as a visual reference. The dimensions, mass properties, engine performance and landing limits are simulation assumptions.

## Fly your first route

Open the [three-hop return flight at Connecting Ridge](https://pastord.github.io/moonfall-drone-models/?view=mujoco&lat=-89.4632&lon=-137.49&route=150,60~-80,85~0,0&camera=route) and press **Fly 3 hops**. The drone visits two sites and returns to the launch pad. For a single hop, open [Simulation](https://pastord.github.io/moonfall-drone-models/?view=mujoco) and press **Fly trajectory** to travel 150 m east and 60 m north from Mons Mouton.

1. Choose **Route** and enable **Show trajectory**. Select a numbered hop to highlight its full-thrust boost in orange, unpowered coast in dashed cyan and braking burn in violet. Thin blue lines show the other planned hops.
2. Switch to **Follow**, **Overhead** or **Chase** to watch the drone. [Downward](https://pastord.github.io/moonfall-drone-models/?view=mujoco&camera=down) keeps the camera vertical with north up. [Body down](https://pastord.github.io/moonfall-drone-models/?view=mujoco&camera=body) looks along body −Z and tilts with the drone.
3. Review the landing error and propellant use in the flight report. **Export CSV** saves the flight settings, measured motion, reference trajectory, controls and remaining fuel. **Fly again** or **Reset** returns to the pad with the same settings and a full tank.

## Plan a mission

Open the [Site map](https://pastord.github.io/moonfall-drone-models/?view=mujoco&atlas=1), select a landmark or tap the relief map, then choose **Set launch site**. You can also enter latitude in degrees south and longitude in degrees east. Use negative longitude for west.

- **Place a target.** Tap the local map or enter **East** and **North** in metres from the initial pad and press **Plan hop**. **Distance** moves the target along the bearing from the previous stop. A blank target starts due east.
- **Check the range.** Teal shading estimates reach from the selected departure using the available fuel, height limit and terrain elevation. White dots mark targets that passed the planner’s checks for that hop. The estimate reserves no fuel for later stops or the return trip.
- **Build a route.** Choose **+ Add hop** to place another stop or **Return home** to append the pad. Select a row to edit it or **×** to remove it. A route can have up to 12 hops, each spanning 25 m to 16 km. All stops must be on surveyed terrain within 16 km of the pad.
- **Review and share.** The planner checks fuel, terrain clearance and the ground under the feet in route order. If a target fails the terrain check, try **Find nearby target**. **Copy link** saves the site, stops, camera and flight settings in a URL.

The planner optimizes each hop separately. At contact the simulator cuts thrust and allows 2.4 s for settling. After a successful automatic landing, it replans from the measured position and remaining propellant. It assumes the drone can adopt the next takeoff attitude at rest without consuming fuel or time. A failed landing or replan stops the sequence. Taking manual control ends the route at the next landing.

## Configure the vehicle

Open [Flight settings](https://pastord.github.io/moonfall-drone-models/?view=mujoco&settings=1) before launch. **Apply & replan** keeps your targets and updates the route and reach map. To recover the example vehicle, choose **Restore defaults** and apply. These settings affect the browser simulation and leave the downloadable model files unchanged.

| Setting | Default | Effect |
| --- | --- | --- |
| Wet mass / propellant fraction | 250 kg / 15% | Starts with 37.5 kg of usable propellant and 212.5 kg of dry mass. |
| Max thrust / specific impulse (Isp) | 1,200 N / 220 s | Sets the thrust limit and fuel flow in automatic and manual flight. |
| Max torque / pitch inertia | 20 N·m / 60 kg·m² | Limits total body torque. Roll and pitch share the same inertia. Yaw inertia is 1.2 times that value. |
| Takeoff / landing pitch | Both fixed at 0° | Fix an angle, set a symmetric limit or let the solver choose. Positive pitch tilts toward the target. |
| Touchdown speed | 0.35 m/s downward | Sets the planned descent speed at contact, from 0.05 to 0.95 m/s. |
| Height limit | Off | Limit the rise above each takeoff pose or derive the limit from camera resolution. |

For a stabilized downward camera, the maximum imaging height in metres is `vertical pixels × metres per pixel / (2 × tan(vertical FOV / 2))`. The planner subtracts the extra margin and the 0.57 m body height above the feet to set the rise limit. It also checks camera height over the terrain along the planned path. Tracking errors or manual inputs can exceed that limit.

## Fly manually and compare fuel use

Choose **Manual** and **Launch manual**, or **Take over** during automatic flight. A takeover keeps the same target, reference and fuel budget for the whole hop. Use the touch controls or keyboard. Tilt directions follow the map in every camera view.

| Keys | Action |
| --- | --- |
| W / S and A / D | Tilt north / south and west / east. Release to level the body. |
| ↑ / ↓ | Increase / decrease throttle. |
| Space / X | Apply full thrust / cut thrust. |
| H | Balance weight at the current tilt. Existing vertical speed persists. |
| P | Pause or resume. |

For a successful planned landing, the drone must settle within 2 m of the target. At contact, vertical speed must be below 1 m/s, horizontal speed below 0.65 m/s and tilt below 15°. After settling, tilt must be below 24°, linear speed below 0.16 m/s and angular speed below 0.32 rad/s. Free landing pitch can exceed the contact limit.

The report compares actual fuel use with the planned burn, including any automatic flight before takeover. A negative difference means the flight used less fuel. Check landing accuracy too, since the landing tolerances allow some residual speed and position error. A flight without a valid target has no fuel baseline.

## Dynamics and optimization

MuJoCo integrates six degrees of freedom in east, north and up coordinates at 240 Hz using RK4 and lunar gravity of 1.62 m/s². The six engine bells represent one combined thrust through the centre of mass along body +Z. Body torques steer the vehicle. Propellant flow in kg/s is `thrust / (9.80665 × Isp)`. Inertia stays constant. The simulation omits attitude propellant, engine delays, navigation errors and soil deformation.

- **[Hop optimizer](https://pastord.github.io/moonfall-drone-models/?view=optimizer)** solves a planar, level-ground flight from rest to rest. Sequential quadratic programming varies the two full-thrust burn durations, coast duration and torque profile to minimize propellant. The solver estimates the minimum within this family of trajectories and can converge to a local optimum. Inspect the synchronized path, thrust and torque plots or export the flight history, including switching times, to CSV.
- **[Simulation](https://pastord.github.io/moonfall-drone-models/?view=mujoco)** aligns that flight plane with each target and accounts for elevation, foot geometry and touchdown speed. A feedback controller tracks the reference while MuJoCo resolves vehicle motion and contact. **Flat-ground solver** opens the selected leg in the optimizer with its departure mass, fuel fraction, range, engine and attitude settings. This comparison omits terrain, descent speed and height limits.
- **[Analysis](https://pastord.github.io/moonfall-drone-models/?view=analysis)** compares 24 precomputed variable-thrust flights over 1 km on level ground. A separate calculator compares up to 12 equal hops with the default vehicle and a height or camera limit. It tests which unconstrained arcs fit and which can be replanned under the ceiling. The crater example illustrates how terrain changes the trade-off.

You can reproduce the variable-thrust study for an 80 m ceiling in a separate Python environment.

```bash
python -m pip install numpy scipy casadi
python web/site/MoonFall-ceiling.py --distance 1000 --ceiling 80 --compare 4 --output path.csv
```

## Terrain and lighting

Launch sites span 80.2°–90° S. The [NASA LRO LOLA polar elevation grid](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/ldem_80s_80m.lbl) provides 80 m samples at the pole. Mons Mouton also uses NASA GSFC’s adjusted Site 20 grids with spacing down to 5 m. The repository includes the terrain tiles.

The renderer streams finer terrain near the drone. A moving 12 m MuJoCo heightfield samples the local surface every 12.5 cm. The simulator levels the launch pad and adds small craters, rocks and regolith texture. This extra detail does not increase the resolution of the survey. Use **Local solar hour** to change the approximate sun direction and turn off **Fill light** to inspect shadows. The simulation is unsuitable for selecting real landing sites.

## Model downloads

The [Explorer](https://pastord.github.io/moonfall-drone-models/) lets you separate components and inspect frames and collision geometry. The downloads below follow the live site. Use the `v0.1.0` Git tag to reproduce this release.

| Download | Repository path | Contents |
| --- | --- | --- |
| [GLB](https://pastord.github.io/moonfall-drone-models/moonfall.glb) | `glb/moonfall.glb` | Full visual assembly with component groups in glTF’s Y-up convention |
| [ROS 2 / URDF](https://pastord.github.io/moonfall-drone-models/ros2.zip) | `ros2/moonfall_description/urdf/moonfall.urdf` | Robot description, meshes and launch file |
| [MuJoCo / MJCF](https://pastord.github.io/moonfall-drone-models/mujoco.zip) | `mujoco/moonfall.xml` | Free body, four actuators, IMU, cameras, contact geometry and flat floor |
| [USD](https://pastord.github.io/moonfall-drone-models/usd.zip) | `usd/moonfall.usdc` and `usd/lunar_scene.usda` | Rigid body and a scene with lunar gravity, light and floor |

The URDF, MJCF and USD models use metres and Z up, with the origin at the centre of mass, 0.57 m above the nominal foot plane. They share 27 visual meshes, five spherical collision proxies and 12 frames for three feet, six nozzles, the IMU, nadir camera and thrust reference.

**MuJoCo.** Keep the archive’s folder structure intact because the MJCF references meshes under `ros2/`. With the Python dependencies installed, run `python -m mujoco.viewer --mjcf=mujoco/moonfall.xml` from the project or archive root. The controls are lift in newtons followed by roll, pitch and yaw torque in N·m. The native scene uses fixed wet mass. The browser adds fuel depletion, terrain and flight control.

**ROS 2.** Copy `ros2/moonfall_description` into your workspace’s `src/` directory. Source your ROS 2 installation and run these commands from the workspace root.

```bash
colcon build --packages-select moonfall_description
source install/setup.bash
ros2 launch moonfall_description description.launch.py
```

In RViz, set the fixed frame to `base_link` and add a RobotModel display using the robot description topic.

## Build and test from source

Use Python 3.12 and Node.js 24. From the root of a checkout or extracted source archive, build the site and start the local HTTP server.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r web/requirements.txt
npm ci --prefix web --ignore-scripts
python web/build.py
python scripts/preview.py
```

Open the URL printed by the server. The build writes the site, WebAssembly runtime, documentation and model archives to `.build-pages/`. Serve that directory over HTTP so the browser can load modules and workers.

After building, run the model, terrain and flight checks in the same environment.

```bash
python tests/check_models.py
node web/test_terrain.mjs
node web/test_flight.mjs --extended
```

The extended flight suite includes the mission tests for terrain data, fuel reach, flight settings, long-range flight and multi-hop landings. GitHub Actions runs the checks on pull requests and publishes successful builds from `main` to GitHub Pages.

To regenerate the native model files and web frame data from the GLB, run `python scripts/export.py`. To regenerate the polar tiles, download the [LOLA grid](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/ldem_80s_80m.img) and run `python web/pack_polar.py /path/to/ldem_80s_80m.img`.

## Credits and license

Lunar Hoper is based on the MoonFall project. The model uses NASA/JPL-Caltech imagery as its visual reference. The surface rendering draws on the [PROMISE rover models](https://github.com/PastorD/promise-rover-models). The [MIT license](LICENSE) covers the software and documentation. See [NOTICE.md](NOTICE.md) for attribution and separate terms for data, visual assets and dependencies.
