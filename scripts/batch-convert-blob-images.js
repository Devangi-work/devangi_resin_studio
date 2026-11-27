const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const heicConvert = require('heic-convert');

const BASE_DIR = path.join(process.cwd(), 'public', 'images', 'blob_images');

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.heic', '.bmp', '.tiff']);

async function convertFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const dir = path.dirname(filePath);
  const baseName = path.basename(filePath, path.extname(filePath));
  const outputPath = path.join(dir, `${baseName}.webp`);

  const originalStat = fs.statSync(filePath);
  const originalSize = originalStat.size;

  let inputBuffer = fs.readFileSync(filePath);
  let intermediateBuffer = inputBuffer;

  if (ext === '.heic') {
    try {
      const jpgBuf = await heicConvert({
        buffer: inputBuffer,
        format: 'JPEG',
        quality: 0.92,
      });
      intermediateBuffer = Buffer.isBuffer(jpgBuf) ? jpgBuf : Buffer.from(jpgBuf);
    } catch (err) {
      throw new Error(`HEIC conversion failed for ${filePath}: ${err.message}`);
    }
  }

  const sharpInstance = sharp(intermediateBuffer);
  const meta = await sharpInstance.metadata();

  const webpBuffer = await sharp(intermediateBuffer)
    .rotate()
    .resize({
      width: 1600,
      height: 1600,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({
      quality: 82,
      alphaQuality: 90,
      effort: 4,
    })
    .toBuffer();

  fs.writeFileSync(outputPath, webpBuffer);

  const outputStat = fs.statSync(outputPath);
  const outputSize = outputStat.size;

  return {
    originalPath: filePath,
    outputPath,
    originalSize,
    outputSize,
    width: meta.width,
    height: meta.height,
    savingsBytes: originalSize - outputSize,
    savingsPercent: ((1 - outputSize / originalSize) * 100).toFixed(1),
  };
}

async function processDirectory(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  let results = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const subResults = await processDirectory(fullPath);
      results = results.concat(subResults);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (IMAGE_EXTENSIONS.has(ext)) {
        try {
          const res = await convertFile(fullPath);
          results.push(res);
        } catch (err) {
          console.error(`Failed to convert ${fullPath}:`, err.message);
          results.push({
            originalPath: fullPath,
            error: err.message,
          });
        }
      }
    }
  }

  return results;
}

async function main() {
  console.log(`Starting conversion in: ${BASE_DIR}`);
  const startTime = Date.now();

  const results = await processDirectory(BASE_DIR);

  const successful = results.filter(r => !r.error);
  const failed = results.filter(r => r.error);

  const totalOriginalBytes = successful.reduce((sum, r) => sum + r.originalSize, 0);
  const totalOutputBytes = successful.reduce((sum, r) => sum + r.outputSize, 0);
  const totalSavedBytes = totalOriginalBytes - totalOutputBytes;

  // Group by folder
  const byFolder = {};
  for (const r of successful) {
    const folder = path.relative(BASE_DIR, path.dirname(r.originalPath));
    if (!byFolder[folder]) {
      byFolder[folder] = { count: 0, origSize: 0, webpSize: 0 };
    }
    byFolder[folder].count++;
    byFolder[folder].origSize += r.originalSize;
    byFolder[folder].webpSize += r.outputSize;
  }

  console.log('\n================ CONVERSION SUMMARY ================');
  console.log(`Folders Processed: ${Object.keys(byFolder).length}`);
  for (const [folder, data] of Object.entries(byFolder)) {
    const origMB = (data.origSize / (1024 * 1024)).toFixed(2);
    const webpMB = (data.webpSize / (1024 * 1024)).toFixed(2);
    const reduction = ((1 - data.webpSize / data.origSize) * 100).toFixed(1);
    console.log(`- ${folder}: ${data.count} images | ${origMB} MB -> ${webpMB} MB (${reduction}% reduction)`);
  }

  console.log('----------------------------------------------------');
  console.log(`Total Images Converted: ${successful.length}`);
  console.log(`Total Failed: ${failed.length}`);
  console.log(`Original Total Size: ${(totalOriginalBytes / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`WebP Total Size: ${(totalOutputBytes / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`Total Savings: ${(totalSavedBytes / (1024 * 1024)).toFixed(2)} MB (${((1 - totalOutputBytes / totalOriginalBytes) * 100).toFixed(1)}% reduction)`);
  console.log(`Time Elapsed: ${((Date.now() - startTime) / 1000).toFixed(2)}s`);
  console.log('====================================================\n');

  if (failed.length > 0) {
    console.error('Failed items:');
    for (const f of failed) {
      console.error(`- ${f.originalPath}: ${f.error}`);
    }
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
