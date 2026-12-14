import sharp from 'sharp';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const inputImagePath = 'C:\\Users\\Expert Info\\.gemini\\antigravity-ide\\brain\\21fe02c3-37da-4a25-a411-9d8474b545fb\\media__1789218473190.png';

async function generateIcons() {
  try {
    // We use trim() to remove the surrounding background color (which is light gray/white)
    // threshold defines how similar the colors need to be.
    const input = sharp(inputImagePath).trim({ threshold: 40 });
    
    // Convert to a buffer first to apply the trim before resizing
    const trimmedBuffer = await input.toBuffer();

    // Now process the trimmed image
    const processed = sharp(trimmedBuffer);
    
    // public/logo.png
    await processed
      .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(path.join(__dirname, 'public/logo.png'));
      
    // app/icon.png
    await processed
      .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(path.join(__dirname, 'app/icon.png'));

    // app/apple-icon.png
    await processed
      .resize(180, 180, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(path.join(__dirname, 'app/apple-icon.png'));

    // app/favicon.ico
    await processed
      .resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(path.join(__dirname, 'app/favicon.ico'));

    console.log('Icons generated successfully (cropped).');
  } catch (error) {
    console.error('Error generating icons:', error);
  }
}

generateIcons();
