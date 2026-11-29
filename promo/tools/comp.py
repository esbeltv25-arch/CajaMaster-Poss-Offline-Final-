"""Precise green-screen compositing: edge-line fitting for exact corners, oversized warp,
alpha from the actual green pixels, edge despill, and a residual-green check."""
import cv2, numpy as np, sys
SH = "/home/user/CajaMaster-Poss-Offline-Final-/promo/public/shots/"

def green_alpha(img):
    b, g, r = [img[:, :, i].astype(np.float32) for i in range(3)]
    return np.clip((g - np.maximum(r, b) - 35) / 45, 0, 1)

def corners(img):
    a = green_alpha(img)
    m = (a > 0.5).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cnts, key=cv2.contourArea)
    pts = c.reshape(-1, 2).astype(np.float32)
    # rough quad from the hull
    hull = cv2.convexHull(c)
    peri = cv2.arcLength(hull, True)
    for f in np.linspace(0.01, 0.1, 60):
        ap = cv2.approxPolyDP(hull, f * peri, True)
        if len(ap) == 4: break
    q = ap.reshape(-1, 2).astype(np.float32)
    s = q.sum(1); d = np.diff(q, axis=1).ravel()
    q = np.array([q[np.argmin(s)], q[np.argmin(d)], q[np.argmax(s)], q[np.argmax(d)]])  # tl,tr,br,bl
    # refine: fit a line to the contour points of each side, away from the rounded corners
    lines = []
    for i in range(4):
        p0, p1 = q[i], q[(i + 1) % 4]
        seg = p1 - p0; L = np.linalg.norm(seg); u = seg / L; nrm = np.array([-u[1], u[0]])
        rel = pts - p0
        t = rel @ u; dist = np.abs(rel @ nrm)
        sel = (t > 0.18 * L) & (t < 0.82 * L) & (dist < 0.06 * L + 6)
        P = pts[sel]
        vx, vy, x0, y0 = cv2.fitLine(P, cv2.DIST_HUBER, 0, 0.01, 0.01).ravel()
        lines.append((np.array([x0, y0]), np.array([vx, vy])))
    def inter(l1, l2):
        (p, r), (q2, s2) = l1, l2
        A = np.array([[r[0], -s2[0]], [r[1], -s2[1]]]); bb = q2 - p
        t = np.linalg.solve(A, bb)[0]
        return p + t * r
    # corner i is the intersection of side (i-1) and side i
    out = np.array([inter(lines[(i - 1) % 4], lines[i]) for i in range(4)], np.float32)
    return out, a

def lines_corners(sides):
    """sides: [top, right, bottom, left], each a list of (x, y) points on that edge."""
    L = []
    for P in sides:
        vx, vy, x0, y0 = cv2.fitLine(np.float32(P), cv2.DIST_L2, 0, 0.01, 0.01).ravel()
        L.append((np.array([x0, y0]), np.array([vx, vy])))
    def inter(l1, l2):
        (p, r), (q2, s2) = l1, l2
        t = np.linalg.solve(np.array([[r[0], -s2[0]], [r[1], -s2[1]]]), q2 - p)[0]
        return p + t * r
    # tl = left∩top, tr = top∩right, br = right∩bottom, bl = bottom∩left
    return np.array([inter(L[3], L[0]), inter(L[0], L[1]), inter(L[1], L[2]), inter(L[2], L[3])], np.float32)

def comp(src, shot, out, darken=1.0, grow=1.025, despill_outside=True, reflection=False, full=False, sides=None):
    img = cv2.imread(src)
    q, a = corners(img)
    if sides is not None:
        q = lines_corners(sides)
    w = (np.linalg.norm(q[1] - q[0]) + np.linalg.norm(q[2] - q[3])) / 2
    h = (np.linalg.norm(q[3] - q[0]) + np.linalg.norm(q[2] - q[1])) / 2
    s = cv2.imread(SH + shot)
    sh, sw = s.shape[:2]
    if not full:  # crop to the screen's apparent aspect (phones seen almost from the front)
        th = int(round(sw * h / w))
        s = s[:th] if th <= sh else cv2.copyMakeBorder(s, 0, th - sh, 0, 0, cv2.BORDER_REPLICATE)
    sh, sw = s.shape[:2]
    # map the screenshot to the exact quad, then grow the destination a little so it covers
    # every green pixel (the rounded corners are clipped by the green alpha anyway)
    c = q.mean(0); qg = c + (q - c) * grow
    # keep the content aligned to the true screen: pad the source by the same proportion
    pad_x = int(sw * (grow - 1) / 2); pad_y = int(sh * (grow - 1) / 2)
    s2 = cv2.copyMakeBorder(s, pad_y, pad_y, pad_x, pad_x, cv2.BORDER_REPLICATE)
    H, W = s2.shape[:2]
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [W, 0], [W, H], [0, H]]), qg)
    warped = cv2.warpPerspective(s2, M, (img.shape[1], img.shape[0]), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    warped = np.clip(warped.astype(np.float32) * darken, 0, 255)
    # alpha: the green itself (soft edge), limited to the screen area (+ margin)
    region = np.zeros(a.shape, np.uint8)
    cv2.fillConvexPoly(region, (c + (q - c) * 1.06).astype(np.int32), 255)
    # exact screen shape: the filled largest blob of solid green, grown by 2 px
    solid = (a > 0.5).astype(np.uint8) * 255
    cnts, _ = cv2.findContours(solid, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    screen = np.zeros(a.shape, np.uint8)
    cv2.drawContours(screen, [max(cnts, key=cv2.contourArea)], -1, 255, -1)
    screen = cv2.dilate(screen, np.ones((5, 5), np.uint8))
    alpha = a * (screen > 0)
    alpha = np.maximum(alpha, cv2.erode((alpha > 0.5).astype(np.float32), np.ones((3, 3), np.uint8)))  # solid core
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0)[..., None]
    res = img.astype(np.float32) * (1 - alpha) + warped * alpha
    if reflection:
        # green light the original screen threw on the table: turn its hue into the warm wood tone
        tmp = np.clip(res, 0, 255).astype(np.uint8)
        hsv = cv2.cvtColor(tmp, cv2.COLOR_BGR2HSV).astype(np.float32)
        h, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        green_hue = np.clip((1 - np.abs(h - 70) / 44) * 1.6, 0, 1) * np.clip((sat - 25) / 40, 0, 1)  # 0..1, peaks at pure green
        near = cv2.GaussianBlur(cv2.dilate((region > 0).astype(np.float32), np.ones((451, 451), np.uint8)), (0, 0), 70)
        near = np.clip(near / max(near.max(), 1e-6) * 1.6, 0, 1) * (region == 0)
        k3 = green_hue * near
        hsv[..., 0] = h * (1 - k3) + 14 * k3
        hsv[..., 1] = sat * (1 - 0.3 * k3)
        res = cv2.cvtColor(np.clip(hsv, 0, [179, 255, 255]).astype(np.uint8), cv2.COLOR_HSV2BGR).astype(np.float32)
    # despill: the thin anti-aliased ring and green reflections outside lose their green cast
    rr, gg, bb = res[:, :, 2], res[:, :, 1], res[:, :, 0]
    over = gg - np.maximum(rr, bb)
    near = cv2.dilate((region > 0).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    ring = near & (alpha[..., 0] > 0.02) & (alpha[..., 0] < 0.98) & (over > 8)
    res[:, :, 1] = np.where(ring, np.maximum(rr, bb) + 2, gg)
    # only chroma-like reflections (bright, strongly green), never the scene's own greens
    outside = (region == 0) & (over > 35) & (gg > 90) & despill_outside
    k = np.clip((over - 35) / 50, 0, 1)
    res[:, :, 1] = np.where(outside, gg * (1 - k) + (np.maximum(rr, bb) + 4) * k, res[:, :, 1])
    res = np.clip(res, 0, 255).astype(np.uint8)
    cv2.imwrite(out, res, [cv2.IMWRITE_JPEG_QUALITY, 95])
    # residual check: strong chroma-green pixels left in the image
    b2, g2, r2 = [res[:, :, i].astype(int) for i in range(3)]
    left = int(((g2 > 150) & (g2 > r2 + 70) & (g2 > b2 + 70) & (screen > 0)).sum())
    print(f"{out}: esquinas {np.round(q).astype(int).tolist()}  verde restante {left} px")
    return q

if __name__ == "__main__":
    comp("heroe.jpg", "02-caja-carrito.png", "c2-heroe-caja.jpg", despill_outside=False)
    comp("vela.jpg", "01-caja-vacia.png", "c2-vela.jpg", 0.85, reflection=True, despill_outside=False)
    comp("cierre.jpg", "07-ipve.png", "c2-cierre.jpg", reflection=True, despill_outside=False)
    comp("laptop.jpg", "desk-caja.png", "c2-laptop.jpg", full=True, reflection=True, despill_outside=False)
    TAB = [
        [(280, 1124), (320, 1111), (360, 1099), (400, 1086), (440, 1074), (480, 1061), (520, 1048)],  # top
        [(567, 1080), (586, 1110), (604, 1140), (623, 1170), (642, 1200), (660, 1230)],  # right
        [(600, 1376), (640, 1353), (680, 1331)],  # bottom (between the thumb and the finger)
        [(253, 1170), (269, 1200), (287, 1230), (304, 1260), (321, 1290), (338, 1320), (355, 1350)],  # left
    ]
    comp("tablet.jpg", "tab-caja.png", "c2-tablet.jpg", full=True, reflection=False, despill_outside=False, sides=TAB)
