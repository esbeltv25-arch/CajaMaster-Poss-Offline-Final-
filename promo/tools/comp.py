import cv2, numpy as np, sys
SH = "/home/user/CajaMaster-Poss-Offline-Final-/promo/public/shots/"
def quad(img):
    b,g,r = [img[:,:,i].astype(int) for i in range(3)]
    m = ((g > 150) & (g > r + 70) & (g > b + 70)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9,9),np.uint8))
    cnts,_ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cnts, key=cv2.contourArea)
    hull = cv2.convexHull(c)
    eps = 0.02*cv2.arcLength(hull, True)
    for _ in range(50):
        ap = cv2.approxPolyDP(hull, eps, True)
        if len(ap) == 4: break
        eps *= 1.15 if len(ap) > 4 else 0.85
    pts = ap.reshape(-1,2).astype(np.float32)
    s = pts.sum(1); d = np.diff(pts, axis=1).ravel()
    tl, br = pts[np.argmin(s)], pts[np.argmax(s)]
    tr, bl = pts[np.argmin(d)], pts[np.argmax(d)]
    return np.array([tl,tr,br,bl], np.float32), m

def comp(src, shot, out, darken=1.0):
    img = cv2.imread(src)
    q, mask = quad(img)
    w = (np.linalg.norm(q[1]-q[0]) + np.linalg.norm(q[2]-q[3]))/2
    h = (np.linalg.norm(q[3]-q[0]) + np.linalg.norm(q[2]-q[1]))/2
    s = cv2.imread(SH + shot)
    sh, sw = s.shape[:2]
    target_h = int(sw * h / w)
    if target_h <= sh: s = s[:target_h]
    else:
        s = cv2.copyMakeBorder(s, 0, target_h - sh, 0, 0, cv2.BORDER_REPLICATE)
    sh, sw = s.shape[:2]
    # enlarge quad slightly so edges reach under the rounded bezel
    c = q.mean(0); q2 = c + (q - c) * 1.02
    M = cv2.getPerspectiveTransform(np.float32([[0,0],[sw,0],[sw,sh],[0,sh]]), q2)
    warped = cv2.warpPerspective(s, M, (img.shape[1], img.shape[0]), flags=cv2.INTER_CUBIC)
    warped = np.clip(warped.astype(np.float32) * darken, 0, 255)
    # soft mask: greenness
    b,g,r = [img[:,:,i].astype(np.float32) for i in range(3)]
    greenness = np.clip((g - np.maximum(r, b) - 40) / 60, 0, 1)
    inside = np.zeros(mask.shape, np.uint8); cv2.fillConvexPoly(inside, q2.astype(np.int32), 255)
    alpha = greenness * (inside > 0)
    alpha = cv2.GaussianBlur(alpha, (5,5), 0)[...,None]
    res = img.astype(np.float32) * (1 - alpha) + warped * alpha
    # fringe: partially keyed pixels around the screen edge lose their green cast
    a2 = alpha[...,0]
    ring = cv2.dilate((inside > 0).astype(np.uint8), np.ones((15,15),np.uint8)) > 0
    fringe = ring & (a2 < 0.97)
    rr, gg, bb = res[:,:,2], res[:,:,1], res[:,:,0]
    over = gg - np.maximum(rr, bb)
    fix = fringe & (over > 12)
    res[:,:,1] = np.where(fix, np.maximum(rr, bb) + 4, gg)
    # despill: green reflections outside the screen take the screen's neutral tone
    spill = np.clip((g - np.maximum(r, b) - 15) / 80, 0, 1) * (inside == 0)
    gray = (r + b) / 2 * 1.0
    res[:,:,1] = res[:,:,1] * (1 - spill) + np.maximum(gray, np.maximum(r, b)) * spill
    cv2.imwrite(out, np.clip(res, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 95])
    print(out, q.tolist())

comp("heroe.jpg", "02-caja-carrito.png", "c-heroe-caja.jpg")
comp("heroe.jpg", "04-cobro.png", "c-heroe-cobro.jpg")
comp("heroe.jpg", "05-stock.png", "c-heroe-stock.jpg")
comp("heroe.jpg", "09-ia.png", "c-heroe-ia.jpg")
comp("vela.jpg", "01-caja-vacia.png", "c-vela.jpg", 0.85)
comp("cierre.jpg", "07-ipve.png", "c-cierre.jpg")
