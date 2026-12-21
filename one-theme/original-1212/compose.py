from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import sys

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / 'shots'
font_path = Path('C:/Windows/Fonts/msyh.ttc')
try: font = ImageFont.truetype(str(font_path), 18, index=0)
except OSError: font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 18)
for mode in ('light', 'dark'):
    for page in ('login', 'home', 'dashboard', 'keys', 'settings'):
        with Image.open(root / 'baseline' / f'{mode}-{page}.png') as baseline, Image.open(root / 'refined' / f'{mode}-{page}.png') as refined:
            if baseline.size != refined.size: raise SystemExit(f'size mismatch {mode}-{page}')
            width, height = baseline.size
            result = Image.new('RGB', (width * 2 + 16, height + 44), '#15171b')
            result.paste(baseline, (0, 44)); result.paste(refined, (width + 16, 44))
            draw = ImageDraw.Draw(result)
            draw.text((16, 12), 'Original 12-12', font=font, fill='#f5f6f8')
            draw.text((width + 32, 12), 'Refined 12-12', font=font, fill='#f5f6f8')
            result.save(root / f'compare-{mode}-{page}.png')
