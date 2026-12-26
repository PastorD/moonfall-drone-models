"""Cross-check the exported models in the native loaders, including MJCF dynamics."""
from pathlib import Path
import json
import numpy as np
from pxr import Usd, UsdGeom, UsdPhysics
from yourdfpy import URDF
import mujoco as mj

root = Path(__file__).resolve().parents[1]
a = json.loads((root / "web/data/vehicle.json").read_text())
robot = URDF.load(str(root / "ros2/moonfall_description/urdf/moonfall.urdf"))
assert robot.validate() and robot.base_link == "base_link"
base = robot.link_map["base_link"]
assert len(base.visuals) == 27 and len(base.collisions) == 5
assert base.inertial.mass == a["mass"]
assert all(v.geometry.mesh for v in base.visuals)
assert len(robot.scene.geometry) >= 27
np.testing.assert_allclose(base.inertial.inertia, np.diag(a["inertia"]))

stage = Usd.Stage.Open(str(root / "usd/lunar_scene.usda"))
assert UsdGeom.GetStageUpAxis(stage) == "Z" and UsdGeom.GetStageMetersPerUnit(stage) == 1
drone = stage.GetPrimAtPath("/World/MoonFall")
assert drone.HasAPI(UsdPhysics.RigidBodyAPI)
inertia = UsdPhysics.MassAPI(drone)
assert inertia.GetMassAttr().Get() == a["mass"]
np.testing.assert_allclose(inertia.GetDiagonalInertiaAttr().Get(), a["inertia"])
assert len([p for p in stage.Traverse() if p.IsA(UsdGeom.Mesh)]) == 27
np.testing.assert_allclose(UsdPhysics.Scene.Get(stage, "/World/Physics").GetGravityMagnitudeAttr().Get(), 1.62)
model = mj.MjModel.from_xml_path(str(root / "mujoco/moonfall.xml"))
assert (model.nmesh, model.nq, model.nv, model.nu) == (27, 7, 6, 4)
assert model.body("base_link").mass[0] == a["mass"]
np.testing.assert_allclose(model.body("base_link").inertia, a["inertia"])
np.testing.assert_allclose(model.opt.gravity, [0, 0, -1.62])
np.testing.assert_allclose(model.actuator_gear[0], [0, 0, 1, 0, 0, 0])
assert model.nsite == len(a["frames"])
for name, xyz in a["frames"].items():
    site = stage.GetPrimAtPath("/World/MoonFall/Frames/" + name)
    for position in (robot.get_transform(name)[:3, 3], site.GetAttribute("xformOp:translate").Get(), model.site(name).pos):
        np.testing.assert_allclose(position, xyz, atol=1e-6)
for i, (name, x, y, z, radius) in enumerate(a["contacts"]):
    sphere = stage.GetPrimAtPath("/World/MoonFall/Collision/" + name)
    assert sphere.HasAPI(UsdPhysics.CollisionAPI)
    geom = model.geom(name + "_contact")
    for position in (base.collisions[i].origin[:3, 3], geom.pos, sphere.GetAttribute("xformOp:translate").Get()):
        np.testing.assert_allclose(position, [x, y, z], atol=1e-6)
    np.testing.assert_allclose([geom.size[0], base.collisions[i].geometry.sphere.radius, UsdGeom.Sphere(sphere).GetRadiusAttr().Get()], radius)
    if i < 3:
        assert abs(z - radius + a["com"]) < 1e-6

data = mj.MjData(model)
data.qvel[2] = -.35
mj.mj_step(model, data, nstep=576)
assert data.ncon >= 3 and abs(data.qvel[2]) < .02 and abs(data.qpos[2] - a["com"]) < .005
data.ctrl[0] = 1200
mj.mj_step(model, data, nstep=120)
assert data.ncon == 0 and data.qvel[2] > 1.5
print("Native models agree on 12 frames, 5 contacts, mass and inertia. Drop and thrust tests passed.")
