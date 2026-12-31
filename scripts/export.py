"""Reproduce the native MoonFall models from glb/moonfall.glb. SI, ENU, Z up."""
from pathlib import Path
import struct
import json
from xml.etree import ElementTree as ET

import numpy as np
from pxr import Usd, UsdGeom, UsdPhysics, UsdShade, Gf, Vt, Sdf

ROOT = Path(__file__).resolve().parents[1]
ROS = ROOT / "ros2/moonfall_description"
COM = 0.57
MASS = 250
INERTIA = (60, 60, 72)
CENTER = np.array([0., 0., COM])


def fmt(vec):
    return " ".join(f"{n:.8g}" for n in vec)


def write_xml(el, dest):
    ET.indent(el, '  ')
    dest.write_bytes(ET.tostring(el, encoding="utf-8", xml_declaration=True) + b"\n")


def decode():
    raw = (ROOT / 'glb/moonfall.glb').read_bytes()
    end = 20 + struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:end])
    chunks = [[] for _ in doc["materials"]]
    frames = {}

    def array(i):
        a = doc["accessors"][i]
        buf = doc["bufferViews"][a['bufferView']]
        assert 'byteStride' not in buf
        dtype = {5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']]
        dim = {'SCALAR':1,'VEC3':3}[a['type']]
        offset = end + 8 + buf.get("byteOffset",0) + a.get("byteOffset",0)
        return np.frombuffer(raw, dtype, a['count']*dim, offset).reshape(-1, 3)

    def enu(v):
        return v[:, [0,2,1]] * [1,-1,1]

    def visit(i, origin):
        node = doc['nodes'][i]
        assert not set(node).intersection(('rotation','scale','matrix')), "Bake node TRS before exporting"
        origin = origin + np.array(node.get('translation',[0.,0.,0.]))
        if "mesh" in node:
            group = []
            for part in doc["meshes"][node["mesh"]]["primitives"]:
                attrs = part['attributes']
                verts = enu(array(attrs['POSITION']) + origin) - CENTER
                norms = enu(array(attrs['NORMAL']))
                faces = array(part['indices']).astype('i4')
                chunks[part['material']].append((verts, norms, faces))
                group.append(verts)
            name = node['name']
            for pattern, stem in [('dished pad','foot'), ('nozzle','nozzle')]:
                if pattern in name:
                    points = np.vstack(group)
                    low = points[points[:,2] <= points[:,2].min()+.008]
                    center = .5*(low.max(0)+low.min(0))
                    center[2] = low[:,2].min()
                    frames[stem+'_'+name.split()[3]] = center
        for child in node.get('children', []):
            visit(child, origin)

    visit(doc["scenes"][0]["nodes"][0], np.zeros(3))
    frames.update(imu=np.zeros(3), nadir=np.array([0,0,-.34]), thrust=np.zeros(3))
    parts = []
    for m, group in zip(doc['materials'], chunks):
        tag = 'm'+m['name'].split()[0]+'_'+m['name'].split('/ ')[1].lower().replace(' • ','_').replace(' ','_')
        pbr = m['pbrMetallicRoughness']
        verts, norms, faces = zip(*group)
        offsets = np.cumsum([0]+[len(v) for v in verts[:-1]])
        parts.append((tag, pbr, np.vstack(verts), np.vstack(norms), np.vstack([v+offset for v,offset in zip(faces,offsets)])))
    return parts, frames


def native(parts, frames):
    E = ET.SubElement
    robot = ET.Element('robot', name='moonfall')
    link = E(robot,'link',name='base_link')
    inert = E(link,'inertial')
    E(inert,'origin',xyz='0 0 0',rpy='0 0 0')
    E(inert,'mass',value=str(MASS))
    E(inert,'inertia',ixx='60',iyy='60',izz='72',ixy='0',ixz='0',iyz='0')

    mj = ET.Element('mujoco',model='MoonFall')
    E(mj,'compiler', angle='radian',meshdir='../ros2/moonfall_description/meshes',inertiafromgeom='false')
    E(mj,'option',timestep='0.004166666666666667',gravity='0 0 -1.62',integrator='RK4',cone='elliptic')
    defaults=E(mj,'default')
    E(defaults,'geom',solref='.040 1.05',solimp='.75 .96 .015',friction='1 .02 .001',condim='4')
    E(mj,'statistic',center='0 0 0.6',extent='2.6')
    assets = E(mj,'asset')
    world = E(mj,'worldbody')
    E(world,'light',pos='3 -4 5',dir='-.25 .2 -1',diffuse='1 .98 .94')
    E(world,'geom',name='ground',type='plane',size='0 0 .1',rgba='.27 .26 .25 1')
    body = E(world,'body',name='base_link',pos=f'0 0 {COM}')
    E(body,'freejoint',name='flight')
    E(body,'inertial',mass=str(MASS),pos='0 0 0',diaginertia=fmt(INERTIA))
    E(body,'camera',name='down',pos='0 0 -.34',fovy='66')
    E(body,'camera',name='chase',pos='-3 0 1.3',xyaxes='0 -1 0 .37 0 .93',mode='track')
    for name, p in frames.items():
        E(robot,'link',name=name)
        j=E(robot,'joint',name=name+'_mount',type='fixed')
        E(j,'parent',link='base_link')
        E(j,'child',link=name)
        E(j,'origin',xyz=fmt(p),rpy='0 0 0')
        E(body,'site',name=name,pos=fmt(p),size='.012',group='3')
    mjact = E(mj,'actuator')
    for name, gear, limit in [('lift','0 0 1 0 0 0','0 1200'),('roll','0 0 0 1 0 0','-20 20'),
                              ('pitch','0 0 0 0 1 0','-20 20'),('yaw','0 0 0 0 0 1','-20 20')]:
        E(mjact,'motor',name=name,site='thrust',gear=gear,ctrlrange=limit,ctrllimited='true')
    sensors = E(mj,'sensor')
    for key in ['accelerometer','gyro']:
        E(sensors,key,name=key,site='imu')
    E(sensors,'framequat',name='attitude',objtype='body',objname='base_link')

    stage = Usd.Stage.CreateNew(str(ROOT/'usd/moonfall.usdc'))
    UsdGeom.SetStageUpAxis(stage,UsdGeom.Tokens.z)
    UsdGeom.SetStageMetersPerUnit(stage,1)
    UsdPhysics.SetStageKilogramsPerUnit(stage,1)
    vehicle = UsdGeom.Xform.Define(stage,'/MoonFall')
    vehicle.AddTranslateOp().Set((0,0,COM))
    root=vehicle.GetPrim()
    stage.SetDefaultPrim(root)
    UsdPhysics.RigidBodyAPI.Apply(root)
    mass=UsdPhysics.MassAPI.Apply(root)
    mass.CreateMassAttr(MASS)
    mass.CreateCenterOfMassAttr(Gf.Vec3f(0))
    mass.CreatePrincipalAxesAttr(Gf.Quatf(1))
    mass.CreateDiagonalInertiaAttr(Gf.Vec3f(*INERTIA))
    for name,p in frames.items():
        UsdGeom.Xform.Define(stage,'/MoonFall/Frames/'+name).AddTranslateOp().Set(Gf.Vec3d(*p))
    spheres=[(name,p+[0,0,.074],.074) for name,p in frames.items() if name.startswith('foot_')]
    spheres += [('core',np.array([0.,0.,.015]),.354),('top',np.array([0.,0.,.37]),.18)]
    for name, p, radius in spheres:
        col=E(link,'collision',name=name+'_contact')
        E(col,'origin',xyz=fmt(p))
        E(E(col,'geometry'),'sphere',radius=str(radius))
        E(body,'geom',name=name+'_contact',pos=fmt(p),type='sphere',size=str(radius),group='3',rgba='.1 .8 .7 .25')
        col=UsdGeom.Sphere.Define(stage,'/MoonFall/Collision/'+name)
        col.CreateRadiusAttr(radius)
        col.AddTranslateOp().Set(Gf.Vec3d(*p))
        col.CreatePurposeAttr(UsdGeom.Tokens.guide)
        col.CreateVisibilityAttr(UsdGeom.Tokens.invisible)
        UsdPhysics.CollisionAPI.Apply(col.GetPrim())

    for tag, mat, verts, norms, faces in parts:
        rgb = mat['baseColorFactor'][:3]
        rgba=fmt([*(np.array(rgb)**(1/2.2)),1])
        with (ROS/'meshes'/f'{tag}.obj').open('w') as f:
            f.write('# MoonFall, metres relative to base_link, +Z up\n')
            np.savetxt(f,verts,fmt='v %.7g %.7g %.7g')
            np.savetxt(f,norms,fmt='vn %.6g %.6g %.6g')
            np.savetxt(f,np.repeat(faces+1,2,axis=1),fmt='f %d//%d %d//%d %d//%d')
        visual = E(link,'visual',name=tag)
        E(E(visual,'geometry'),'mesh',filename=f'package://moonfall_description/meshes/{tag}.obj')
        E(E(visual,'material',name=tag),'color',rgba=rgba)
        E(assets,'mesh',name=tag,file=tag+'.obj',inertia='shell')
        E(body,'geom',name=tag,type='mesh',mesh=tag,rgba=rgba,group='2',contype='0',conaffinity='0',mass='0')
        mesh=UsdGeom.Mesh.Define(stage,'/MoonFall/Visual/'+tag)
        mesh.CreatePointsAttr(Vt.Vec3fArray.FromNumpy(verts.astype('f4')))
        mesh.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(norms.astype('f4')))
        mesh.SetNormalsInterpolation(UsdGeom.Tokens.vertex)
        mesh.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(faces.flatten()))
        mesh.CreateFaceVertexCountsAttr(Vt.IntArray.FromNumpy(np.full(len(faces),3,'i4')))
        mesh.CreateSubdivisionSchemeAttr('none')
        mesh.CreateDoubleSidedAttr(True)
        mesh.CreateDisplayColorAttr([Gf.Vec3f(*rgb)])
        m=UsdShade.Material.Define(stage,'/MoonFall/Looks/'+tag)
        sh=UsdShade.Shader.Define(stage,m.GetPath().AppendChild('PBR'))
        sh.CreateIdAttr('UsdPreviewSurface')
        sh.CreateInput('diffuseColor',Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*rgb))
        for key in ['metallic','roughness']:
            sh.CreateInput(key,Sdf.ValueTypeNames.Float).Set(mat.get(key+'Factor',1))
        m.CreateSurfaceOutput().ConnectToSource(sh.ConnectableAPI(),'surface')
        UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(m)
    stage.GetRootLayer().Save()
    write_xml(robot,ROS/'urdf/moonfall.urdf')
    write_xml(mj,ROOT/'mujoco/moonfall.xml')
    (ROOT/'web/data/vehicle.json').write_text(json.dumps(dict(com=COM,mass=MASS,inertia=INERTIA,
        frames={k:v.round(7).tolist() for k,v in frames.items()},
        contacts=[[name,*np.round(pos,7),r] for name,pos,r in spheres],
        triangles=sum(len(p[-1]) for p in parts)),indent=2)+'\n')


if __name__ == '__main__':
    native(*decode())
