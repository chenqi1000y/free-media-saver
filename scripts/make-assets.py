#!/usr/bin/env python3
"""生成扩展图标与 Chrome 商店素材（PIL）。用法：python3 scripts/make-assets.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
FONT_R = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
BLUE = (20, 99, 216); DARK = (11, 45, 107); INK = (28, 36, 48); GRAY = (102, 112, 133)

def font(size, bold=True):
    return ImageFont.truetype(FONT if bold else FONT_R, size)

def gradient(w, h, top, bottom):
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(h - 1, 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return img

def draw_icon(size=1024):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bg = gradient(size, size, (30, 120, 235), DARK).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([size*0.06, size*0.06, size*0.94, size*0.94], radius=size*0.22, fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    s = size / 1024
    # 播放三角
    d.polygon([(330*s, 270*s), (330*s, 610*s), (620*s, 440*s)], fill=(255, 255, 255, 255))
    # 下载箭头
    d.rounded_rectangle([665*s, 520*s, 745*s, 730*s], radius=28*s, fill=(255, 209, 102, 255))
    d.polygon([(600*s, 700*s), (810*s, 700*s), (705*s, 825*s)], fill=(255, 209, 102, 255))
    # 托盘
    d.rounded_rectangle([250*s, 800*s, 790*s, 865*s], radius=32*s, fill=(255, 255, 255, 255))
    return img

def popup_card(items, status, quality=False, progress=None, progress_text=None):
    """绘制与真实弹窗一致的界面示意卡片 560x680。"""
    img = Image.new("RGB", (560, 680), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([2, 2, 557, 677], radius=24, outline=(228, 231, 236), width=3)
    d.text((32, 28), "媒体保存助手", font=font(34), fill=INK)
    d.text((32, 76), "每天免费 10 次 · 无账号 · 无追踪", font=font(21, False), fill=GRAY)
    d.rounded_rectangle([32, 118, 528, 172], radius=14, fill=BLUE)
    d.text((280, 145), "检测当前页媒体", font=font(26), fill=(255, 255, 255), anchor="mm")
    d.text((32, 192), status, font=font(21, False), fill=(71, 84, 103))
    y = 238
    for badge, label, url in items:
        d.rounded_rectangle([32, y, 528, y + 108], radius=16, outline=(228, 231, 236), width=2)
        tw = d.textlength(badge, font=font(19)) + 28
        d.rounded_rectangle([48, y + 16, 48 + tw, y + 52], radius=18, fill=(238, 244, 255))
        d.text((48 + tw / 2, y + 34), badge, font=font(19), fill=BLUE, anchor="mm")
        if label:
            d.text((62 + tw, y + 34), label, font=font(20, False), fill=INK, anchor="lm")
        d.text((48, y + 66), url, font=font(17, False), fill=GRAY)
        y += 124
    if quality:
        d.rounded_rectangle([32, y, 360, y + 56], radius=12, outline=(208, 213, 221), width=2)
        d.text((52, y + 28), "1280×720 · 2.5 Mbps（最高）", font=font(21, False), fill=INK, anchor="lm")
        d.rounded_rectangle([376, y, 528, y + 56], radius=12, fill=BLUE)
        d.text((452, y + 28), "保存此档位", font=font(22), fill=(255, 255, 255), anchor="mm")
        y += 76
    if progress is not None:
        d.rounded_rectangle([32, y, 528, y + 22], radius=11, fill=(234, 236, 240))
        d.rounded_rectangle([32, y, 32 + 496 * progress, y + 22], radius=11, fill=BLUE)
        d.text((32, y + 44), progress_text or f"正在本地合并 HLS 分片：{int(progress*100)}%，关掉弹窗也不中断。",
               font=font(20, False), fill=(71, 84, 103))
    return img

def screenshot(title, subtitle, card, out):
    img = gradient(1280, 800, (16, 74, 163), DARK)
    d = ImageDraw.Draw(img)
    icon = draw_icon(512).resize((120, 120), Image.LANCZOS)
    img.paste(icon, (72, 84), icon)
    d.text((72, 250), title, font=font(58), fill=(255, 255, 255))
    for i, line in enumerate(subtitle.split("\n")):
        d.text((72, 348 + i * 52), line, font=font(32, False), fill=(205, 224, 255))
    d.text((72, 700), "媒体保存助手 · Media Saver", font=font(24, False), fill=(160, 195, 245))
    img.paste(card, (660, 60))
    img.save(out)

def main():
    icon = draw_icon(1024)
    for size in (16, 32, 48, 128):
        icon.resize((size, size), Image.LANCZOS).save(ROOT / f"extension/icons/icon{size}.png")
    icon.resize((512, 512), Image.LANCZOS).save(ROOT / "store-assets/icon-512.png")
    icon.resize((128, 128), Image.LANCZOS).save(ROOT / "store-assets/store-icon-128.png")

    card1 = popup_card(
        [("HLS 流", "", "cdn.example.com/master.m3u8"),
         ("视频", "我的课程回放", "example.com/video/course.mp4"),
         ("图片", "封面图", "example.com/cover.jpg")],
        "检测到 3 项，选择要保存的内容。")
    screenshot("一键检测当前页", "视频 · 音频 · 图片 · HLS\n一次列清，点击保存", card1,
               ROOT / "store-assets/screenshot-1-detect.png")
    card2 = popup_card(
        [("HLS 流", "", "cdn.example.com/master.m3u8")],
        "检测到 2 个清晰度档位，选择后保存。", quality=True, progress=0.67)
    screenshot("HLS 清晰度任选", "本地合并分片，每天免费 10 次\n会员不限次数，不装伴随程序", card2,
               ROOT / "store-assets/screenshot-2-hls.png")
    card3 = popup_card(
        [("视频", "家庭录像", "example.com/family.mp4"),
         ("音频", "", "example.com/lecture.mp3"),
         ("字幕", "中文", "example.com/sub.vtt")],
        "只保存你有权保存的内容。")
    screenshot("免费 · 无账号 · 无追踪", "不收集任何数据，全部本地处理\n不支持 DRM 与付费内容", card3,
               ROOT / "store-assets/screenshot-3-privacy.png")

    card4 = popup_card(
        [("录播", "当前标签页", "画面 + 声音，保存为 WebM")],
        "录播中…保持标签页打开，停止后自动保存。", progress=0.45, progress_text="录制中，停止后保存为 WebM 文件。")
    screenshot("任意网页标签页录播", "直播、课程、会议回放都能录\n用户主动开始，本地保存", card4,
               ROOT / "store-assets/screenshot-4-record.png")
    # 支付宝二维码占位图（正式收款前替换为真实二维码，勿直接收款）
    qr = Image.new("RGB", (360, 360), (255, 255, 255))
    qd = ImageDraw.Draw(qr)
    qd.rounded_rectangle([6, 6, 353, 353], radius=24, outline=(20, 99, 216), width=6)
    qd.text((180, 140), "支付宝收款码", font=font(40), fill=INK, anchor="mm")
    qd.text((180, 200), "待放入", font=font(34), fill=(217, 45, 32), anchor="mm")
    qd.text((180, 258), "¥29.9 / 月 · 不限次数", font=font(26, False), fill=GRAY, anchor="mm")
    (ROOT / "extension/src/assets").mkdir(parents=True, exist_ok=True)
    qr.save(ROOT / "extension/src/assets/pay-qr.png")
    # 小型宣传图 440x280 / 大型宣传图 1400x560
    for (w, h, name, title_size) in [(440, 280, "promo-small-440x280.png", 40),
                                     (1400, 560, "promo-marquee-1400x560.png", 84)]:
        img = gradient(w, h, (16, 74, 163), DARK)
        d = ImageDraw.Draw(img)
        ic = draw_icon(512).resize((int(h*0.52), int(h*0.52)), Image.LANCZOS)
        img.paste(ic, (int(w*0.07), int(h*0.24)), ic)
        x = int(w*0.07) + int(h*0.58)
        d.text((x, h*0.30), "媒体保存助手", font=font(title_size), fill=(255, 255, 255))
        d.text((x, h*0.30 + title_size*1.5), "一键保存 · 标签页录播 · 每天免费10次",
               font=font(int(title_size*0.52), False), fill=(205, 224, 255))
        img.save(ROOT / f"store-assets/{name}")
    print("assets done")

if __name__ == "__main__":
    main()
