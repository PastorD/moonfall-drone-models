# MoonFall drone models

Use **Lunar Hoper** to explore a three-legged MoonFall lunar drone, plan a series of hops around the lunar south pole and try to match the optimized flight by hand. This is an independent simulation based on the [NASA/JPL-Caltech MoonFall imagery](https://www.nasa.gov/gallery/moonfall-drones/) and the December configuration.

[Model explorer](https://pastord.github.io/moonfall-drone-models/) · [Simulation](https://pastord.github.io/moonfall-drone-models/?view=mujoco) · [Lunar hop optimizer](https://pastord.github.io/moonfall-drone-models/?view=optimizer) · [Multi-hop analysis](https://pastord.github.io/moonfall-drone-models/?view=analysis)

![MoonFall three-legged lunar drone](previews/moonfall.png)

## Plan a south pole mission

[Choose a launch site](https://pastord.github.io/moonfall-drone-models/?view=mujoco&atlas=1) · [Try a three-hop return flight at Connecting Ridge](https://pastord.github.io/moonfall-drone-models/?view=mujoco&lat=-89.4632&lon=-137.49&route=150,60~-80,85~0,0&camera=route)

1. Open **Site map** in **Simulation**. Tap the shaded relief, choose a landmark, or enter latitude in degrees south and longitude in degrees east (negative west). Zoom around the marker to refine its position. The overview has 0° longitude at the top. At 16× and above it displays the local 80 m grid. **Set launch site** loads the new terrain and checks the same waypoint offsets again.
2. Tap the local map to move the highlighted target. Press **+ Add hop**, then tap to place the next target. **Return home** appends the launch pad. The local map is north up and all east and north inputs are in metres from the original pad. Each hop spans 25 m to 16 km. All stops must lie inside the mapped 16 km radius around the pad. A route can have up to 12 hops.
3. Select a numbered row to inspect or edit that hop. Use **×** to remove a stop. If the terrain check fails, **Find nearby target** searches for an alternative within about 33 m. The optimizer checks the route in the chosen order, marks the first infeasible leg and blocks automatic launch until it passes.
4. Review the total airborne time, range, planned fuel and reserve. The camera switches to **Route** when you add a second hop unless you already chose a view. Select **Route** in the upper left to fit the whole plan at any time. **Copy link** saves the launch coordinates, ordered targets, camera and flight settings in a URL. Press **Fly** to start. An unsuccessful landing, a failed replan or a manual takeover ends the sequence at that stop.
5. The report lists each result, landing error and fuel burn, followed by totals and last-hop telemetry. **Export CSV** includes mission and per-hop time, position in the original site frame, controls, reference, remaining fuel, launch coordinates and the applied flight settings.

Each hop is optimized separately. The initial budget subtracts predicted propellant after each leg, keeping dry mass fixed at wet mass minus initial propellant (212.5 kg by default). After 2.4 s of settling at a successful stop, the simulator replans the remaining legs from the measured horizontal position and unburned propellant. It assumes ideal repositioning at rest to the next takeoff pitch, with 2 cm of clearance above unprepared ground. This short preparation costs no modeled propellant or time. Only **Reset** starts a fresh mission with a full tank.

With **Show trajectory** enabled, the four external cameras draw the selected hop in boost, coast and brake colours. Thinner light blue lines show the other solved hops. In **Route**, numbers on those lines match the hop list. Click a numbered row to change the highlight. While placing a new target, the existing arcs remain visible. The two onboard views keep their camera reticle and target marker.

## Change flight settings

Open [Simulation → Flight settings](https://pastord.github.io/moonfall-drone-models/?view=mujoco&settings=1) before launch. The panel shows usable fuel, dry mass, lunar thrust-to-weight ratio and angular acceleration as you edit. **Apply & replan** keeps the waypoints, recalculates each leg and refreshes the map. **Cancel** discards your edits. During or after a flight, use **Reset** to return to the pad with the same settings. To recover the example vehicle, select **Restore defaults** and apply.

| Control | Effect |
| --- | --- |
| Wet mass and propellant fraction | Set initial mass and usable fuel. Later hops carry the measured reserve. |
| Max thrust and specific impulse (Isp) | Set the engine limit and fuel flow in automatic and manual flight. |
| Max torque and pitch inertia | Limit the total body torque and set roll and pitch inertia. Yaw inertia stays at 1.2 times pitch inertia. |
| Takeoff and landing pitch | Fix a signed angle, allow a symmetric ± limit, or let the solver choose. Positive pitch points toward the target. Free pitch can exceed the 15° soft landing threshold. |
| Touchdown speed | Set the planned downward speed from 0.05 to 0.95 m/s. |
| Height limit | Leave it off, set a maximum rise above each takeoff, or derive it from target cm/pixel, vertical pixels, vertical field of view and margin. |

**Distance** in the hop planner moves the selected target along the current bearing. For a new blank target the direction is east. East and north remain relative to the original launch site.

Camera mode uses the stabilized downward view and the same sampling calculation as **Analysis**. The planner reserves 0.57 m for the vehicle plus your margin and checks the predicted camera height above sampled terrain along the arc. A depression can rule out a hop that would fit on level ground. The limit applies to the planned trajectory. Tracking error and manual controls can take the vehicle outside it.

## Fly a hop

1. Open **Simulation**. Click the landing map to compute a trajectory. You can also enter east and north offsets in metres and press **Plan hop**. The first example flies 150 m east and 60 m north. Select **Full** to see the entire 16 km radius. Drag the map to pan or use the crosshair to return to the active hop.
2. Check the terrain profile. Orange is full thrust during boost, dashed cyan is ballistic coast and violet is the braking burn. Adjust **Touchdown speed** in **Flight settings** to change the default 0.35 m/s descent. If the terrain is too rough, try a nearby point.
3. Press **Fly trajectory**. Use **Route** for the whole arc or **Follow**, **Overhead** and **Chase** to inspect the vehicle. Drag to orbit and scroll or pinch to zoom in the external views. Use **Downward** or **Body down** to see the landing site from the drone. Change local solar hour to watch the sunlight and shadows move.
4. To fly yourself, choose **Manual** before launch or **Take over** during automatic flight. The target, trajectory, fuel budget and elapsed clock stay fixed for that attempt. **Reset** returns to the pad with the same plan.
5. The flight report opens after contact and settling. Download the CSV to compare measured state, commanded thrust and body torques against the planned path. The map shows the actual ground track in cyan. The white curve in the height plot shows the actual path projected onto the planned heading.

### Onboard cameras

Select either camera from the view menu in the upper left. Both share the MuJoCo `down` camera mount, 0.34 m below the body origin, with a default 66° vertical field of view. The camera resolution option in **Flight settings** sets the field of view for both cameras. You can switch during the hop or while paused.

- [Downward](https://pastord.github.io/moonfall-drone-models/?view=mujoco&camera=down) keeps north at the top and the optical axis vertical, even when braking.
- [Body down](https://pastord.github.io/moonfall-drone-models/?view=mujoco&camera=body) follows the actual vehicle orientation along body −Z. During a large tilt you may see the horizon.

The white cross marks the optical axis. With **Show trajectory** enabled, an orange ring marks the target when it is in view. The side panel still shows the full planned path. The default **Fill light** makes terrain in shadow easier to read. Turn it off to see direct illumination alone.

### Manual controls

| Key | Command |
| --- | --- |
| W / S | Tilt north / south |
| A / D | Tilt west / east |
| ↑ / ↓ | Increase / decrease throttle |
| Space / X | Full thrust / cut thrust |
| H | Set thrust to balance weight at the current tilt |
| P | Pause or resume |

The touch controls perform the same commands. Directions are relative to the map, independent of the camera. Release the tilt keys to level the body. Lateral velocity persists until you tilt the other way and thrust. H cannot cancel existing vertical speed. Use the throttle slider to set a precise value. Automatic flight starts at 2× and manual mode starts at 1×.

### Read the flight report

Accuracy is the horizontal distance from the settled body origin to the map target. The path RMS compares three-dimensional positions at equal elapsed times, with the reference held at its endpoint after the planned duration. Contact speed and tilt use the state just before contact. The simulation cuts thrust and allows 2.4 s of damped contact before evaluating the final pose.

A successful attempt must settle within 2 m of the goal. The contact limits are 1 m/s vertical speed, 0.65 m/s horizontal speed and 15° tilt. Final limits are 24° tilt, 0.16 m/s translation and 0.32 rad/s rotation. These are game and simulation thresholds. Negative fuel difference on a missed target or hard landing receives no credit. For a takeover the report includes all fuel consumed before and after the switch. A manual flight without a valid target has no fuel baseline.

The report gives actual fuel minus planned fuel in kilograms and as a percentage of the plan. A small negative result is possible because the optimized endpoint is exact while the landing tolerances allow residual speed and position error.

## Dynamics and optimizer

The simulator uses a six-degree-of-freedom MuJoCo free body in east, north, up coordinates. A single commanded thrust acts through the centre of mass along body +Z. Turning the body steers that force. Three independent torque actuators provide attitude control. The browser caps their combined magnitude. The engine bells and plumes are visual.

| Quantity | Simulator default |
| --- | --- |
| Wet mass / usable propellant | 250 kg / 37.5 kg |
| Maximum thrust / specific impulse | 1,200 N / 220 s |
| Principal inertia | 60, 60, 72 kg·m² |
| Maximum torque magnitude | 20 N·m |
| Lunar gravity | 1.62 m/s² |
| Physics step | 1/240 s, RK4 |
| Default vertical speed at contact | −0.35 m/s |

Mass decreases by the integrated main-engine thrust divided by the effective exhaust velocity, 9.80665 × Isp. Inertia stays constant. The model omits attitude propellant, engine response delays, sensor noise, navigation errors and soil deformation. Geometry and simulation values are illustrative. This project has no flight certification or NASA endorsement.

**Hop optimizer** solves the planar, level-ground problem from rest to rest. Change mass, fuel fraction, thrust, specific impulse, range, takeoff and landing pitch constraints, torque and inertia. Scrub the trajectory, thrust and torque plots together, or export the switching times to CSV. Open the method panel for the equations and references.

**Simulation** uses the same numerical solver with the selected vehicle settings. It rotates the flight plane toward the chosen azimuth and adjusts endpoint elevation for the rotated contact points. It imposes zero horizontal velocity, the requested descent rate, the selected pitch constraints and zero pitch rate. It checks clearance over the terrain and rejects excessive height differences under the feet. **Flat-ground solver** passes the selected leg’s distance, departure mass, remaining fuel fraction, engine and attitude settings to the rest-to-rest optimizer for comparison. That comparison has no terrain, descent rate or height limit.

The objective is minimum propellant over two full-thrust burns and a free-duration coast. Sequential quadratic programming varies burn and coast times and a piecewise constant torque profile. Integration accounts for changing mass. The solution is a local estimate within this family of schedules. The simulation uses feedforward thrust and torque plus attitude, angular rate, along-track and terminal vertical feedback. MuJoCo integrates the actual motion and resolves ground contact. The planned path remains a reference throughout the attempt.

## Fuel reach and multi-hop analysis

[Try a long first hop followed by a short approach](https://pastord.github.io/moonfall-drone-models/?view=mujoco&route=7655,3171~8056,3337&camera=route) · [Compare hop counts and camera limits](https://pastord.github.io/moonfall-drone-models/?view=analysis)

**Hop range** centres on the departure point of the selected leg. The teal area estimates where that hop can go. The number under the map is the level-ground estimate, about 14.54 km at launch with the default 37.5 kg tank and 0.35 m/s touchdown. The map uses the current vehicle and rise limit with the same two-burn solver at seven elevation gradients from −45% to +45%, interpolates fuel-limited distance by the target’s height difference divided by horizontal range and masks the 25 m exclusion zone and survey boundary. Gradients outside this interval use the closest estimate.

Tap a **white dot** to choose a suggested landing that passed the planner’s full trajectory, fuel, foot contact and terrain clearance checks. Other points in teal can fail these checks. All clicks and coordinate entries check the route again. The estimate uses the fuel available **before** the selected hop, with no propellant set aside for later stops or a return home. **+ Add hop** uses the reserve after the final planned landing. The simulation replans with the position and fuel measured after each successful landing.

**Analysis** includes 24 variable-thrust solutions for 1 km over flat terrain, a height-constrained two-burn calculator for other distances, an idealized crater crossing and a camera sampling calculator. CSV downloads contain the plotted data. The simulator still flies the boost, coast and brake plan. The analysis assumes ideal throttling and flat ground except in the crater illustration.

The variable-thrust profiles in `web/data/study` were computed using `web/site/MoonFall-ceiling.py` with 320 control intervals per leg. File names specify maximum rise in metres. The 1000 m case represents a nonbinding ceiling. To reproduce the 80 m comparison in a separate Python environment, run

```bash
python -m pip install numpy scipy casadi
python web/site/MoonFall-ceiling.py --distance 1000 --ceiling 80 --compare 4 --output path.csv
```

## Lunar surface

The terrain and sunlight adapt the [PROMISE explorer at 181ec50](https://github.com/PastorD/promise-rover-models/tree/181ec50ed5e2011c8b79cd304f948502c4434f7c). The site map uses the [NASA LRO LOLA polar elevation product](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/ldem_80s_80m.lbl), LDEM_80S_80M V2.0. Its 7,600 × 7,600 samples are spaced 80 m apart at the pole. Heights are relative to a 1,737,400 m lunar radius. Launch sites span 80.2°–90° S. At the edges of the polar grid, map shading and target selection stop at the available LOLA data with two pixels reserved for interpolation. The home site at 85.42088° S, 31.6218° E on Mons Mouton also uses the adjusted NASA GSFC Site 20 grids at 5, 20, 80 and 320 m spacing, blending into regional elevations over 1–1.92 km.

The site map starts with a 640 m overview. The simulator loads the surrounding full-resolution tiles, projects local east and north through the tangent plane into the south polar stereographic grid, and interpolates elevations relative to launch. The landing map, terrain mesh, flight clearance checks and MuJoCo contacts use the same local surface. The launch pad is leveled within 2 m. The renderer lowers the distant mesh edge beyond 18.5 km. The textured regolith, small impact craters, rocks and surface roughness are repeatable simulation details. Do not interpret them as surveyed hazards or use the simulator to select real landing sites.

To regenerate the terrain tiles, download [the PDS grid](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/ldem_80s_80m.img) and run `python web/pack_polar.py /path/to/ldem_80s_80m.img` with Python 3.11+ and NumPy. The script checks the source hash. The compressed tiles are included in Git and require no external data service at runtime.

The WebGL renderer streams quadtree tiles across a 65.536 km square. Near the vehicle the smallest patches are 2 m wide with 12.5 cm spacing. A worker generates children before retiring a parent. Shared edges match in height and surface normal, including while tiles at different resolutions are loading. Overlapping shadow maps cover the foreground and nearby slopes. Fine regolith, crater and rim textures add shading detail without changing the heightfield. Four rock size bands use different visibility radii. Terrain and rocks regenerate from world coordinates so revisiting a site gives the same geometry. Near the ground a moving 12 m MuJoCo heightfield samples the same surface at 12.5 cm intervals. Collision uses smooth rock envelopes and five spherical vehicle proxies.

The 24-hour slider divides a lunar solar day into 24 parts. The example uses a fixed −1.5° subsolar latitude and PROMISE regolith shading. It is an approximate illumination study. Switch off **Fill light** for darker shadows. The lower-detail CPU rendering fallback is available with `?view=mujoco&cpu`.

## Model files

| Path | Use |
| --- | --- |
| `glb/moonfall.glb` | Full visual assembly with component groups for the exploded view |
| `ros2/moonfall_description/urdf/moonfall.urdf` | ROS 2 description with 27 mesh groups, fixed frames, inertia and collisions |
| `usd/moonfall.usdc` | Z-up rigid body with materials and collision geometry |
| `usd/lunar_scene.usda` | Standalone scene referencing the USD body with lunar gravity, light and floor |
| `mujoco/moonfall.xml` | Native free-flying MJCF, IMU, cameras, contact geometry and four actuators |

The explorer offers downloads for all four formats. Preserve the folder structure when unpacking the MJCF archive because it uses the same OBJ files as the URDF. In the native models, the origin is at the centre of mass, 0.57 m above the nominal foot plane. The 12 fixed frames locate three feet, six nozzles, the IMU, nadir camera and thrust reference. The GLB uses glTF's Y-up convention. The exporter converts the visual mesh to Z-up in metres.

Open the native scene with `python -m mujoco.viewer --mjcf=mujoco/moonfall.xml`. Set controls in order with lift in newtons followed by roll, pitch and yaw torque in N·m. The native XML starts at wet mass on a flat floor. Fuel depletion, moving topography and the flight controller are in the browser integration. To use ROS 2, place `ros2/moonfall_description` under your workspace's `src` directory and run the following from the workspace root with ROS 2 sourced.

```bash
colcon build --packages-select moonfall_description
source install/setup.bash
ros2 launch moonfall_description description.launch.py
```

Open RViz with `base_link` as the fixed frame and add RobotModel using the description topic. A separate pose source can place the base in a world frame.

## Build and test

For the prebuilt archive, extract it and run `python3 scripts/preview.py`. Open the local URL it prints. The site uses local modules, web workers and WASM, so serve it over HTTP.

From a source checkout, use Python 3.12 and Node 24. Run these commands from the project root.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r web/requirements.txt
npm ci --prefix web --ignore-scripts
python tests/check_models.py
python web/build.py
node web/test_terrain.mjs
node web/test_flight.mjs --extended
python scripts/preview.py
```

Run `python scripts/export.py` to regenerate the OBJ groups, URDF, USD body, MJCF and web frame data from the full GLB. The web build creates `.build-pages/` with all dependencies, model archives and the README. The terrain test checks mixed-resolution seams, survey boundaries and both onboard camera orientations. The extended flight test exercises 90 target requests, terrain regeneration, the optimizer, manual flight and automatic-to-manual handoff. It also runs `web/test_mission.mjs`, which verifies the decoded tiles against the PDS source hash, checks the analysis and fuel estimates, flies a 14.4 km approach and exercises three round trips with nine landings across three sites.

The GitHub Actions workflow in `.github/workflows/pages.yml` builds and tests pull requests. A push to `main` deploys the tested site to GitHub Pages when **Settings → Pages → Source** is set to **GitHub Actions**. The optional initial publishing script `bash scripts/publish.sh` uses an authenticated GitHub CLI to create the public PastorD repository, push an initial main branch and enable the Pages workflow. It stops if the remote already has different work.

See [NOTICE.md](NOTICE.md) for attribution and [LICENSE](LICENSE) for code terms.
