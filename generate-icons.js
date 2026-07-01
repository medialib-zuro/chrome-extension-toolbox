const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ==================== PNG 工具函数 ====================

function createChunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);

    const typeBuffer = Buffer.from(type, 'ascii');
    const crcData = Buffer.concat([typeBuffer, data]);
    const crc = crc32(crcData);

    const crcBuffer = Buffer.alloc(4);
    crcBuffer.writeUInt32BE(crc, 0);

    return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function crc32(buf) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) {
        crc ^= buf[i];
        for (let j = 0; j < 8; j++) {
            if (crc & 1) {
                crc = (crc >>> 1) ^ 0xEDB88320;
            } else {
                crc = crc >>> 1;
            }
        }
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

// ==================== 形状判断函数 ====================

/**
 * 判断点是否在圆角矩形内
 */
function isInRoundedRect(x, y, cx, cy, halfSize, cornerR) {
    const dx = Math.abs(x - cx);
    const dy = Math.abs(y - cy);

    if (dx <= halfSize - cornerR && dy <= halfSize) return true;
    if (dy <= halfSize - cornerR && dx <= halfSize) return true;

    if (dx > halfSize || dy > halfSize) return false;

    const cdx = dx - (halfSize - cornerR);
    const cdy = dy - (halfSize - cornerR);
    return Math.sqrt(cdx * cdx + cdy * cdy) <= cornerR;
}

/**
 * 判断点是否在齿轮形状内
 */
function isInGear(x, y, cx, cy, innerR, outerR, teethCount, toothWidth, holeR) {
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // 中心孔
    if (dist < holeR) return false;

    // 内圈（hub）
    if (dist < innerR) return true;

    // 齿区域
    if (dist < outerR) {
        const angle = Math.atan2(dy, dx);
        const anglePerTooth = (2 * Math.PI) / teethCount;
        let a = angle < 0 ? angle + 2 * Math.PI : angle;
        // 偏移半个齿距，让第一个齿从 0 开始
        a = (a + anglePerTooth / 2) % anglePerTooth;
        return a < anglePerTooth * toothWidth;
    }

    return false;
}

// ==================== 图标生成 ====================

/**
 * 生成齿轮图标 PNG
 * 背景：渐变圆角矩形
 * 前景：白色齿轮
 */
function createGearIcon(size) {
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    const ihdrData = Buffer.alloc(13);
    ihdrData.writeUInt32BE(size, 0);
    ihdrData.writeUInt32BE(size, 4);
    ihdrData[8] = 8;
    ihdrData[9] = 6; // RGBA
    ihdrData[10] = 0;
    ihdrData[11] = 0;
    ihdrData[12] = 0;
    const ihdr = createChunk('IHDR', ihdrData);

    // 根据尺寸调整参数
    const cx = size / 2;
    const cy = size / 2;
    const bgHalf = size * 0.45;
    const cornerR = size * 0.13;
    const teethCount = size <= 16 ? 6 : size <= 48 ? 8 : 12;
    const innerR = size * 0.17;
    const outerR = size * 0.42;
    const holeR = size * 0.07;
    const toothWidth = 0.45;

    const rawData = Buffer.alloc(size * (1 + size * 4));
    const samples = 3; // 3x3 超采样抗锯齿

    for (let y = 0; y < size; y++) {
        const offset = y * (1 + size * 4);
        rawData[offset] = 0; // filter: none

        for (let x = 0; x < size; x++) {
            const px = offset + 1 + x * 4;

            let bgSum = 0;
            let gearSum = 0;

            // 超采样
            for (let sy = 0; sy < samples; sy++) {
                for (let sx = 0; sx < samples; sx++) {
                    const sx2 = x + (sx + 0.5) / samples - 0.5;
                    const sy2 = y + (sy + 0.5) / samples - 0.5;

                    if (isInRoundedRect(sx2, sy2, cx, cy, bgHalf, cornerR)) {
                        bgSum++;
                    }
                    if (isInGear(sx2, sy2, cx, cy, innerR, outerR, teethCount, toothWidth, holeR)) {
                        gearSum++;
                    }
                }
            }

            const totalSamples = samples * samples;
            const bgCoverage = bgSum / totalSamples;
            const gearCoverage = gearSum / totalSamples;

            // 背景渐变颜色（蓝紫渐变）
            const t = (x + y) / (size * 2);
            const bgR = Math.floor(102 + t * (118 - 102));
            const bgG = Math.floor(126 + t * (75 - 126));
            const bgB = Math.floor(234 + t * (162 - 234));

            // 合成：齿轮覆盖在背景上
            // 最终 = 齿轮(白色) * gearCoverage + 背景 * bgCoverage * (1 - gearCoverage)
            const gearAlpha = gearCoverage;
            const bgAlpha = bgCoverage * (1 - gearCoverage);
            const totalAlpha = gearAlpha + bgAlpha;

            if (totalAlpha > 0.001) {
                const r = Math.round((255 * gearAlpha + bgR * bgAlpha) / totalAlpha);
                const g = Math.round((255 * gearAlpha + bgG * bgAlpha) / totalAlpha);
                const b = Math.round((255 * gearAlpha + bgB * bgAlpha) / totalAlpha);
                const a = Math.round(totalAlpha * 255);

                rawData[px] = Math.min(255, Math.max(0, r));
                rawData[px + 1] = Math.min(255, Math.max(0, g));
                rawData[px + 2] = Math.min(255, Math.max(0, b));
                rawData[px + 3] = Math.min(255, Math.max(0, a));
            } else {
                rawData[px] = 0;
                rawData[px + 1] = 0;
                rawData[px + 2] = 0;
                rawData[px + 3] = 0;
            }
        }
    }

    const compressed = zlib.deflateSync(rawData);
    const idat = createChunk('IDAT', compressed);
    const iend = createChunk('IEND', Buffer.alloc(0));

    return Buffer.concat([signature, ihdr, idat, iend]);
}

// ==================== 生成图标 ====================
const iconsDir = path.join(__dirname, 'icons');
if (!fs.existsSync(iconsDir)) {
    fs.mkdirSync(iconsDir);
}

const sizes = [16, 48, 128];
sizes.forEach(size => {
    const png = createGearIcon(size);
    fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), png);
    console.log(`Created icon${size}.png (${png.length} bytes)`);
});

console.log('Icons generated successfully!');