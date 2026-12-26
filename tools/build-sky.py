"""Makes the sky maps in public/data from public surveys. See CREDITS.md for where each comes from.

Usage: python -I build-sky.py <part> <source folder> [old Moon folder]     part: milky | moon | planets | stars | deep | atlas
After stars and deep, run atlas to write the individual Gaia fields and calibrated maps.
Needs numpy, scipy, pillow, tifffile and imagecodecs, and ImageMagick to read the Milky Way.
"""
import sys, os, json, csv, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
OUT = 'public/data'; part, SRC = sys.argv[1:3]
def webp(a, name, q): Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8)).save(f'{OUT}/{name}', quality=q, method=6, exact=True); print(name, os.path.getsize(f'{OUT}/{name}') // 1024, 'kB')

if part == 'milky':
    # NASA's all-sky map without the bright stars, linear light. Stored as a square root, so faint light keeps its steps
    raw = subprocess.run(['convert', f'{SRC}/mw/mw8k.exr', '-set', 'colorspace', 'RGB', '-filter', 'Box', '-resize', '4096x2048!', '-define', 'quantum:format=floating-point', '-depth', '32', '-endian', 'LSB', 'rgb:-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.float32).reshape(2048, 4096, 3).copy(); lum = a.mean(2); print('levels', np.percentile(lum, [1, 10, 50, 90, 99, 99.9]).round(4))
    # bright specks left over from stars would double the real ones
    calm = nd.median_filter(lum, 9, mode='wrap'); spot = lum > calm * 1.6 + 0.002; a = np.where(nd.binary_dilation(spot, iterations=1)[..., None], np.stack([nd.median_filter(a[..., i], 9, mode='wrap') for i in range(3)], 2), a)
    top = float(np.percentile(a, 99.97)); json.dump({'top': top}, open('/tmp/mw.json', 'w')); print('top', top); webp(np.sqrt(np.clip(a / top, 0, 1)) * 255, 'milkyway.webp', 90)
elif part == 'moon':
    # how high the ground rises to the east and west of every place, so mountains and crater walls throw their real shadows
    import tifffile
    h = tifffile.imread(f'{sys.argv[3]}/ldem16.tif').astype(np.float32) * 0.5; H, W = h.shape; print(h.shape, h.min(), h.max()); R = 1737400.0; h -= h.mean(); x0, w = 1280, 3200
    lat = (0.5 - (np.arange(H) + 0.5) / H) * np.pi; step = 2 * np.pi / W * R * np.maximum(np.cos(lat), 0.02)
    out = []
    for sgn in (1, -1):
        best = np.full((H, w), -1.0, np.float32); k = 1
        while k < 260:
            d = step[:, None] * k; far = np.roll(h, -sgn * k, 1)[:, x0:x0 + w]; best = np.maximum(best, (far - h[:, x0:x0 + w]) / d - d / (2 * R)); k += 1 if k < 40 else 3
        out.append(np.arctan(np.maximum(best, 0)))
    # east on the left half, west on the right
    e = np.concatenate(out, 1) / np.radians(32); webp(np.asarray(Image.fromarray(np.sqrt(np.clip(e, 0, 1)).astype(np.float32)).resize((4800, 2160), Image.BOX)) * 255, 'moon-shade.webp', 74)
elif part == 'planets':
    for n, size, q in (('jupiter', (3072, 1536), 88), ('mars', (2048, 1024), 88), ('saturn', (1024, 512), 88)):
        im = Image.open(f'{SRC}/planets/{n}.jpg').convert('RGB'); print(n, im.size); webp(np.asarray(im.resize(size, Image.LANCZOS)), f'{n}.webp', q)
    r = Image.open(f'{SRC}/planets/ring.png').convert('RGBA'); print('ring', r.size); a = np.asarray(r).astype(np.float32).mean(0, keepdims=True); a = np.asarray(Image.fromarray(np.round(a).astype(np.uint8), 'RGBA').resize((2048, 1), Image.LANCZOS)); Image.fromarray(np.repeat(a, 2, 0), 'RGBA').save(f'{OUT}/ring.webp', lossless=True); print('alpha profile', a[0, ::128, 3])
elif part in ('stars', 'deep', 'atlas'):
    G = f'{SRC}/gaia'; D = np.pi / 180
    FIELDS = dict(M45=(56.75, 24.117, 1.2, 14), NGC869=(35.15, 57.14, .8, 15), M44=(130.1, 19.67, 1, 14.5), M11=(282.77, -6.27, .35, 15.5), M35=(92.25, 24.33, .5, 15.3), M13=(250.4235, 36.4613, .3, 15.6), M22=(279.0997, -23.9047, .3, 15.6), M5=(229.6384, 2.081, .3, 15.6), M15=(322.493, 12.167, .25, 16), M42=(83.8186, -5.3897, .9, 15.3), M8=(270.95, -24.38, .8, 14.5), M17=(275.2, -16.17, .5, 15), M1=(83.633, 22.014, .3, 15.5), M57=(283.396, 33.029, .3, 15.5), M27=(299.9, 22.72, .3, 15.5), NGC7662=(351.475, 42.535, .3, 15.5), M31=(10.6847, 41.269, 1.7, 14.5), M33=(23.462, 30.66, .7, 15.3), M51=(202.47, 47.21, .3, 15.5), M81=(148.93, 69.4, .7, 15.5), M104=(190, -11.623, .3, 15.5), Polaris=(37.95, 89.264, .5, 15.3), Albireo=(292.68, 27.96, .4, 14.8), Mizar=(200.98, 54.925, .4, 15.3), Almach=(30.975, 42.33, .4, 15.3), DoubleDouble=(281.09, 39.64, .4, 15))
    def read(f):
        a = np.genfromtxt(f, delimiter=',', skip_header=1, dtype=np.float64, usecols=range(4), filling_values=np.nan); a = a.reshape(-1, 4); c = np.where(np.isfinite(a[:, 3]), a[:, 3], 0.8)
        return a[:, 0], a[:, 1], a[:, 2] + 0.0176 + 0.00686 * c + 0.1732 * c * c - 0.0 * c, np.clip(c * 0.83 - 0.02, -0.4, 2.6), a[:, 2]   # Gaia's own measure of brightness to V, and its colour to B-V
    xyz = lambda ra, de: np.stack([np.cos(de * D) * np.cos(ra * D), np.cos(de * D) * np.sin(ra * D), np.sin(de * D)], 1)
    def pack(ra, de, v, c):   # eight bytes a star: place to 0.3 arcsec, brightness to 0.02
        o = np.argsort(v, kind='stable'); ra, de, v, c = ra[o], de[o], v[o], c[o]; q = lambda x, n: np.clip(np.round(x), 0, 2 ** n - 1).astype(np.uint32)
        return np.stack([q(ra / 360 * 2 ** 22, 22) << 10 | q((v + 2) * 50, 10), q((de + 90) / 180 * 2 ** 22, 22) << 10 | q((c + 0.5) * 300, 10)], 1).astype('<u4')
if part == 'stars':
    from scipy.spatial import cKDTree
    import gzip
    # to magnitude 6.5 from the HYG list, then Tycho-2: 2.5 million stars, measured by the Hipparcos satellite
    old = open(f'{SRC}/hyg-stars.bin', 'rb').read(); n = len(old) // 16; P = np.frombuffer(old, '<f4', n * 3).reshape(n, 3).astype(np.float64); mc = np.frombuffer(old, '<i2', n * 2, n * 12).reshape(n, 2) / 1000.0
    k = mc[:, 0] < 6.5; P, mc = P[k], mc[k]; hra, hde = np.degrees(np.arctan2(P[:, 1], P[:, 0])) % 360, np.degrees(np.arcsin(np.clip(P[:, 2], -1, 1))); T = []
    with gzip.open(f'{SRC}/tyc/tyc.tdat.gz', 'rt', encoding='latin1') as f:
        for l in f:
            if not l.startswith('TYC '): continue
            q = l.split('|'); b, v = q[17], q[19]
            if v or b: v = float(v) if v else float(b) - 0.6; c = float(b) - v if b else 0.6; T.append((float(q[25]), float(q[26]), v - 0.09 * c, 0.85 * c))
    T = np.array(T); tree = cKDTree(xyz(hra, hde)); d, i = tree.query(xyz(T[:, 0], T[:, 1])); same = (d < 25 / 3600 * D) & (np.abs(T[:, 2] - mc[i, 0]) < 1.6) | (d < 6 / 3600 * D); T = T[~same & (T[:, 2] > 5.2)]; T[:, 3] = np.clip(T[:, 3], -.4, 2.4); print('Tycho', len(T), 'same', int(same.sum()), 'by brightness', [int((T[:, 2] < m).sum()) for m in range(6, 14)])
    SPLIT = 8.0; near = T[T[:, 2] < SPLIT]; base = pack(*[np.concatenate(x) for x in ((hra, near[:, 0]), (hde, near[:, 1]), (mc[:, 0], near[:, 2]), (mc[:, 1], near[:, 3]))]); base.tofile(f'{OUT}/stars.bin'); print('at once', len(base), base.nbytes // 1024, 'kB')
    # the rest in tiles of about ten degrees: place in the tile (two bytes each way), brightness, colour
    os.makedirs(f'{OUT}/sky', exist_ok=True); far = T[(T[:, 2] >= SPLIT) & (T[:, 2] < 12.2)]; band = np.clip(((far[:, 1] + 90) // 10).astype(int), 0, 17); total = files = 0
    for b in range(18):
        nr = max(1, round(36 * np.cos((b * 10 - 85) * D))); w = 360 / nr; B = far[band == b]; col = np.clip((B[:, 0] // w).astype(int), 0, nr - 1)
        for c in range(nr):
            t = B[col == c]; t = t[np.argsort(t[:, 2], kind='stable')]; o = np.zeros(len(t), np.dtype([('x', '<u2'), ('y', '<u2'), ('m', 'u1'), ('c', 'u1')])); o['x'] = np.clip((t[:, 0] - c * w) / w * 65536, 0, 65535); o['y'] = np.clip((t[:, 1] + 90 - b * 10) / 10 * 65536, 0, 65535); o['m'] = np.round((t[:, 2] - SPLIT) * 60); o['c'] = np.clip((t[:, 3] + .5) * 85, 0, 255); o.tofile(f'{OUT}/sky/{b}-{c}.bin'); total += o.nbytes; files += 1
    print('tiles', files, total // 1024, 'kB, stars', len(far))
elif part == 'deep':
    os.makedirs(f'{OUT}/deep', exist_ok=True)
    def fill(a, bad):   # fills holes from their surroundings, coarse to fine
        w = (~bad).astype(np.float32); lv = [(a * w[..., None], w)]
        while min(lv[-1][1].shape) > 2 and (lv[-1][1] <= 0).any():
            s, q = lv[-1]; h, x = (s.shape[0] + 1) // 2 * 2, (s.shape[1] + 1) // 2 * 2; s = np.pad(s, ((0, h - s.shape[0]), (0, x - s.shape[1]), (0, 0))); q = np.pad(q, ((0, h - q.shape[0]), (0, x - q.shape[1]))); lv.append((s.reshape(h // 2, 2, x // 2, 2, 3).sum((1, 3)), q.reshape(h // 2, 2, x // 2, 2).sum((1, 3))))
        c = lv[-1][0] / np.maximum(lv[-1][1], 1e-6)[..., None]
        for s, q in lv[-2::-1]:
            up = np.stack([nd.zoom(c[..., i], 2, order=1)[:s.shape[0], :s.shape[1]] for i in range(3)], 2); up = nd.gaussian_filter(up, (1, 1, 0)); c = np.where(q[..., None] > 0, s / np.maximum(q, 1e-6)[..., None], up)
        return c
    def tan(ra, de, r0, d0):   # east, north on the picture, in degrees
        a, d, a0, e0 = ra * D, de * D, r0 * D, d0 * D; c = np.sin(e0) * np.sin(d) + np.cos(e0) * np.cos(d) * np.cos(a - a0); return np.cos(d) * np.sin(a - a0) / c / D, (np.cos(e0) * np.sin(d) - np.sin(e0) * np.cos(d) * np.cos(a - a0)) / c / D
    def nostars(a, sc, east, north, g, size, grow=1.0, lim=99):   # sc: degrees per pixel. east and north are the middle of the picture
        H, W, _ = a.shape; bad = np.zeros((H, W), bool); px, py = W / 2 - (east) / sc, H / 2 - north / sc; rad = grow * (size + np.maximum(0, 17 - g) ** 1.3 * (1 + 0.45 * np.maximum(0, 8 - g))) / 3600 / sc
        for x, y, r in zip(px, py, rad):
            if r < 0.7 or x < -r or y < -r or x > W + r or y > H + r: continue
            x0, x1, y0, y1 = int(max(0, x - r)), int(min(W, x + r + 2)), int(max(0, y - r)), int(min(H, y + r + 2)); Y, X = np.mgrid[y0:y1, x0:x1]; bad[y0:y1, x0:x1] |= (X + .5 - x) ** 2 + (Y + .5 - y) ** 2 < r * r
        return fill(a, bad), bad
    #      gaia field, centre, width in degrees, smallest star hole in arcsec, hole growth, how strongly the picture was stretched, only moving stars, weights for brightness, opening in pixels
    MAPS = dict(M31=('M31', 10.6847, 41.269, 3.2, 6, 1.4, 4.2, True, (.3, .6, .1), 0), M33=('M33', 23.462, 30.66, 1.1, 2.2, 1.1, 1.6, True, (.25, .5, .25), 3), M51=('M51', 202.47, 47.23, .26, 1.8, 1.1, 3.6, True, (.3, .5, .2), 0), M81=('M81', 148.888, 69.065, .5, 2.2, 1.2, 4, True, (.3, .5, .2), 0), M82=('M81', 148.968, 69.68, .24, 1.8, 1.2, 3.4, True, (.3, .5, .2), 0), M104=('M104', 190, -11.623, .2, 1.6, 1.2, 4, True, (.3, .5, .2), 0),
        M57=('M57', 283.396, 33.029, .066, .9, .3, 1.8, False, (.2, .45, .35), 3), M27=('M27', 299.9016, 22.7211, .2, 1.8, 1, 2.4, False, (.05, .45, .5), 9), M8=('M8', 270.95, -24.38, 1.5, 4.5, .9, 2.6, False, (.6, .25, .15), 7), M17=('M17', 275.2, -16.17, .7, 3, .9, 3.2, False, (.6, .25, .15), 7), M1=('M1', 83.633, 22.014, .14, 1.1, .4, 2.6, False, (.33, .34, .33), 3), M42=('M42', 83.8186, -5.3897, 1.2, 1.6, .8, 4.5, False, (.2, .5, .3), 5))
    want = sys.argv[3].split(',') if len(sys.argv) > 3 else MAPS
    for n in want:
        fld, ra, de, fov, size, grow, stretch, moving, wt, op = MAPS[n]; g = np.genfromtxt(f'{G}/f-{fld}.csv', delimiter=',', skip_header=1, filling_values=np.nan)
        if moving: s = np.hypot(g[:, 4], g[:, 5]) / np.maximum(g[:, 6], .02); g = g[(s > 5) | (g[:, 2] < 14)]; g = g[np.hypot(*[q * 1 for q in tan(g[:, 0], g[:, 1], ra, de)]) > (.02 if n == 'M31' else .003)]
        e, no = tan(g[:, 0], g[:, 1], ra, de)
        if n == 'M42':
            # ESO's picture carries no sky coordinates, so find them: slide it over the known stars, then fit
            big = Image.open(f'{SRC}/deep/m42eso.jpg').convert('RGB'); S = 1600; im = np.asarray(big.resize((S, int(S * big.height / big.width)), Image.LANCZOS)).astype(np.float32) / 255; H, W, _ = im.shape; L = im.mean(2); hp = np.clip(L - nd.median_filter(L, 15), 0, .4)
            sel = (g[:, 2] < 14.5); ge, gn = e[sel], no[sel]; best = (0,)
            for sc in np.arange(.215, .262, .002):
                for rot in (-1, -.5, 0, .5, 1):
                    q = sc / 3600 * big.width / S; c, s_ = np.cos(rot * D), np.sin(rot * D); X, Y = W / 2 - (ge * c - gn * s_) / q, H / 2 - (ge * s_ + gn * c) / q; m = np.zeros((H, W), np.float32); k = (X > 0) & (X < W) & (Y > 0) & (Y < H); m[Y[k].astype(int), X[k].astype(int)] = 1; m = nd.gaussian_filter(m, 1.5)
                    cc = np.fft.irfft2(np.fft.rfft2(hp) * np.conj(np.fft.rfft2(m)), (H, W)); j = np.unravel_index(cc.argmax(), cc.shape); v = cc.max() / np.sqrt((m ** 2).sum())
                    if v > best[0]: best = (v, sc, rot, (j[1] + W / 2) % W - W / 2, (j[0] + H / 2) % H - H / 2, X, Y)
            print('M42 fit', best[:5]); X, Y = best[5] + best[3], best[6] + best[4]; pk = (nd.maximum_filter(hp, 7) == hp) & (hp > .12); py, px = np.nonzero(pk); from scipy.spatial import cKDTree; T = cKDTree(np.stack([px, py], 1))
            for r in (12, 6, 3, 2):
                d, i = T.query(np.stack([X, Y], 1), distance_upper_bound=r); k = np.isfinite(d); B = np.stack([ge, gn, np.ones_like(ge)], 1); cx, cy = [np.linalg.lstsq(B[k], v[i[k]].astype(float), rcond=None)[0] for v in (px, py)]; X, Y = B @ cx, B @ cy
            assert k.sum() >= 50 and np.sqrt((d[k]**2).mean()) < 1.5 and cx[0]<0 and cy[1]<0
            print('matched', int(k.sum()), 'error px', float(np.sqrt((d[k] ** 2).mean())), cx, cy); N = 2048; q = fov / N; yy, xx = np.mgrid[0:N, 0:N]; E, Nn = -(xx + .5 - N / 2) * q, -(yy + .5 - N / 2) * q; U, V = cx[0] * E + cx[1] * Nn + cx[2], cy[0] * E + cy[1] * Nn + cy[2]
            fine = np.asarray(big.resize((3200, int(3200 * big.height / big.width)), Image.LANCZOS)).astype(np.float32) / 255; a = np.stack([nd.map_coordinates(fine[..., i], [V * 2, U * 2], order=1, cval=0) for i in range(3)], 2); inside = np.clip(np.minimum(np.minimum(U, W - U), np.minimum(V, H - V)) / 160, 0, 1); inside = inside * inside * (3 - 2 * inside); sc = q
            a, _ = nostars(a, sc, e, no, g[:, 2], size, grow); wide = np.asarray(Image.open(f'{SRC}/img/M42w.jpg').convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float32) / 255; wide, _ = nostars(wide, sc, e, no, g[:, 2], 5, 2.2); wl = nd.gaussian_filter(nd.grey_opening(wide.mean(2), 9), 26); al = nd.gaussian_filter(a.mean(2), 5); ring = (inside > .05) & (inside < .9); f = np.polyfit(wl[ring], al[ring], 1); print('join', f); a = a * inside[..., None] + (np.clip(wl * f[0] + f[1], 0, 1) * (1 - inside))[..., None] * np.array([.95, 1, 1.05])
        else:
            a = np.asarray(Image.open(f"{SRC}/img/{n}.jpg").convert('RGB')).astype(np.float32) / 255; H, W, _ = a.shape; sc = fov / W; none = nd.binary_dilation(a.min(2) > .985, iterations=2) if n in ('M33', 'M1') else np.zeros((H, W), bool)
            if n == 'M33': a[none] = 0
            if n == 'M31': # the survey missed strips of the outer disc. A galaxy is nearly the same turned half round, so take them from the other side
                L = a.sum(2); blue = a[..., 2] > a[..., 1] * 1.15 + .02; gap = nd.binary_dilation(nd.gaussian_filter(blue.astype(np.float32), 6) > .25, iterations=8) | (nd.gaussian_filter(L, 5) < .07); r = a[::-1, ::-1]; rg = gap[::-1, ::-1]; a = np.where((gap & ~rg)[..., None], r, a); a = fill(a, gap & rg)
            a, _ = nostars(a, sc, e, no, g[:, 2], size, grow)
        H, W, _ = a.shape
        if op: lo = np.stack([nd.gaussian_filter(nd.grey_opening(a[..., i], op), op * .3) for i in range(3)], 2); d = a.mean(2) - lo.mean(2); k = np.clip((d - .03) / .05, 0, 1)[..., None]; a = a * (1 - k) + lo * k
        l = (a * np.array(wt)).sum(2); Y, X = np.mgrid[0:H, 0:W]; rr = np.hypot((X + .5) / W * 2 - 1, (Y + .5) / H * 2 - 1); edge = l[(rr > .9) & (rr < 1.0) & (l > .004)]; floor = np.percentile(edge, 20 if n != 'M42' else 3); l = np.clip(l - floor, 0, 1); l /= np.percentile(l, 99.95); l = np.clip(l, 0, 1.0)
        if n == 'M31': # one strip through the middle is even. Outside it, use the galaxy's own average fall-off, and keep M110
            x, y = -((X + .5) - W / 2) * sc, -((Y + .5) - H / 2) * sc; pa = 37 * D; al, ac = x * np.sin(pa) + y * np.cos(pa), -x * np.cos(pa) + y * np.sin(pa); el = np.hypot(al, ac / .3); good = (ac > -.16) & (ac < .2) & (np.abs(al) < 1.25); b = (el * 80).astype(int); s = [np.median(l[good & (b == i)]) if (good & (b == i)).sum() > 20 else 0 for i in range(b.max() + 1)]; s = nd.gaussian_filter1d(np.minimum.accumulate(np.array(s)), 2)
            prof = np.interp(el * 80 - .5, np.arange(len(s)), s) * np.clip(1.6 - el, 0, 1) ** .5; k = np.clip(np.minimum(ac + .19, .23 - ac) / .13, 0, 1); k = k * k * (3 - 2 * k) * np.clip((1.3 - np.abs(al)) / .4, 0, 1); e10, n10 = tan(10.092, 41.685, ra, de); near = np.exp(-(((x - e10) ** 2 + (y - n10) ** 2) / .16 ** 2) ** 2); l = l * k + (1 - k) * np.maximum(prof, l * near)
        if n == 'M57': l = nd.gaussian_filter((l + l[::-1, ::-1]) / 2, 2.2)
        if n == 'M1': l = nd.gaussian_filter(l, 5)
        if n in ('M57', 'M27', 'M1'): l *= np.clip(({'M57': .72, 'M27': .82, 'M1': .92}[n] - rr) / .2, 0, 1)
        lin = np.sinh(l * stretch) / np.sinh(stretch); t = np.clip((1 - rr) / .22, 0, 1); lin *= t * t * (3 - 2 * t); hue = nd.gaussian_filter(a, (2, 2, 0)); hue = hue / np.maximum(hue.max(2, keepdims=True), 1e-3); hue = np.where(np.isfinite(hue), hue, 1)
        if n == 'M42':
            # Separate M43 for its own flux calibration. Keep the original Gaia plate solution.
            e43, n43 = tan(83.88075, -5.267472, ra, de)
            px, py = W/2 - .5 - e43/sc, H/2 - .5 - n43/sc
            # Undo the remaining stretch in this unusually high dynamic range
            # region. Split with the same smooth boundary on both sides.
            lin = lin**2.4
            np.savez(f'{SRC}/deep/orion.npz', light=lin, x=px, y=py, scale=sc*60)
            weight = np.clip((1-np.hypot((X-px)*sc*60/5, (Y-py)*sc*60/6))/.6, 0, 1)
            lin *= 1-weight**2*(3-2*weight)
            lin *= 10**(.4*(16.2-4.0))/(lin.sum()*(3600*sc)**2)
        out = np.power(lin, 1 / 2.4)[..., None] * (.55 + .45 * hue); im = Image.fromarray(np.clip(out * 255 + .5, 0, 255).astype(np.uint8)); im.save(f'{OUT}/deep/{n}.webp', quality=90, method=6); print(n, im.size, os.path.getsize(f'{OUT}/deep/{n}.webp') // 1024, 'kB')
        if n == 'M42':
            measured = (np.array(Image.open(f'{OUT}/deep/{n}.webp')).max(2)/255)**2.4
            magnitude = 16.2 - 2.5*np.log10(measured.sum()*(3600*sc)**2)
            print(n, 'decoded V', magnitude)
            assert abs(magnitude-4.0) < .3
    json.dump({n: {'half': MAPS[n][3] * 30} for n in MAPS if os.path.exists(f'{OUT}/deep/{n}.webp')}, open(f'{OUT}/deep/index.json', 'w'))   # several maps may be built at once

elif part == 'atlas':
    import runpy
    build = runpy.run_path(os.path.join(os.path.dirname(__file__), 'build-atlas.py'))['build']
    build(SRC, OUT, FIELDS, read, pack)
