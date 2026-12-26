"""PROMISE surface textures, retained at native resolution. See NOTICE.md."""
import numpy as np

def sample(z, u, v):
    """Bilinear grid lookup in fractional pixel coordinates."""
    i = np.clip(np.floor(u).astype(int), 0, z.shape[1] - 2)
    j = np.clip(np.floor(v).astype(int), 0, z.shape[0] - 2)
    a, b = np.clip(u-i, 0, 1), np.clip(v-j, 0, 1)
    return ((1-a) * z[j, i] + a * z[j, i+1]) * (1-b) + ((1-a) * z[j+1, i] + a * z[j+1, i+1]) * b

def fade(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


def fines(out):
    """Periodic micro-relief for optical shading only, 1 cm per texel."""
    rng = np.random.default_rng(3621)
    size = 512
    f = np.fft.fftfreq(size)
    spectrum = (.002 + f[None, :]**2 + f[:, None]**2)**-.72
    raw = np.fft.fft2(rng.normal(size=(size, size)))
    h = np.fft.ifft2(raw*spectrum).real
    h *= .067/h.std()
    for _ in range(750):
        i, j = rng.integers(0, size, 2)
        r = min(16., .7/rng.power(1.95))
        s = np.arange(-int(1.8*r), int(1.8*r)+1)
        d = np.hypot(s[None, :], s[:, None])/r
        if r > 4:
            bump = -.14*np.maximum(0, 1-d*d)**2 + .035*np.exp(-((d-1)/.24)**2)
        else:
            bump = .26*np.maximum(0, 1-d*d)
        h[np.ix_((i+s)%size, (j+s)%size)] += r*bump
    slopes = [(np.roll(h, 1, axis)-np.roll(h, -1, axis))*.5 for axis in (1, 0)]
    np.clip(np.stack(slopes, axis=-1)*510, -127, 127).astype("i1").tofile(out / "fines.bin")


def rock_maps(out):
    """Pack grayscale albedo, tangent normal XY and relief into one 512×256 tile."""
    rng = np.random.default_rng(15556)
    w, h = 512, 256
    freq = np.hypot(np.fft.fftfreq(h), np.fft.fftfreq(h)[:, None])
    lat = np.pi*((np.arange(h)[:, None]+.5)/h-.5)
    lon = 2*np.pi*(np.arange(w)+.5)/w
    ring = np.cos(lat)
    x, y, z = ring*np.cos(lon), ring*np.sin(lon), np.sin(lat)

    def noise(period):
        # Bake three planar projections onto a sphere. Grains retain their
        # scale at high latitudes without extra texture samples at runtime.
        band = np.exp(-.5*(freq*period)**2)

        def plane(a, b):
            spectrum = np.fft.fft2(rng.normal(size=(h, h)))
            f = np.fft.ifft2(spectrum*band).real
            return sample(f, h*(.5+a/np.pi), h*(.5+b/np.pi))

        f = (x*x*plane(y, z) + y*y*plane(z, x) + z*z*plane(x, y))/np.sqrt(x**4+y**4+z**4)
        return (f-f.mean())/f.std()

    # Fractured basalt with fine grains and brighter mineral inclusions.
    vein = np.abs(noise(76) + .20*noise(22) + .06*noise(6))
    split = np.exp(-18*vein)
    grains = noise(2)
    clasts = fade((noise(12)+.4*grains-1.2)/.8)
    broad, chips = noise(45), noise(10)
    relief = .52*broad + .33*noise(23) + .17*chips - .35*split
    albedo = 136 + 12*broad + 10*chips + 16*grains + 42*clasts - 39*split
    # Cavities with narrow, chipped rims inspired by Apollo 15 basalt 15556.
    for _ in range(780):
        i, j = rng.integers(w), int(h*(.5+np.arcsin(rng.uniform(-1, 1))/np.pi))
        r = min(13., 1.1/rng.power(1.6))
        if min(j, h-1-j) < 1.6*r:
            continue
        cos_lat = ring[j, 0]
        u = np.arange(-int(1.6*r/cos_lat), int(1.6*r/cos_lat)+1)
        v = np.arange(-int(1.6*r), int(1.6*r)+1)
        patch = np.ix_(j+v, (i+u) % w)
        d = np.hypot(u[None, :]*cos_lat, v[:, None]*rng.uniform(.85, 1.35))/r
        d += .07*chips[patch]
        lip = np.exp(-((d-1)/.18)**2)
        pit = np.sqrt(np.maximum(0., 1-d*d))
        relief[patch] += r*(.022*lip-.14*pit)
        albedo[patch] += 9*lip-51*pit
    # Repeated U and clamped V. All longitudes converge at the two poles.
    for layer in (albedo, relief):
        layer[[0, -1]] = layer[[0, -1]].mean(axis=1, keepdims=True)
    micro = relief + .069*grains + .085*clasts
    dx = (np.roll(micro, 1, 1)-np.roll(micro, -1, 1))*1.55/ring
    dy = -np.gradient(micro, axis=0)*3.1
    dx[[0, -1]] = dy[[0, -1]] = 0
    length = np.sqrt(1+dx*dx+dy*dy)
    packed = np.stack([albedo, 128+127*dx/length, 128+127*dy/length, 128+53*relief], axis=-1)
    np.clip(np.rint(packed), 0, 255).astype('u1').tofile(out / 'basalt.bin')


def relief(out):
    """Toroidal dust, eroded rims and ejecta for sub-grid shading at grazing angles."""
    rng = np.random.default_rng(7440)
    n = 512
    freq = np.fft.fftfreq(n)
    f = freq[:, None]**2 + freq[None, :]**2
    raw = np.fft.fft2(rng.normal(size=(n, n)))

    def field(period, exponent):
        h = np.fft.ifft2(raw*(1/period**2+f)**-exponent).real
        return (h-h.mean())/h.std()

    h = .46*field(82, 1.21) + .048*field(12, .91)
    albedo = .10*field(64, .89) + .043*field(9, .51)
    for _ in range(250):
        row, col = rng.integers(n, size=2)
        r = min(36., 2/rng.power(1.48))
        wear = rng.uniform(.26, .95)
        t = np.arange(-int(2*r), int(2*r)+1)
        u, v = t[None, :]/r, t[:, None]/r
        a = rng.uniform(.83, 1.1)
        d = np.hypot(u*a, v/a)
        d *= 1 + .036*np.sin(8*u-3*v)*np.sin(2*u+7*v)
        rim = np.exp(-((d-1)/.213)**2)
        bowl = np.maximum(0, 1-d*d)**2
        patch = np.ix_((row+t) % n, (col+t) % n)
        h[patch] += r*wear*(.043*rim-.238*bowl)
        albedo[patch] += wear*(.16*rim-.13*bowl)
    sx, sy = [(.5*(np.roll(h, 1, axis)-np.roll(h, -1, axis))) for axis in (1, 0)]
    high = h-sum(np.roll(h, shift, axis) for shift in (-4, 4) for axis in (1, 0))*.25
    # Signed horizontal normal, local convexity, relative reflectance.
    pixels = np.stack((128+285*sx, 128+285*sy, 128+154*high, 174+145*albedo), axis=-1)
    np.clip(pixels, 0, 255).astype('u1').tofile(out / "relief.bin")
