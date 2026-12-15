from PIL import Image, ImageDraw, ImageFont
import os

W, H = 1800, 1350
M = 46                      # 外边距
GAP = 26                    # 格子间距
COLS, ROWS = 2, 2
FOOT = 92                   # 每格底部文字条高度

TITLE_H = 150
BG = (255, 255, 255)
GRID = (214, 218, 224)
ACCENT = (200, 32, 44)      # 华伴主色，与落地页一致
TEXT = (32, 36, 44)
SUB = (120, 126, 136)
SLOT_BG = (246, 247, 249)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

def f(size, bold=False):
    p = r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc"
    return ImageFont.truetype(p, size)

# 顶部标题区
d.rectangle([0, 0, W, TITLE_H], fill=BG)
d.rectangle([0, TITLE_H - 4, W, TITLE_H], fill=ACCENT)
d.text((M, 38), "华伴 ChinaMate", font=f(50, True), fill=TEXT)
d.text((700, 44), "第十一届华为 ICT 大赛 · 创新赛 · 赛题一", font=f(27), fill=SUB)
d.text((700, 86), "齐鲁理工学院 · 队名「保二争一」", font=f(27), fill=SUB)

# 2x2 照片格
top = TITLE_H + 34
grid_w = W - 2 * M
grid_h = H - top - M
cw = (grid_w - GAP) // COLS
ch = (grid_h - GAP) // ROWS

labels = [
    ("成员 1", "印贤聪", "队长 · 齐鲁理工学院"),
    ("成员 2", "姓名待填", "学校待填"),
    ("成员 3", "姓名待填", "学校待填"),
    ("指导教师", "刘娈琦", "齐鲁理工学院"),
]

for i, (tag, name, sub) in enumerate(labels):
    r, c = divmod(i, COLS)
    x = M + c * (cw + GAP)
    y = top + r * (ch + GAP)
    ph = ch - FOOT
    # 照片占位区
    d.rounded_rectangle([x, y, x + cw, y + ph], radius=10, fill=SLOT_BG, outline=GRID, width=2)
    # 中央提示
    cx, cy = x + cw // 2, y + ph // 2
    d.text((cx, cy - 26), "在此粘贴照片", font=f(34), fill=(170, 176, 186), anchor="mm")
    d.text((cx, cy + 28), f"{cw} × {ph} px 区域", font=f(20), fill=(196, 201, 210), anchor="mm")
    # 左上角编号
    d.rounded_rectangle([x + 16, y + 16, x + 16 + 116, y + 16 + 46], radius=6, fill=ACCENT)
    d.text((x + 16 + 58, y + 16 + 23), tag, font=f(22, True), fill=(255, 255, 255), anchor="mm")
    # 底部文字条
    d.rectangle([x, y + ph, x + cw, y + ch], fill=BG)
    d.line([x, y + ph, x + cw, y + ph], fill=GRID, width=2)
    d.text((x + 18, y + ph + 14), name, font=f(30, True), fill=TEXT)
    d.text((x + 18, y + ph + 54), sub, font=f(21), fill=SUB)

out = r"E:\AI软件项目_华伴AI\ict-huawei\materials\evidence\团队合照-拼图底板.png"
img.save(out, "PNG", optimize=True)
print("SAVED", out, os.path.getsize(out))