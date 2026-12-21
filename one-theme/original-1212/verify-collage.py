from pathlib import Path
from PIL import Image, ImageStat
import json

root = Path(__file__).parent / 'shots'
pages = ('login', 'home', 'dashboard', 'keys', 'settings')
results = []
for mode in ('light', 'dark'):
    for page in pages:
        file = root / f'compare-{mode}-{page}.png'
        image = Image.open(file).convert('RGB')
        left = image.crop((0, 44, 1440, 900))
        right = image.crop((1456, 44, 2880, 900))
        left_mean = tuple(round(v, 1) for v in ImageStat.Stat(left).mean)
        right_mean = tuple(round(v, 1) for v in ImageStat.Stat(right).mean)
        # Title strip is the 44px header. A non-empty variance confirms rendered text exists.
        title = image.crop((0, 0, 2880, 44))
        title_variance = round(sum(ImageStat.Stat(title).var) / 3, 1)
        dark_ok = mode == 'dark' and left_mean[0] < 180 and right_mean[0] < 180
        light_ok = mode == 'light' and left_mean[0] > 150 and right_mean[0] > 150
        page_visible = min(left_mean) < 249 and min(right_mean) < 249
        result = {
            'file': str(file.relative_to(Path.cwd())),
            'size': image.size,
            'leftMean': left_mean,
            'rightMean': right_mean,
            'modeCheck': dark_ok or light_ok,
            'pageVisible': page_visible,
            'titleVariance': title_variance,
            'labelRendered': title_variance > 10,
            'pass': (dark_ok or light_ok) and page_visible and title_variance > 10,
        }
        results.append(result)
(root / 'verification.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(results, ensure_ascii=False, indent=2))
if not all(item['pass'] for item in results): raise SystemExit(1)
