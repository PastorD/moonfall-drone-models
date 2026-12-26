# MoonFall drone models

Explore a three-legged MoonFall lunar drone, plan a hop over Mons Mouton and try to match the optimized flight by hand. This is an independent simulation based on the [NASA/JPL-Caltech MoonFall imagery](https://www.nasa.gov/gallery/moonfall-drones/) and the December configuration.

[Model explorer](https://pastord.github.io/moonfall-drone-models/) · [MuJoCo flight](https://pastord.github.io/moonfall-drone-models/?view=mujoco) · [Lunar hop optimizer](https://pastord.github.io/moonfall-drone-models/?view=optimizer)

![MoonFall three-legged lunar drone](previews/moonfall.png)

## Fly a hop

1. Open **MuJoCo**. Click the landing map to compute a trajectory. You can also enter east and north offsets in metres and press **Plan hop**. The first example flies 150 m east and 60 m north. Select **Full** for the 4,096 m region.
2. Check the terrain profile. Orange is full thrust during boost, dashed cyan is ballistic coast and violet is the braking burn. Adjust **Touchdown speed** to request a descent of 0.20, 0.35 or 0.60 m/s. If the terrain is too rough, try a nearby point.
3. Press **Fly trajectory**. Use **Route** for the whole arc or **Follow**, **Overhead** and **Chase** to inspect the vehicle. Drag to orbit and scroll or pinch to zoom in the external views. Use **Downward** or **Body down** to see the landing site from the drone. Change local solar hour to watch the sunlight and shadows move.
4. To fly yourself, choose **Manual** before launch or **Take over** during automatic flight. The target, trajectory, fuel budget and elapsed clock stay fixed for that attempt. **Reset** returns to the pad with the same plan.
5. The flight report opens after contact and settling. Download the CSV to compare measured state, commanded thrust and body torques against the planned path. The map shows the actual ground track in cyan. The white curve in the height plot shows the actual path projected onto the planned heading.

### Onboard cameras

Select either camera from the view menu in the upper left. Both share the MuJoCo `down` camera mount, 0.34 m below the body origin, with a 66° vertical field of view. You can switch during the hop or while paused.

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

| Quantity | Simulator value |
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

**MuJoCo** uses the same numerical solver with the simulator parameters above. It rotates the flight plane toward the chosen azimuth, adjusts endpoint elevation for the highest foot contact and imposes zero horizontal velocity, the requested descent rate, upright attitude and zero pitch rate. It checks clearance over the terrain and rejects excessive height differences under the feet. The separate flat-ground link passes the range to the optimizer for comparison.

The objective is minimum propellant over two full-thrust burns and a free-duration coast. Sequential quadratic programming varies burn and coast times and a piecewise constant torque profile. Integration accounts for changing mass. The solution is a local estimate within this family of schedules. The simulation uses feedforward thrust and torque plus attitude, angular rate, along-track and terminal vertical feedback. MuJoCo integrates the actual motion and resolves ground contact. The planned path remains a reference throughout the attempt.

## Lunar surface

The terrain and sunlight adapt the [PROMISE explorer at 181ec50](https://github.com/PastorD/promise-rover-models/tree/181ec50ed5e2011c8b79cd304f948502c4434f7c). The origin is at 85.42088° S, 31.6218° E on Mons Mouton. The terrain blends sampled NASA GSFC LOLA grids at 5, 20, 80 and 320 m spacing. Sub-grid craters, rocks and roughness are procedural. The launch pad is level. At the outer survey boundary the last measured elevations blend into procedural ridges. Those distant ridges provide a visual horizon outside the flight area.

The WebGL renderer streams quadtree tiles across a 32.768 km square. Near the vehicle the smallest patches are 2 m wide with 12.5 cm spacing. A worker generates children before retiring a parent. Shared edges match in height and surface normal, including while tiles at different resolutions are loading. Overlapping shadow maps cover the foreground and nearby slopes. Fine regolith, crater and rim textures add shading detail without changing the heightfield. Four rock size bands use different visibility radii. Terrain and rocks regenerate from world coordinates so revisiting a site gives the same geometry. Near the ground a moving 12 m MuJoCo heightfield samples the same surface at 12.5 cm intervals. Collision uses smooth rock envelopes and five spherical vehicle proxies.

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

Run `python scripts/export.py` to regenerate the OBJ groups, URDF, USD body, MJCF and web frame data from the full GLB. The web build creates `.build-pages/` with all dependencies, model archives and the README. The terrain test checks mixed-resolution seams, survey boundaries and both onboard camera orientations. The extended flight test exercises 90 target requests, terrain regeneration, the optimizer, manual flight and automatic-to-manual handoff.

The GitHub Actions workflow in `.github/workflows/pages.yml` builds and tests pull requests. A push to `main` deploys the tested site to GitHub Pages when **Settings → Pages → Source** is set to **GitHub Actions**. The optional initial publishing script `bash scripts/publish.sh` uses an authenticated GitHub CLI to create the public PastorD repository, push an initial main branch and enable the Pages workflow. It stops if the remote already has different work.

See [NOTICE.md](NOTICE.md) for attribution and [LICENSE](LICENSE) for code terms.
