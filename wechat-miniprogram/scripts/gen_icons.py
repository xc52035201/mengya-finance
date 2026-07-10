"""Generate minimal placeholder PNG icons for the WeChat mini-program tab bar."""
import struct
import zlib
import os

def create_png(width, height, r, g, b, alpha=255):
    """Create a minimal valid PNG with a solid color."""
    # RGBA pixel data
    raw_data = b''
    for y in range(height):
        raw_data += b'\x00'  # filter byte
        for x in range(width):
            raw_data += struct.pack('BBBB', r, g, b, alpha)
    
    def make_chunk(chunk_type, data):
        chunk = chunk_type + data
        crc = struct.pack('>I', zlib.crc32(chunk) & 0xffffffff)
        return struct.pack('>I', len(data)) + chunk + crc
    
    # PNG signature
    sig = b'\x89PNG\r\n\x1a\n'
    
    # IHDR chunk
    ihdr_data = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)  # 8-bit RGBA
    ihdr = make_chunk(b'IHDR', ihdr_data)
    
    # IDAT chunk
    compressed = zlib.compress(raw_data)
    idat = make_chunk(b'IDAT', compressed)
    
    # IEND chunk
    iend = make_chunk(b'IEND', b'')
    
    return sig + ihdr + idat + iend

# Tab bar icons (48x48 solid color circles)
# We'll use simple colored squares that look reasonable
icons = [
    ('home.png', (77, 158, 255), (77, 158, 255)),       # blue - 首页
    ('home-active.png', (77, 158, 255), (77, 158, 255)), 
    ('opinion.png', (155, 89, 182), (155, 89, 182)),     # purple - 观点
    ('opinion-active.png', (155, 89, 182), (155, 89, 182)),
    ('ai.png', (46, 204, 113), (46, 204, 113)),           # green - AI分析
    ('ai-active.png', (46, 204, 113), (46, 204, 113)),
    ('review.png', (241, 196, 15), (241, 196, 15)),      # yellow - 复盘
    ('review-active.png', (241, 196, 15), (241, 196, 15)),
    ('analytics.png', (230, 126, 34), (230, 126, 34)),   # orange - 分析
    ('analytics-active.png', (230, 126, 34), (230, 126, 34)),
]

output_dir = '/e/Agent Soft/stock-site/wechat-miniprogram/assets/icons'

for filename, color, _ in icons:
    r, g, b = color
    # Make active versions slightly brighter
    if 'active' in filename:
        r = min(255, r + 30)
        g = min(255, g + 30)
        b = min(255, b + 30)
    
    png_data = create_png(48, 48, r, g, b)
    filepath = os.path.join(output_dir, filename)
    with open(filepath, 'wb') as f:
        f.write(png_data)
    print(f"Created: {filename} ({os.path.getsize(filepath)} bytes)")

print("All icons generated!")
