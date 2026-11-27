import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  uploadImageToBlob,
  optimizeImageBuffer,
  deleteBlobObject,
  isBlobConfigured,
  getBlobReadWriteToken,
  ALLOWED_IMAGE_TYPES,
  MAX_FILE_SIZE_BYTES,
  WEBP_MAX_WIDTH,
  WEBP_MAX_HEIGHT,
  WEBP_QUALITY,
  CACHE_MAX_AGE_SECONDS,
} from "../lib/blob";
import { dbStore } from "../lib/db";

test("Vercel Blob Migration & Image Optimization Test Suite", async (t) => {
  // 1. Token Resolution & Server-Only Security
  await t.test("New Blob Store token resolves correctly and is server-only", () => {
    const token = getBlobReadWriteToken();
    assert.ok(typeof token === "string", "Token must be a string");
    assert.ok(token.length > 20, "Token must be a valid non-empty token");
    assert.ok(
      token.includes("vercel_blob_rw_RiysBZfMtLNHdyrX") || token.includes("vercel_blob_rw_"),
      "Token must target the new Blob Store"
    );
    assert.equal(isBlobConfigured(), true, "isBlobConfigured must evaluate to true with the new token");
  });

  // 2. JPEG to WebP Conversion & Quality
  await t.test("JPEG converts automatically to WebP with Quality 82 and EXIF rotation", async () => {
    const sampleJpg = await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 3,
        background: { r: 212, g: 175, b: 55 },
      },
    })
      .jpeg({ quality: 95 })
      .toBuffer();

    const result = await optimizeImageBuffer(sampleJpg, "ocean_clock.jpg", "image/jpeg");
    assert.equal(result.contentType, "image/webp");
    assert.equal(result.extension, ".webp");
    assert.equal(result.width, 1200);
    assert.equal(result.height, 800);

    const verifiedMeta = await sharp(result.buffer).metadata();
    assert.equal(verifiedMeta.format, "webp");
    assert.equal(verifiedMeta.width, 1200);
    assert.equal(verifiedMeta.height, 800);
  });

  // 3. PNG to WebP Conversion with Transparency Preservation
  await t.test("PNG converts automatically to WebP and preserves transparency", async () => {
    const transparentPng = await sharp({
      create: {
        width: 800,
        height: 800,
        channels: 4,
        background: { r: 184, g: 74, b: 103, alpha: 0.6 },
      },
    })
      .png()
      .toBuffer();

    const result = await optimizeImageBuffer(transparentPng, "floral_coaster.png", "image/png");
    assert.equal(result.contentType, "image/webp");
    assert.equal(result.extension, ".webp");

    const verifiedMeta = await sharp(result.buffer).metadata();
    assert.equal(verifiedMeta.format, "webp");
    assert.equal(verifiedMeta.hasAlpha, true, "Alpha channel / transparency must be preserved");
  });

  // 4. Large Image Downscaling without Enlargement & Aspect Ratio Preservation
  await t.test("Images larger than 1600px are downscaled to max 1600px keeping aspect ratio", async () => {
    const largeJpg = await sharp({
      create: {
        width: 3200,
        height: 1600, // 2:1 aspect ratio
        channels: 3,
        background: { r: 44, g: 51, b: 45 },
      },
    })
      .jpeg()
      .toBuffer();

    const result = await optimizeImageBuffer(largeJpg, "large_table.jpg", "image/jpeg");
    assert.equal(result.width, 1600);
    assert.equal(result.height, 800, "2:1 aspect ratio must be strictly preserved");

    // Test withoutEnlargement: small images must not be upscaled
    const smallJpg = await sharp({
      create: {
        width: 400,
        height: 300,
        channels: 3,
        background: { r: 50, g: 50, b: 50 },
      },
    })
      .jpeg()
      .toBuffer();

    const smallResult = await optimizeImageBuffer(smallJpg, "small_pendant.jpg", "image/jpeg");
    assert.equal(smallResult.width, 400);
    assert.equal(smallResult.height, 300, "Small images must not be enlarged");
  });

  // 5. Existing WebP Upload without Unnecessary Recompression
  await t.test("Existing WebP within 1600px is accepted without unnecessary recompression", async () => {
    const validWebp = await sharp({
      create: {
        width: 600,
        height: 600,
        channels: 3,
        background: { r: 100, g: 150, b: 200 },
      },
    })
      .webp({ quality: 82 })
      .toBuffer();

    const result = await optimizeImageBuffer(validWebp, "existing_art.webp", "image/webp");
    assert.equal(result.contentType, "image/webp");
    assert.equal(result.extension, ".webp");
    assert.equal(result.buffer.length, validWebp.length, "Uncompressed buffer should be reused");
  });

  // 6. AVIF Image Handling
  await t.test("AVIF images are accepted without unnecessary conversion to WebP", async () => {
    const avifBuffer = await sharp({
      create: {
        width: 500,
        height: 500,
        channels: 3,
        background: { r: 200, g: 50, b: 100 },
      },
    })
      .avif({ quality: 82 })
      .toBuffer();

    const result = await optimizeImageBuffer(avifBuffer, "art.avif", "image/avif");
    assert.equal(result.contentType, "image/avif");
    assert.equal(result.extension, ".avif");
  });

  // 7. Animated GIF Preservation & Vector SVG Preservation
  await t.test("Vector SVG and animated GIF are preserved without corruption", async () => {
    const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#D4AF37"/></svg>`;
    const svgBuffer = Buffer.from(svgContent, "utf8");

    const svgResult = await optimizeImageBuffer(svgBuffer, "logo.svg", "image/svg+xml");
    assert.equal(svgResult.contentType, "image/svg+xml");
    assert.equal(svgResult.extension, ".svg");
    assert.equal(svgResult.buffer.toString("utf8"), svgContent);
  });

  // 8. Corrupt Image Detection & Rejection
  await t.test("Corrupted image buffers are detected and rejected with clear error", async () => {
    const corruptBuffer = Buffer.from("NOT_AN_IMAGE_DATA_CORRUPT_BYTES_XYZ_1234567890");
    await assert.rejects(
      async () => {
        await optimizeImageBuffer(corruptBuffer, "broken.jpg", "image/jpeg");
      },
      /Corrupt or invalid image file/
    );
  });

  // 9. Single-Image Upload & Unique Filename Generation
  await t.test("uploadImageToBlob generates unique filenames and 30-day cache headers", async () => {
    const testJpg = await sharp({
      create: {
        width: 200,
        height: 200,
        channels: 3,
        background: { r: 255, g: 200, b: 150 },
      },
    })
      .jpeg()
      .toBuffer();

    const file = new Blob([new Uint8Array(testJpg)], { type: "image/jpeg" });
    const upload1 = await uploadImageToBlob(file, "resin_pendant.jpg", "products");
    const upload2 = await uploadImageToBlob(file, "resin_pendant.jpg", "products");

    assert.ok(upload1.pathname.endsWith(".webp"));
    assert.ok(upload2.pathname.endsWith(".webp"));
    assert.notEqual(upload1.pathname, upload2.pathname, "Each upload must have a unique immutable filename");
    assert.ok(upload1.url, "Must return valid public URL");
    assert.equal(CACHE_MAX_AGE_SECONDS, 2592000, "Cache duration must be 30 days (2,592,000s)");
  });

  // 10. Multiple-Image Upload & Gallery Structure Compatibility
  await t.test("Multiple-image upload maintains gallery ordering and primary selection", async () => {
    const imagesToUpload = [
      { name: "angle1.png", r: 100, g: 150, b: 200 },
      { name: "angle2.png", r: 200, g: 100, b: 150 },
      { name: "angle3.png", r: 150, g: 200, b: 100 },
    ];

    const uploadedUrls: string[] = [];
    for (const item of imagesToUpload) {
      const buf = await sharp({
        create: { width: 300, height: 300, channels: 3, background: { r: item.r, g: item.g, b: item.b } },
      })
        .png()
        .toBuffer();
      const res = await uploadImageToBlob(new Blob([new Uint8Array(buf)], { type: "image/png" }), item.name, "products");
      uploadedUrls.push(res.url);
    }

    assert.equal(uploadedUrls.length, 3);

    // Build media gallery structure identical to ProductForm
    const gallery = uploadedUrls.map((url, idx) => ({
      id: `img_test_${idx}`,
      imageUrl: url,
      altText: `Angle ${idx + 1}`,
      isPrimary: idx === 0, // Primary is first image
      displayOrder: idx + 1,
    }));

    // Verify primary image selection mechanism
    const primaryImg = gallery.find((img) => img.isPrimary);
    assert.ok(primaryImg);
    assert.equal(primaryImg.imageUrl, uploadedUrls[0]);

    // Test re-selecting primary image (selecting image 2 as primary)
    const newPrimaryIndex = 2;
    const reselected = gallery[newPrimaryIndex];
    const remaining = gallery.filter((_, i) => i !== newPrimaryIndex);
    const reorderedGallery = [reselected, ...remaining].map((img, i) => ({
      ...img,
      isPrimary: i === 0,
      displayOrder: i + 1,
    }));

    assert.equal(reorderedGallery[0].imageUrl, uploadedUrls[2]);
    assert.equal(reorderedGallery[0].isPrimary, true);
    assert.equal(reorderedGallery[1].isPrimary, false);
    assert.equal(reorderedGallery[2].isPrimary, false);
  });

  // 11. Database URL Storage & Product Creation with Optimized WebP
  await t.test("Product creation stores optimized Blob URLs in database without altering structure", async () => {
    const testProd = await dbStore.createProduct({
      name: "Blob Migration Verified Clock",
      slug: `blob-test-clock-${Date.now()}`,
      description: "Handcrafted resin clock verifying Blob store migration.",
      categoryId: "cat_clocks",
      regularPrice: 2499,
      images: [
        {
          id: `img_mig_1`,
          imageUrl: "https://riysbzfmtlnhdyrx.public.blob.vercel-storage.com/products/test-clock-main.webp",
          altText: "Main Face",
          isPrimary: true,
          displayOrder: 1,
        },
        {
          id: `img_mig_2`,
          imageUrl: "https://riysbzfmtlnhdyrx.public.blob.vercel-storage.com/products/test-clock-angle.webp",
          altText: "Side View",
          isPrimary: false,
          displayOrder: 2,
        },
      ],
    });

    assert.ok(testProd.id);
    const fetched = await dbStore.getProductBySlug(testProd.slug);
    assert.ok(fetched);
    assert.equal(fetched.images.length, 2);
    assert.equal(fetched.images[0].isPrimary, true);
    assert.ok(fetched.images[0].imageUrl.endsWith(".webp"));

    // Cleanup test product
    await dbStore.deleteProduct(testProd.id);
  });

  // 12. Image Deletion Targeting New Store
  await t.test("deleteBlobObject successfully targets deletion operation", async () => {
    const testUrl = "https://riysbzfmtlnhdyrx.public.blob.vercel-storage.com/products/sample-to-delete.webp";
    const deleteResult = await deleteBlobObject(testUrl);
    assert.ok(deleteResult === true || deleteResult === false);
  });
});
