"""Called by python -I tools/build-sky.py atlas RAW after deep and the Gaia export.
RAW/gaia/f-ID.csv: Gaia DR3 ra,dec,G,BP-RP,pmra,pmdec,pmra_error in catalogue order.
RAW/img/ID-survey.jpg: CDS hips2fits, ICRS TAN at the atlas centre, width in arcmin.
RAW/verify/ID-ps.jpg: 24 arcmin Pan-STARRS field for small or sparse cutouts.
"""
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.optimize import root

SURVEYS = dict(ip='IPHAS/DR2/halpha', ps='PanSTARRS/DR1/color-i-r-g',
               sdss='SDSS9/color', vph='VPHAS/DR4/color', hst='HST/EPO', eso='ESO/EPO')


def project(x, ra, dec):
    """Tangent plane in arcminutes, east and north positive."""
    a, d, d0 = np.radians(ra-x['ra']), np.radians(dec), np.radians(x['dec'])
    f = 10800 / np.pi / (np.sin(d0)*np.sin(d) + np.cos(d0)*np.cos(d)*np.cos(a))
    return f*np.cos(d)*np.sin(a), f*(np.cos(d0)*np.sin(d)-np.sin(d0)*np.cos(d)*np.cos(a))


def field(path, x, width):
    im = Image.open(path)
    assert im.width == im.height and im.width <= 2048
    header = im.info['comment'].decode('ascii')
    wcs = dict(re.findall(r'(\w+)\s*=\s*([+\-0-9.E]+)', header))
    assert 'RA---TAN' in header and 'DEC--TAN' in header
    for i, key, sign in [('1', 'ra', -1), ('2', 'dec', 1)]:
        assert abs(float(wcs['CRVAL'+i])-x[key]) < .00001
        assert abs(float(wcs['CRPIX'+i])-im.width/2) < 1
        assert abs(float(wcs['CDELT'+i])*60*im.width/width-sign) < .001
    assert not re.search(r'(PC\d_\d|CD\d_\d|CROTA)', header)
    return np.asarray(im.convert('RGB'), dtype=np.float32)/255


def register(im, width, east, north, mag):
    # Match stars before inpainting, including handedness. Use the surrounding
    # Pan-STARRS field for a PN with no other stars on its Hubble frame.
    size = len(im)
    a, b = east*size/width, north*size/width
    k = (np.maximum(abs(a), abs(b)) < size*.47) & (mag < 17)
    assert k.sum() >= 5
    a, b = a[k], b[k]
    v = im.mean(2)
    signal = nd.gaussian_filter(v, 1.3) - nd.gaussian_filter(v, 5)
    def score(u, w):
        samples = nd.map_coordinates(signal, [size/2-w-.5, size/2-u-.5], order=1)
        return np.clip(samples, -.05, .22).mean()
    peak = score(a, b)
    alternate = max(score(u*i, w*j) for u, w in [(a,b), (b,a)] for i in (1,-1)
                    for j in (1,-1) if u is not a or i*j != 1 or i == -1)
    assert peak > max(.003, alternate), (peak, alternate, len(a))
    return int(k.sum())


def diffuse(n, x, src, g):
    width, survey = x['width'], x['survey']
    east, north = project(x, g[:,0], g[:,1])
    if survey == 'orion':
        # M42 already has a Gaia fit. Sample its separate M43 component.
        f = np.load(src/'deep/orion.npz')
        u = (np.arange(512)+.5-256)*width/512/f['scale']
        return nd.map_coordinates(f['light'], np.meshgrid(f['y']+u, f['x']+u, indexing='ij'), order=1)
    im = field(src/f'img/{n}-{survey}.jpg', x, width)
    ref = src/f'verify/{n}-ps.jpg'
    if ref.exists():
        count = register(field(ref, x, 24), 24, east, north, g[:,2])
    else:
        count = register(im, width, east, north, g[:,2])
    print(n, 'registration stars', count)
    size = len(im)
    sc = width/size
    v = im @ np.array([.24,.5,.26], dtype=np.float32)
    if survey == 'vph': v = im @ np.array([.55,.32,.13], dtype=np.float32)
    if n in ('NGC6960', 'NGC6992'):
        v = np.maximum(0, im[:,:,1] - .45*im[:,:,0] - .25*im[:,:,2])
    if n == 'IC434': v = np.maximum(0, im[:,:,1] - im[:,:,0]*.7)
    bad = im.min(2) > .985
    if survey == 'hst' or n == 'NGC7009': v[bad] = 0
    if survey == 'ip': bad = nd.binary_dilation(nd.binary_opening(bad, iterations=3), iterations=5)
    else: bad[:] = False
    # Mask foreground stars. Gaia also lists galaxy nuclei and H II knots.
    for a,b,star in zip(east,north,g):
        m = star[2]
        r = (2 + max(0, 17-m)**1.3)/60/sc + 1
        if abs(a)+abs(b) > width or m > 18: continue
        if x['kind'] == 'galaxy' and (np.hypot(a,b) < .06 or
                (m > 14 and not np.hypot(*star[4:6]) > 4*star[6])): continue
        if n in ('NGC6543','NGC2392','NGC7009'): r = min(r, 2/sc/60)
        u,w = size/2-a/sc-.5, size/2-b/sc-.5
        i,j = max(0,int(u-r)), max(0,int(w-r))
        h,k = min(size,int(w+r+2)), min(size,int(u+r+2))
        if i >= k or j >= h: continue
        y,z = np.ogrid[j:h,i:k]
        bad[j:h,i:k] |= (y-w)**2 + (z-u)**2 < r*r
    if bad.any():
        assert not bad.all()
        v[bad] = v[tuple(nd.distance_transform_edt(bad, return_distances=False, return_indices=True)[:,bad])]
    radius = np.hypot(*np.ogrid[-1:1:size*1j, -1:1:size*1j])
    smooth = 5 if x['kind']=='nebula' else 2
    v = nd.grey_opening(v, size=2*smooth+1)
    v = nd.gaussian_filter(v, smooth*.72)
    floor = np.percentile(v[(radius>.78)&(radius<1)], 35)
    v = np.maximum(0, v-floor)
    top = np.percentile(v[radius<.66], 99.94)
    assert top > .001
    # Approximate inverse display stretch, then integrate in linear flux.
    return np.sinh(np.minimum(v/top, 1.05)*(4.2 if x['kind']=='galaxy' else 2.2))


def globular(n, x, g, a):
    # Gaia is incomplete in crowded cores. Fit an empirical King profile to
    # Harris's concentration, core, central V brightness and half-light radius.
    # Use the surrounding giants' luminosity function for missing central stars.
    rc, rh = x['core'], x['rh']
    rt = rc*10**x['c']
    r = np.linspace(0,rt,10001)
    base = (1/np.hypot(1,r/rc) - 1/np.hypot(1,rt/rc))**2
    base /= base[0]
    flux = 10**(.4*(x['mu']-x['mag']))
    def profile(z):
        return base*np.exp(z[0]*r*r/(r*r+rc*rc)+z[1]*np.log1p((r/rh)**2))
    def errors(z):
        f = profile(z)*r*(r[1]-r[0])*2*np.pi*3600/flux
        return f.sum()-1, f[r<=rh].sum()-.5
    fit = root(errors, [0,0])
    assert fit.success
    light = profile(fit.x)
    cdf = np.cumsum(r*light)
    cdf /= cdf[-1]
    d = np.hypot(*project(x,*a[:2]))
    dm = np.hypot(*(g[:,4:6]-x['pm']).T)
    # M71 lies in a dense disc field. Use the narrow proper-motion peak.
    # Its transformed giants alone reach Harris V_t. Allow 0.26 mag for the
    # unresolved faint population, within the spread in integrated V estimates.
    if n == 'M71':
        a[2][(dm < .65) & (d < rt)] += .26
    member = (dm < (.65 if n == 'M71' else 2.5)) & (d < rt) & (a[2]>=8) & (a[2]<15.8)
    inner = min(rh, 1.5*rc)
    outer = (d >= inner) & (d < 3*rh) & member
    f0,f1 = np.interp([inner,3*rh],r,cdf)
    missing = max(0,round(outer.sum()*f0/(f1-f0)) - (member & (d<inner)).sum())
    rng = np.random.default_rng(int(n[1:]))
    idx = rng.choice(np.flatnonzero(outer), missing)
    radial = np.interp(rng.random(missing)*f0,cdf,r)
    theta = rng.uniform(0,2*np.pi,missing)
    ra = x['ra'] + radial*np.sin(theta)/60/np.cos(np.radians(x['dec']))
    dec = x['dec'] + radial*np.cos(theta)/60
    a = [np.r_[v,w] for v,w in zip(a,[ra,dec,a[2][idx],a[3][idx]])]
    mags = a[2][np.r_[member, np.ones(missing, bool)]]
    bins = [round(float((10**(.4*(x['mag']-mags[mags<m]))).sum()),6) for m in range(8,18)]
    assert bins[-1]<1
    print(n,'members',len(mags),'statistical',missing,'resolved',bins[-1])
    # The profile holds the total light. Draw only the fraction still unresolved.
    width = 2.3*rt
    u = (np.arange(768)+.5-384)*width/768
    return a, np.interp(np.hypot(u,u[:,None]),r,light), width, bins


def write_map(out,n,x,light,width,bins):
    if not np.isfinite(light).all() or light.max() <= 0: raise ValueError(n)
    sc = width/len(light)
    axis = (len(light)/2 - np.arange(len(light)) - .5)*sc
    if not bins:
        pa = np.radians(x['pa'])
        major = axis*np.sin(pa) + axis[:,None]*np.cos(pa)
        minor = axis*np.cos(pa) - axis[:,None]*np.sin(pa)
        r = np.hypot(major/x['size'],minor/x['minor'])*2
        light *= np.clip((1-r)/(.26 if n=='M43' else .17),0,1)
    light /= light.max()
    sb = round(float(x['mag']+2.5*np.log10(light.sum()*(sc*60)**2)),4)
    path = out/f'deep/{n}.webp'
    Image.fromarray(np.rint(255*light**(1/2.4)).astype('uint8')).save(path, lossless=True,method=5)
    decoded = (np.asarray(Image.open(path).convert('L'))/255)**2.4
    measured = sb-2.5*np.log10(decoded.sum()*(sc*60)**2)
    assert abs(measured-x['mag']) < .3
    if bins:
        radius = np.hypot(axis[:,None],axis)
        assert abs(sb-x['mu'])<.3
        fraction = lambda r: decoded[radius<=r].sum()/decoded.sum()
        assert fraction(.9*x['rh'])<.5<fraction(1.1*x['rh'])
    else:
        # Compare the *decoded* support and orientation with the input on the
        # Gaia-checked TAN grid, including asymmetric structure, not just PA.
        mask = decoded>0
        a,b = np.ptp(major[mask]),np.ptp(minor[mask])
        assert abs(a/x['size']-1)<.10 and abs(b/x['minor']-1)<.10, (n,a,b)
        assert abs(measured-x['mag']+2.5*np.log10(a*b/(x['size']*x['minor'])))<.3
        loss = lambda im: np.mean(np.abs(im-light))
        assert all(loss(decoded)<loss(alt) for i in range(4) for alt in
                   ([np.rot90(decoded,i)] if i else [])+[np.rot90(decoded.T,i)])
    print(n,'V',x['mag'],round(measured,5),'peak',sb,'sizes',x['rh'] if bins else (round(a,3),round(b,3)))
    return dict(half=width/2,sb=sb,**({'resolved':bins} if bins else {}))


def build(raw, dest, original, read, pack):
    src, out = Path(raw), Path(dest)
    atlas = json.load(open('src/data/atlas.json'))
    fields, maps = [], {}
    (out/'fields').mkdir(exist_ok=True)
    for n,x in list(atlas.items())+[(k,dict(ra=a,dec=b,radius=r,limit=m)) for k,(a,b,r,m) in original.items()]:
        file = src/('gaia/f-'+x.get('field',n)+'.csv')
        a = read(file)[:4]
        if 'survey' in x or 'rh' in x:
            g = np.genfromtxt(file, delimiter=',', skip_header=1)
            if 'rh' in x:
                a,light,width,bins = globular(n,x,g,a)
            else:
                light,width,bins = diffuse(n,x,src,g),x['width'],None
            maps[n] = write_map(out,n,x,light,width,bins)
        if 'field' in x: continue
        limit = x.get('limit',15.8)
        k = (a[2]>=8)&(a[2]<limit)
        if x.get('kind')=='galaxy':
            k &= (np.hypot(*project(x,*a[:2]))>.07) | (np.hypot(*g[:,4:6].T)>4*g[:,6])
        p = pack(*[v[k] for v in a])
        p.tofile(out/f'fields/{n}.bin')
        fields.append([n,x['ra'],x['dec'],x['radius'],min(limit,round(float((p[-1,0]&1023)/50-2),2))])
    json.dump({'fields':fields},open(out/'fields.json','w'))
    json.dump(maps,open(out/'deep/atlas.json','w'))
