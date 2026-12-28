"""Plan a planar MoonFall flight with bounded thrust, pitch torque and height.

Install with python -m pip install numpy scipy casadi
Tested with Python 3.12, NumPy 2.3.5, SciPy 1.17.0 and CasADi 3.8.2.
python MoonFall-ceiling.py --distance 1000 --ceiling 80 --compare 4
python MoonFall-ceiling.py --distance 1000 --gsd-cm 10 --margin 2 --output flight.csv
python MoonFall-ceiling.py --lengths 250 500 250 --ceiling 100
Each leg uses a new local optimum for the current mass. Elevation is the rise
of the body above its initial upright position. The sensor option reserves
0.57 m for the full initial body height above the ground. No surface relief,
wind, fuel for rotation, or engine lag. All CSV times exclude ground dwell.
The live simulator has a separate boost/coast/brake planner.

Assumes level terrain, a 0.35 m/s touchdown, damped ground contact,
upright reset and no fuel used between launches. All SI, angles in rad.
The optimizer returns local solutions. It does not certify infeasibility.
"""
import argparse
import os
for key in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[key]='1'

import casadi as ca
import numpy as np
from scipy.integrate import solve_ivp

G=1.62
VE=9.80665*220
F=1200.
J=60.
Q=20.
DRY=212.5
SINK=.35

def solve(d,h,m0,n=120,verbose=False):
    """Minimize fuel for one hop with piecewise constant torque and thrust."""
    opt=ca.Opti()
    T=opt.variable()
    X=opt.variable(7,n+1)
    U=opt.variable(2,n)
    # Scale position, velocity, pitch, pitch rate and burned mass to O(1).
    v=np.sqrt(d*G)
    H=min(h,.35*d+30)
    scale=ca.DM([d,H,v,v,1,1,m0*.05])
    x,z,vx,vz,th,om,burn=[X[i,:]*scale[i] for i in range(7)]
    a0,w0=th[:-1],om[:-1]
    f=U[0,:]*F
    alpha=U[1,:]*(Q/J)
    dt=T/n
    opt.subject_to(opt.bounded(2,T,210))
    opt.subject_to(X[:,0]==0)
    opt.subject_to(X[:6,-1]==ca.DM([1,0,0,-SINK/v,0,0]))
    opt.subject_to(opt.bounded(0,U[0,:],1))
    opt.subject_to(opt.bounded(-1,U[1,:],1))
    opt.subject_to(burn[-1]<=m0-DRY)
    # Single rise and descent. Keep all three feet above a level plane
    # regardless of heading. 0.858 is the full radial offset, 0.496 is
    # the sphere centre depth. With |omega| <= 1, all foot heights have
    # second derivatives below 5.4 m/s^2. The chord allowance 5.4 dt²/8
    # therefore guards the space between nodes. At the two end intervals
    # positive lift and the upright endpoint conditions guard contact.
    opt.subject_to(opt.bounded(-1,om,1))
    opt.subject_to(dt<=.75)
    opt.subject_to(U[0,0]>=.55)
    opt.subject_to(U[0,-1]>=.55)
    opt.subject_to(vz[1:n//2+1]>=0)
    opt.subject_to(vz[n//2+1:-1]<=0)
    for sign in (-1,1):
        gap=z+.496*(1-ca.cos(th))-sign*.858*ca.sin(th)
        opt.subject_to(gap[1:-1]>=5.4*dt**2/8)

    m=m0-burn[:-1]
    # The quadratic pitch curve is bounded by these three control points.
    # Limit to the full-thrust lift cone even through coasts and part throttle.
    pitch_lim=ca.acos(.001+.999*m*G/F)
    for ang in [a0,a0+.5*dt*w0,th[1:]]:
        opt.subject_to(ang<=pitch_lim)
        opt.subject_to(ang>=-pitch_lim)
    opt.subject_to((burn[1:]-burn[:-1]-dt*f/VE)/scale[6]==0)
    opt.subject_to(om[1:]-om[:-1]==dt*alpha)
    opt.subject_to(th[1:]-a0==dt*w0+.5*dt**2*alpha)
    # Gauss-Legendre integration of acceleration and its first time moment.
    dvx,dvz,dx,dz=0,-G*dt,dt*vx[:-1],dt*vz[:-1]-.5*G*dt**2
    roots,weights=np.polynomial.legendre.leggauss(5)
    for r,w in zip(roots,weights):
        t=dt*(.5*r+.5)
        phi=a0+t*(w0+.5*t*alpha)
        dv=.5*w*dt*f/(m-t*f/VE)
        ax,az=dv*ca.sin(phi),dv*ca.cos(phi)
        dvx+=ax
        dvz+=az
        dx+=(dt-t)*ax
        dz+=(dt-t)*az
    for i,inc in enumerate([dx,dz,dvx,dvz]):
        opt.subject_to(X[i,1:]-X[i,:-1]==inc/scale[i])
    # z'' >= -g. Chord plus a parabola bounds the entire interval.
    # A small headroom makes the height ceiling continuous between nodes.
    opt.subject_to(z[1:-1]<=h-G*dt**2/8)
    opt.minimize(burn[-1]+1.e-7*ca.sumsqr(U[1,:])/n)
    T0=1.8*np.sqrt(d/G)+2.
    t=np.linspace(0,1,n+1)
    peak=min(h*.94,.23*d)
    alt=peak*np.sin(np.pi*t)**2
    t2=2*np.pi*t
    theta0=.97*np.sin(t2)
    start=np.array([3*t*t-2*t**3,alt/H,6*t*(1-t)*d/T0/v,
                    peak*np.pi*np.sin(t2)/T0/v,theta0,.97*2*np.pi*np.cos(t2)/T0,
                    2.3*np.sqrt(G*d)*t/VE/.05])
    opt.set_initial(T,T0)
    opt.set_initial(X,start)
    opt.set_initial(U[0,:],.42+.3*np.cos(t2[:-1]))
    opt.set_initial(U[1,:],np.zeros(n))
    opt.solver('ipopt',{'expand':True,'print_time':False},
        {'print_level':5 if verbose else 0,'sb':'yes','max_iter':800,'tol':2e-8,
         'constr_viol_tol':1e-9,'bound_relax_factor':0.,'mu_strategy':'adaptive'})
    sol=opt.solve()
    return sol.value(T),sol.value(U),sol.value(X)*scale.full()

def verify(d,h,m0,T,U):
    """Reintegrate at adaptive steps, stopping at every control switch."""
    y=np.array([0.,0.,0.,0.,0.,0.,m0])
    path=[]
    dt=T/U.shape[1]
    for i,(u,r) in enumerate(U.T):
        f=u*F
        def rhs(t,state):
            x,z,vx,vz,th,om,m=state
            return [vx,vz,f*np.sin(th)/m,f*np.cos(th)/m-G,om,r*Q/J,-f/VE]
        sol=solve_ivp(rhs,[0,dt],y,method='DOP853',rtol=1e-11,atol=1e-12,
                      t_eval=np.linspace(0,dt,17))
        y=sol.y[:,-1]
        path.extend([[dt*i+t,*a,u*F,r*Q] for t,a in zip(sol.t[:-1],sol.y.T[:-1])])
    path.append([T,*y,0,0])
    path=np.array(path)
    error=max(abs(y[:6]-[d,0,0,-SINK,0,0]))
    gap=path[:,2]+.496*(1-np.cos(path[:,5]))-.858*abs(np.sin(path[:,5]))
    if not (error<1e-4 and gap.min()>=-1e-5 and path[:,2].max()<=h+1e-5
            and path[:,2].min()>=-1e-5 and U[0].min()>=-1e-7
            and U[0].max()<=1+1e-7 and abs(U[1]).max()<=1+1e-7
            and y[-1]>=DRY-1e-6 and np.max(np.abs(path[:,6]))<=1.00001
            and np.min(F*np.cos(path[:,5])-G*path[:,7])>=-1e-5):
        raise ValueError("Trajectory failed the independent propagation check")
    return path


def lower_dv(d):
    """Lower bound for even arbitrary throttle and no ceiling.

    Integrate horizontal thrust acceleration in absolute value to U.
    At either end |ax|/A <= alpha*t²/2 for the first delta seconds,
    using elapsed or remaining time. For d >= 25 m even the quickest
    reversal takes more than 4 s so these windows are disjoint.
    Rearrangement gives d <= U*T/2 - U²/(4A) - L*U + B. Then
    dv >= hypot(U,g*T-SINK). See the accompanying analysis for details.
    """
    if d<25:
        raise ValueError('This bound uses a minimum 25 m leg')
    a=Q/J
    A=F/DRY
    delta=2.
    L=delta-a*delta**3/6.
    B=A*(delta**2-a*delta**4/4.-L**2)
    S=d-B
    c=G/(2*A)
    K=2*G*L-SINK
    return np.sqrt(4*G*(np.hypot(1.,c)+c)*S+4*K*np.sqrt(2*G*c*S)+K**2)


def multihop_floor(d):
    """Any order of at least two level legs of at least 25 m, no refuel."""
    if d<50:
        raise ValueError('At least 50 m for two 25 m legs')
    # Minimum of the concave bound over partitions occurs at the ends.
    # Splitting beyond two only raises it for these constants.
    return -250.*np.expm1(-(lower_dv(25.)+lower_dv(d-25.))/VE)


def mission(lengths,h,n):
    wet=250.
    steps=[]
    t0=x0=0.
    for i,d in enumerate(lengths):
        T,U,_=solve(d,h,wet,n)
        p=verify(d,h,wet,T,U)
        p[:,0]+=t0
        p[:,1]+=x0
        x0+=d
        t0+=T
        wet=p[-1,7]
        steps.append(np.c_[np.full(len(p),i+1),p])
    return 250.-wet,t0,np.vstack(steps)


def main():
    p=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--distance',type=float,default=1000.,help='total horizontal distance in m')
    cap=p.add_mutually_exclusive_group()
    cap.add_argument('--ceiling',type=float,help='max vertical rise above the launch pose in m (default 80)')
    cap.add_argument('--gsd-cm',type=float,help='desired nadir sampling in cm per pixel')
    p.add_argument('--pixels',type=int,default=1080,help='pixels along the FOV dimension')
    p.add_argument('--fov',type=float,default=66.,help='full field of view, in degrees')
    p.add_argument('--margin',type=float,default=2.,help='extra m subtracted in GSD mode')
    group=p.add_mutually_exclusive_group()
    group.add_argument('--legs',type=int,default=1,help='number of equal hops')
    group.add_argument('--lengths',type=float,nargs='+',help='explicit hop distances, overrides --distance')
    group.add_argument('--compare',type=int,help='check 1 through this many equal hops')
    p.add_argument('--nodes',type=int,default=320,help='control intervals per leg')
    p.add_argument('--output',help='CSV path for the lowest-fuel verified candidate')
    a=p.parse_args()
    h=a.ceiling if a.ceiling is not None else 80.
    if a.gsd_cm is not None:
        if not (0<a.fov<180 and a.gsd_cm>0 and a.pixels>0 and a.margin>=0):
            p.error('Choose valid positive camera parameters and a nonnegative margin')
        hcam=.01*a.gsd_cm*a.pixels/(2*np.tan(np.radians(a.fov)/2))
        h=hcam-.57-a.margin
        print(f'Nadir camera ceiling {hcam:.3f} m, planned rise budget {h:.3f} m.')
    d=sum(a.lengths) if a.lengths else a.distance
    count=a.compare if a.compare is not None else a.legs
    if not (np.isfinite(d) and np.isfinite(h) and h>0 and d>0 and count>=1 and a.nodes>=20):
        p.error('Choose positive ranges and height, at least one hop and at least 20 intervals')
    if a.lengths and min(a.lengths)<25:
        p.error('Each leg needs at least 25 m in this study')
    if d>=50:
        print(f'Analytic fuel floor for two or more hops of at least 25 m each: {multihop_floor(d):.4f} kg')
    counts=range(1,min(count,int(d/25))+1) if a.compare is not None else [count]
    best=None
    for i in counts:
        lengths=a.lengths or [d/i]*i
        if min(lengths)<25:
            p.error('Each hop must cover at least 25 m')
        try:
            fuel,time,path=mission(lengths,h,a.nodes)
        except (RuntimeError,ValueError) as err:
            print(f'{len(lengths)} hops: no verified solve, {str(err).splitlines()[-1][-155:]}')
            continue
        print(f'{len(lengths):2} hops | {fuel:8.4f} kg | {time:7.2f} s in flight | '
              f'peak {max(path[:,3]):.4f} m | {37.5-fuel:.4f} kg left',flush=True)
        if best is None or fuel<best[0]:
            best=(fuel,lengths,path)
    if not best:
        raise SystemExit('No verified route. Try a finer mesh or a different height.')
    fuel,lengths,path=best
    print('Lowest verified burn among tested candidates:',round(fuel,4),'kg.')
    print('Landing offsets in m:',np.round(np.cumsum(lengths),3))
    if a.output:
        np.savetxt(a.output,path,fmt='%.12g',delimiter=',',comments='',
                   header='leg,airborne_s,x_m,z_m,vx_m_s,vz_m_s,theta_rad,rate_rad_s,mass_kg,thrust_N,torque_Nm')


if __name__=='__main__':
    main()
