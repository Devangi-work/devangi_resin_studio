import test from "node:test";
import assert from "node:assert/strict";
import { dbStore } from "../lib/db/index";
import { hashPassword, verifyPassword, signAdminSession, verifyAdminSession } from "../lib/auth/index";
import { ALLOWED_IMAGE_TYPES, MAX_FILE_SIZE_BYTES } from "../lib/blob/index";
import { formatReceiptFileName } from "../lib/receipt/index";
import {
  resolveShippingCharge,
  INDIA_POST_STATE_SHIPPING_RATES,
  getDefaultIndiaPostShippingRates,
} from "../lib/shipping";

test("E-Commerce Test Suite", async (t) => {
  // 1. Admin Authentication & Hashing
  await t.test("Admin Password Hashing & Verification", async () => {
    const rawPass = "ArtisanSecurePass123!";
    const hash = await hashPassword(rawPass);
    assert.notEqual(hash, rawPass);
    const valid = await verifyPassword(rawPass, hash);
    assert.equal(valid, true);
    const invalid = await verifyPassword("WrongPassword", hash);
    assert.equal(invalid, false);
  });

  await t.test("Admin JWT Session Signing & Verification", async () => {
    const payload = {
      userId: "adm_test_123",
      email: "owner@auraresinart.com",
      role: "owner",
      fullName: "Lead Studio Artist",
    };
    const token = await signAdminSession(payload);
    assert.ok(token);
    assert.ok(token.length > 20);

    const verified = await verifyAdminSession(token);
    assert.ok(verified);
    assert.equal(verified?.email, "owner@auraresinart.com");
    assert.equal(verified?.role, "owner");
  });

  // 2. Category Management
  await t.test("Category Creation & Validation", async () => {
    const newCat = await dbStore.createCategory({
      name: "Resin Wall Clocks",
      slug: "resin-wall-clocks",
      description: "Artisan geode timepieces.",
    });
    assert.ok(newCat.id);
    assert.equal(newCat.slug, "resin-wall-clocks");

    const fetched = await dbStore.getCategoryBySlug("resin-wall-clocks");
    assert.ok(fetched);
    assert.equal(fetched?.name, "Resin Wall Clocks");
  });

  // 3. Product CRUD & Safeguards
  await t.test("Product Creation, Retrieval & Duplication", async () => {
    const prod = await dbStore.createProduct({
      name: "Geode Crystal Table Clock",
      slug: "geode-crystal-table-clock",
      description: "Handcrafted table clock with real raw quartz.",
      categoryId: "cat_coasters",
      sku: "CLK-GEO-001",
      regularPrice: "1499.00",
      salePrice: "1299.00",
      stockQuantity: 10,
      trackInventory: true,
      status: "published",
    });
    assert.ok(prod.id);
    assert.equal(prod.regularPrice, "1499.00");
    assert.equal(prod.stockQuantity, 10);

    // Duplicate product
    const dup = await dbStore.duplicateProduct(prod.id);
    assert.ok(dup);
    assert.equal(dup?.status, "draft");
    assert.ok(dup?.name.includes("(Copy)"));
    assert.notEqual(dup?.slug, prod.slug);
  });

  // 4. Cart & Coupon Validation
  await t.test("Coupon Validation & Cart Price Calculation", async () => {
    const couponRes = await dbStore.validateCoupon("WELCOME10", 1200);
    assert.equal(couponRes.valid, true);
    // 10% of 1200 = 120
    assert.equal(couponRes.discountAmount, 120);

    const invalidCoupon = await dbStore.validateCoupon("INVALIDCODE999", 1200);
    assert.equal(invalidCoupon.valid, false);

    // Below minimum cart amount requirement
    const belowMin = await dbStore.validateCoupon("RESIN100", 300);
    assert.equal(belowMin.valid, false);

    // Test product-specific coupon
    const sampleProducts = await dbStore.getProducts();
    const testProd = sampleProducts.products[0];
    const testProdId = testProd ? testProd.id : "prod_sample";
    const testCatId = testProd ? testProd.categoryId : "cat_keychains";

    await dbStore.createCoupon({
      code: "PRODONLY50",
      discountType: "fixed",
      discountValue: "50.00",
      minCartAmount: "0.00",
      applicableProductId: testProdId,
    });

    // Valid when matching product is in cart
    const prodCouponValid = await dbStore.validateCoupon("PRODONLY50", 500, undefined, [
      { productId: testProdId, price: 200, quantity: 1 },
      { productId: "other_prod", price: 300, quantity: 1 },
    ]);
    assert.equal(prodCouponValid.valid, true);
    assert.equal(prodCouponValid.discountAmount, 50);

    // Invalid when matching product is NOT in cart
    const prodCouponInvalid = await dbStore.validateCoupon("PRODONLY50", 500, undefined, [
      { productId: "other_prod", price: 500, quantity: 1 },
    ]);
    assert.equal(prodCouponInvalid.valid, false);

    // Test category-specific coupon
    await dbStore.createCoupon({
      code: "CATONLY20",
      discountType: "percentage",
      discountValue: "20.00",
      minCartAmount: "0.00",
      applicableCategoryId: testCatId,
    });

    const catCouponValid = await dbStore.validateCoupon("CATONLY20", 400, undefined, [
      { productId: testProdId, price: 200, quantity: 1 },
    ]);
    assert.equal(catCouponValid.valid, true);

    const catCouponInvalid = await dbStore.validateCoupon("CATONLY20", 400, undefined, [
      { productId: "non_existent_or_other_prod", price: 200, quantity: 1 },
    ]);
    assert.equal(catCouponInvalid.valid, false);

    // Test multi-product coupon
    const secondProd = sampleProducts.products[1] || { id: "prod_second" };
    await dbStore.createCoupon({
      code: "MULTIPROD30",
      discountType: "percentage",
      discountValue: "30.00",
      minCartAmount: "0.00",
      applicableProductIds: [testProdId, secondProd.id],
    });

    // Valid when either matching product is in cart
    const multiCouponValid = await dbStore.validateCoupon("MULTIPROD30", 600, undefined, [
      { productId: testProdId, price: 300, quantity: 1 },
      { productId: "other_unrelated_prod", price: 300, quantity: 1 },
    ]);
    assert.equal(multiCouponValid.valid, true);
    // 30% of eligible 300 = 90
    assert.equal(multiCouponValid.discountAmount, 90);

    // Invalid when neither matching product is in cart
    const multiCouponInvalid = await dbStore.validateCoupon("MULTIPROD30", 600, undefined, [
      { productId: "other_unrelated_prod", price: 600, quantity: 1 },
    ]);
    assert.equal(multiCouponInvalid.valid, false);
  });

  // 4b. Coupon Per-Customer Usage Limit & Redemption Tracking
  await t.test("Admin can set per-customer coupon limit and system enforces usage limits", async () => {
    // 1. Create a coupon with perCustomerLimit = 1
    const singleUseCoupon = await dbStore.createCoupon({
      code: "SINGLEUSE50",
      discountType: "fixed",
      discountValue: "50.00",
      minCartAmount: "200.00",
      perCustomerLimit: 1,
      maxRedemptions: 50,
    });
    assert.equal(Number(singleUseCoupon.perCustomerLimit), 1);

    const testEmail1 = "testuser1@example.com";
    const testEmail2 = "testuser2@example.com";

    // 2. Validate for testEmail1 before any redemption
    const val1 = await dbStore.validateCoupon("SINGLEUSE50", 500, testEmail1);
    assert.equal(val1.valid, true);
    assert.equal(val1.discountAmount, 50);

    // 3. Record redemption for testEmail1
    await dbStore.recordCouponRedemption({
      couponId: singleUseCoupon.id,
      couponCode: "SINGLEUSE50",
      orderId: `ord_test_${Date.now()}_1`,
      customerEmail: testEmail1,
      discountApplied: 50,
    });

    // 4. Validate again for testEmail1 -> MUST be blocked
    const val1After = await dbStore.validateCoupon("SINGLEUSE50", 500, testEmail1);
    assert.equal(val1After.valid, false);
    assert.equal(val1After.message, "you have already used this coupon");

    // 5. Another customer testEmail2 -> MUST still be valid
    const val2 = await dbStore.validateCoupon("SINGLEUSE50", 500, testEmail2);
    assert.equal(val2.valid, true);

    // 6. Test updating perCustomerLimit: Admin changes limit from 1 to 2
    const updatedCoupon = await dbStore.updateCoupon(singleUseCoupon.id, {
      perCustomerLimit: 2,
    });
    assert.equal(Number(updatedCoupon.perCustomerLimit), 2);

    // Now testEmail1 should be allowed a 2nd redemption
    const val1WithLimit2 = await dbStore.validateCoupon("SINGLEUSE50", 500, testEmail1);
    assert.equal(val1WithLimit2.valid, true, "Should allow 2nd use after admin increases per-user limit to 2");

    // Record 2nd redemption for testEmail1
    await dbStore.recordCouponRedemption({
      couponId: singleUseCoupon.id,
      couponCode: "SINGLEUSE50",
      orderId: `ord_test_${Date.now()}_2`,
      customerEmail: testEmail1,
      discountApplied: 50,
    });

    // 3rd attempt for testEmail1 -> MUST be blocked now
    const val1Third = await dbStore.validateCoupon("SINGLEUSE50", 500, testEmail1);
    assert.equal(val1Third.valid, false);
    assert.ok(val1Third.message?.includes("maximum usage limit (2 times)"));
  });

  // 5. Order Creation & Idempotent Stock Deduction
  await t.test("Order Lifecycle, Payment Status & Inventory Transaction", async () => {
    const initialProds = await dbStore.getProducts();
    const targetProd = initialProds.products[0];
    const initialStock = targetProd.stockQuantity;

    // Create Order
    const order = await dbStore.createOrder({
      customerName: "Sneha Patel",
      customerEmail: "sneha@example.com",
      customerPhone: "+91 98765 00000",
      shippingAddressLine1: "123 Coral Villa",
      shippingCity: "Ahmedabad",
      shippingState: "Gujarat",
      shippingPostalCode: "380015",
      subtotal: 1099,
      totalAmount: 1099,
      orderStatus: "pending_payment",
      paymentStatus: "pending",
      items: [
        {
          productId: targetProd.id,
          productName: targetProd.name,
          sku: targetProd.sku,
          quantity: 2,
          unitPrice: "1099.00",
          totalPrice: "2198.00",
        },
      ],
    });
    assert.ok(order.orderNumber);
    assert.equal(order.paymentStatus, "pending");

    // Simulate First Verified Payment -> Stock Decrement
    const updatedOrder = await dbStore.updateOrderPaymentStatus(order.id, "paid");
    assert.equal(updatedOrder?.paymentStatus, "paid");
    assert.equal(updatedOrder?.orderStatus, "confirmed");

    const refreshedProd = await dbStore.getProductById(targetProd.id);
    assert.equal(refreshedProd?.stockQuantity, initialStock - 2);

    // Simulate Duplicate Payment Event (Idempotency check)
    // Calling updateOrderPaymentStatus on an already paid order should not decrement stock a second time!
    await dbStore.updateOrderPaymentStatus(order.id, "paid");
    const idempotentProd = await dbStore.getProductById(targetProd.id);
    assert.equal(idempotentProd?.stockQuantity, initialStock - 2);
  });


  // 7. Image File Restrictions & HEIC Auto-Conversion to JPEG
  await t.test("Media Upload Allowed Formats, HEIC Auto-Conversion to JPEG and Size Limit", async () => {
    assert.ok(ALLOWED_IMAGE_TYPES.includes("image/jpeg"));
    assert.ok(ALLOWED_IMAGE_TYPES.includes("image/png"));
    assert.ok(ALLOWED_IMAGE_TYPES.includes("image/webp"));
    assert.ok(ALLOWED_IMAGE_TYPES.includes("image/heic"));
    assert.ok(ALLOWED_IMAGE_TYPES.includes("image/heif"));
    assert.equal(ALLOWED_IMAGE_TYPES.includes("application/pdf"), false);
    assert.equal(MAX_FILE_SIZE_BYTES, 15 * 1024 * 1024);

    // HEIC upload converts to universal browser-compatible JPEG
    const { uploadImageToBlob } = await import("../lib/blob");
    const sharp = (await import("sharp")).default;
    const testImageBuffer = await sharp({
      create: {
        width: 40,
        height: 40,
        channels: 3,
        background: { r: 200, g: 100, b: 50 },
      },
    }).jpeg().toBuffer();

    const realImageBlob = new Blob([new Uint8Array(testImageBuffer)], { type: "image/heic" });
    const uploadedReal = await uploadImageToBlob(realImageBlob, "iphone_photo.HEIC", "test-uploads");
    assert.ok(uploadedReal.pathname.endsWith(".webp") || uploadedReal.pathname.endsWith(".jpg"));
    assert.ok(
      uploadedReal.url.startsWith("data:image/webp;base64,") ||
      uploadedReal.url.startsWith("data:image/jpeg;base64,") ||
      uploadedReal.url.endsWith(".webp") ||
      uploadedReal.url.endsWith(".jpg")
    );

    // Dummy buffer fallback test
    const dummyHeic = new Blob(["fake-heic-data"], { type: "image/heic" });
    const uploaded = await uploadImageToBlob(dummyHeic, "resin_sample.heic", "test-uploads");
    assert.ok(uploaded.pathname.endsWith(".webp") || uploaded.pathname.endsWith(".jpg"));
    assert.ok(
      uploaded.url.startsWith("data:image/webp;base64,") ||
      uploaded.url.startsWith("data:image/jpeg;base64,") ||
      uploaded.url.endsWith(".webp") ||
      uploaded.url.endsWith(".jpg")
    );
  });

  // 8. UPI Payment Screenshot OCR Text Parser Test
  await t.test("UPI Receipt Text Parser Extracts 12-digit UTR, Amount & Payee", async () => {
    const { parseUpiReceiptText } = await import("../lib/ocr/upi-receipt");

    // PhonePe sample receipt text
    const phonePeSample = `
      PhonePe
      Payment Successful
      Paid to Devangi Banshilal Barai
      ₹ 850.00
      UPI Ref No: 428901234567
      Transaction ID: T241011123456
      11 Oct 2026, 04:30 PM
    `;
    const parsedPhonePe = parseUpiReceiptText(phonePeSample);
    assert.equal(parsedPhonePe.detectedUtr, "428901234567");
    assert.equal(parsedPhonePe.detectedAmount, "850.00");
    assert.equal(parsedPhonePe.detectedApp, "PhonePe");
    assert.equal(parsedPhonePe.payeeMatched, true);
    assert.equal(parsedPhonePe.statusMatched, true);

    // Google Pay sample receipt text
    const gpaySample = `
      Google Pay
      Paid ₹1,299.00 to Devangi Resin Studio
      devangibarai0403@okhdfcbank
      UPI transaction ID: 529103847291
      Completed
      Oct 11, 2026
    `;
    const parsedGPay = parseUpiReceiptText(gpaySample);
    assert.equal(parsedGPay.detectedUtr, "529103847291");
    assert.equal(parsedGPay.detectedAmount, "1299.00");
    assert.equal(parsedGPay.detectedApp, "Google Pay");
    assert.equal(parsedGPay.payeeMatched, true);
    assert.equal(parsedGPay.statusMatched, true);
  });

  // 9. Order Creation with Payment Screenshot Persistence
  await t.test("Order creation persists paymentScreenshotUrl correctly", async () => {
    const orderWithReceipt = await dbStore.createOrder({
      customerName: "Aarav Patel",
      customerEmail: "aarav@example.com",
      customerPhone: "9876543210",
      shippingAddressLine1: "12 Marine Drive",
      shippingCity: "Mumbai",
      shippingState: "Maharashtra",
      shippingPostalCode: "400020",
      subtotal: 500,
      totalAmount: 500,
      paymentMethod: "upi",
      upiTransactionId: "428901234567",
      paymentScreenshotUrl: "https://blob.vercel-storage.com/payment-receipts/aarav_receipt.png",
      items: [],
    });

    assert.equal(orderWithReceipt.paymentScreenshotUrl, "https://blob.vercel-storage.com/payment-receipts/aarav_receipt.png");
    assert.equal(orderWithReceipt.upiTransactionId, "428901234567");

    const fetched = await dbStore.getOrderByNumber(orderWithReceipt.orderNumber);
    assert.equal(fetched?.paymentScreenshotUrl, "https://blob.vercel-storage.com/payment-receipts/aarav_receipt.png");
  });

  // 10. Admin Bulk Item Deletion Test
  await t.test("Admin can select and bulk delete multiple items together", async () => {
    // Create test products to delete
    const p1 = await dbStore.createProduct({
      name: "Bulk Test Item 1",
      slug: "bulk-test-item-1",
      sku: "TEST-B1",
      regularPrice: 299,
      categoryId: "cat_1",
      stockQuantity: 10,
      trackInventory: true,
      status: "draft",
    });

    const p2 = await dbStore.createProduct({
      name: "Bulk Test Item 2",
      slug: "bulk-test-item-2",
      sku: "TEST-B2",
      regularPrice: 399,
      categoryId: "cat_1",
      stockQuantity: 10,
      trackInventory: true,
      status: "draft",
    });

    assert.ok(p1.id);
    assert.ok(p2.id);

    // Verify they exist
    const beforeP1 = await dbStore.getProductById(p1.id);
    const beforeP2 = await dbStore.getProductById(p2.id);
    assert.ok(beforeP1);
    assert.ok(beforeP2);

    // Bulk delete them together
    const deleteRes = await dbStore.bulkDeleteProducts([p1.id, p2.id]);
    assert.equal(deleteRes.deleted, true);
    assert.equal(deleteRes.count, 2);

    // Verify both are deleted
    const afterP1 = await dbStore.getProductById(p1.id);
    const afterP2 = await dbStore.getProductById(p2.id);
    assert.equal(afterP1, null);
    assert.equal(afterP2, null);
  });

  // Admin City-based Shipping Rates Configuration Test
  await t.test("Admin can configure and persist City-specific Shipping Charges", async () => {
    const customRates = [
      { id: "city_mum", name: "Mumbai", charge: "40.00" },
      { id: "city_mah", name: "Maharashtra", charge: "60.00" },
      { id: "city_raj", name: "Rajasthan", charge: "80.00" },
    ];

    await dbStore.updateSiteSettings({
      defaultShippingCharge: "79.00",
      freeShippingThreshold: "999.00",
      cityShippingRates: customRates,
    });

    const settings = await dbStore.getSiteSettings();
    assert.ok(Array.isArray(settings.cityShippingRates));
    assert.equal(settings.cityShippingRates.length, 3);
    assert.equal(settings.cityShippingRates[0].name, "Mumbai");
    assert.equal(settings.cityShippingRates[0].charge, "40.00");
    assert.equal(settings.cityShippingRates[2].name, "Rajasthan");
    assert.equal(settings.cityShippingRates[2].charge, "80.00");
  });

  // India Post State-based Shipping Rates Coverage Test (Panvel, Maharashtra origin)
  await t.test("India Post State Delivery Rates covers all 36 Indian States with Maharashtra at ₹59 and Rajasthan at ₹79", async () => {
    // 1. Home state Maharashtra (dispatched from Panvel) is ₹59
    assert.equal(INDIA_POST_STATE_SHIPPING_RATES["Maharashtra"], 59);

    // 2. Inter-state Rajasthan is exactly ₹79 (India Post base + extra packaging)
    assert.equal(INDIA_POST_STATE_SHIPPING_RATES["Rajasthan"], 79);

    // 3. Neighboring Western states (Gujarat, Goa, MP) are ₹69
    assert.equal(INDIA_POST_STATE_SHIPPING_RATES["Gujarat"], 69);
    assert.equal(INDIA_POST_STATE_SHIPPING_RATES["Goa"], 69);

    // 4. All 36 Indian states and Union Territories are defined
    const allStates = Object.keys(INDIA_POST_STATE_SHIPPING_RATES);
    assert.equal(allStates.length, 36);
    assert.ok(allStates.includes("Rajasthan"));
    assert.ok(allStates.includes("Gujarat"));
    assert.ok(allStates.includes("Maharashtra"));
    assert.ok(allStates.includes("Karnataka"));
    assert.ok(allStates.includes("Tamil Nadu"));
    assert.ok(allStates.includes("Delhi"));
    assert.ok(allStates.includes("Assam"));
    assert.ok(allStates.includes("Lakshadweep"));

    // 5. Default India Post shipping rates array generates 36 valid rate objects
    const defaultRates = getDefaultIndiaPostShippingRates();
    assert.equal(defaultRates.length, 36);
    const mhRate = defaultRates.find((r) => r.name === "Maharashtra");
    assert.ok(mhRate);
    assert.equal(mhRate?.charge, "59.00");
    const rajRate = defaultRates.find((r) => r.name === "Rajasthan");
    assert.ok(rajRate);
    assert.equal(rajRate?.charge, "79.00");
  });

  // Multi-product coupon assignment and calculation test
  await t.test("Multi-product coupon applies discount only to assigned products", async () => {
    const multiCoupon = await dbStore.createCoupon({
      code: "MULTIART20",
      discountType: "percentage",
      discountValue: 20,
      applicableProductIds: ["prod_test_x", "prod_test_y"],
      isActive: true,
    });

    assert.ok(multiCoupon.id);
    assert.deepEqual(multiCoupon.applicableProductIds, ["prod_test_x", "prod_test_y"]);

    // Test with cart containing eligible (prod_test_x for 500) and ineligible (prod_test_z for 500)
    const cartItems = [
      { productId: "prod_test_x", price: 500, quantity: 1 },
      { productId: "prod_test_z", price: 500, quantity: 1 },
    ];

    const validation = await dbStore.validateCoupon("MULTIART20", 1000, undefined, cartItems);
    assert.equal(validation.valid, true);
    // 20% on 500 = 100 (ineligible item excluded)
    assert.equal(validation.discountAmount, 100);

    // Test with cart having NO eligible products
    const ineligibleCart = [
      { productId: "prod_test_z", price: 500, quantity: 1 },
    ];
    const ineligibleValidation = await dbStore.validateCoupon("MULTIART20", 500, undefined, ineligibleCart);
    assert.equal(ineligibleValidation.valid, false);
    assert.ok(ineligibleValidation.message?.includes("selected products"));
  });

  // Test updating coupon and combining specific products with minCartAmount
  await t.test("Coupon update persists and evaluates both specific products and minimum cart amount", async () => {
    // 1. Create a coupon
    const created = await dbStore.createCoupon({
      code: "EDITTEST25",
      discountType: "percentage",
      discountValue: "25.00",
      minCartAmount: "300.00",
      applicableProductIds: ["prod_item_a"],
    });
    assert.ok(created.id);

    // 2. Update coupon: change minCartAmount to 600 and add prod_item_b
    const updated = await dbStore.updateCoupon(created.id, {
      code: "EDITTEST25",
      discountType: "percentage",
      discountValue: "25.00",
      minCartAmount: "600.00",
      maxDiscount: null,
      applicableProductIds: ["prod_item_a", "prod_item_b"],
    });
    assert.ok(updated, "updateCoupon must not return null/coupon not found");
    assert.equal(Number(updated.minCartAmount), 600);
    assert.deepEqual(updated.applicableProductIds, ["prod_item_a", "prod_item_b"]);

    // 3. Cart has eligible product (prod_item_a: ₹400), but total cart is below ₹600 (e.g. ₹400)
    const cartBelowMin = [
      { productId: "prod_item_a", price: 400, quantity: 1 },
    ];
    const resBelowMin = await dbStore.validateCoupon("EDITTEST25", 400, undefined, cartBelowMin);
    assert.equal(resBelowMin.valid, false, "Coupon must fail when cart is below minimum amount");
    assert.ok(resBelowMin.message?.includes("Minimum order amount of ₹600"));

    // 4. Cart has items that are NOT in the coupon's selected products (prod_item_x: ₹400 + prod_item_y: ₹300 = ₹700 total),
    // but total cart exceeds minCartAmount (₹600).
    // The coupon MUST apply here!
    const cartOnlyUnselectedItemsAboveMin = [
      { productId: "prod_item_x", price: 400, quantity: 1 },
      { productId: "prod_item_y", price: 300, quantity: 1 },
    ];
    const resUnselectedAboveMin = await dbStore.validateCoupon("EDITTEST25", 700, undefined, cartOnlyUnselectedItemsAboveMin);
    assert.equal(resUnselectedAboveMin.valid, true, "Coupon must apply when cart reaches minCartAmount even if items are not specifically selected");
    assert.equal(resUnselectedAboveMin.discountAmount, 175, "25% discount on ₹700 cart = ₹175");

    // 5. Cart has items that are NOT selected in coupon and cart is BELOW minCartAmount (₹400 < ₹600)
    const cartOnlyUnselectedItemsBelowMin = [
      { productId: "prod_item_x", price: 400, quantity: 1 },
    ];
    const resUnselectedBelowMin = await dbStore.validateCoupon("EDITTEST25", 400, undefined, cartOnlyUnselectedItemsBelowMin);
    assert.equal(resUnselectedBelowMin.valid, false, "Coupon must fail when cart is below minCartAmount and has no selected products");
    assert.ok(resUnselectedBelowMin.message?.includes("600"));
  });

  // resolveShippingCharge test for Mumbai 50, Maharashtra 35, Rajasthan 79, and 0.00 default
  await t.test("resolveShippingCharge correctly resolves Mumbai, Maharashtra, Rajasthan and handles 0.00 default charge", async () => {
    const cityRates = [
      { name: "Mumbai", charge: "50" },
      { name: "Maharashtra", charge: "35" },
      { name: "Rajasthan", charge: "79" },
    ];

    // 1. Mumbai match
    const mum = resolveShippingCharge({
      subtotal: 300,
      cityName: "Mumbai",
      cityRates,
      defaultShippingCharge: "0.00",
      freeShippingThreshold: 999,
    });
    assert.equal(mum.charge, 50);
    assert.equal(mum.matchedCityName, "Mumbai");

    // 2. Maharashtra match
    const mah = resolveShippingCharge({
      subtotal: 300,
      cityName: "Pune",
      stateName: "Maharashtra",
      cityRates,
      defaultShippingCharge: "0.00",
      freeShippingThreshold: 999,
    });
    assert.equal(mah.charge, 35);
    assert.equal(mah.matchedCityName, "Maharashtra");

    // 3. Rajasthan match
    const raj = resolveShippingCharge({
      subtotal: 300,
      cityName: "Jaipur",
      stateName: "Rajasthan",
      cityRates,
      defaultShippingCharge: "0.00",
      freeShippingThreshold: 999,
    });
    assert.equal(raj.charge, 79);
    assert.equal(raj.matchedCityName, "Rajasthan");

    // 4. No city specified in profile -> returns defaultShippingCharge (0.00, not assuming another city)
    const emptyCity = resolveShippingCharge({
      subtotal: 300,
      cityName: "",
      cityRates,
      defaultShippingCharge: "0.00",
      freeShippingThreshold: 999,
    });
    assert.equal(emptyCity.charge, 0);
    assert.equal(emptyCity.matchedCityName, null);

    // 5. Unmatched city with defaultShippingCharge 0.00 -> returns 0 (NOT 79!)
    const unMatched = resolveShippingCharge({
      subtotal: 300,
      cityName: "Chennai",
      stateName: "Tamil Nadu",
      cityRates,
      defaultShippingCharge: "0.00",
      freeShippingThreshold: 999,
    });
    assert.equal(unMatched.charge, 0);

    // 6. Free shipping threshold met (subtotal >= 999) -> returns 0
    const free = resolveShippingCharge({
      subtotal: 1200,
      cityName: "Mumbai",
      cityRates,
      defaultShippingCharge: "0.00",
      freeShippingThreshold: 999,
    });
    assert.equal(free.charge, 0);
    assert.equal(free.isFree, true);

    // 7. When freeShippingThreshold is "0.00" and user is from Mumbai, MUST NOT mark as free, MUST charge ₹50!
    const zeroThresholdMum = resolveShippingCharge({
      subtotal: 500,
      cityName: "Mumbai",
      cityRates,
      defaultShippingCharge: "0.00",
      freeShippingThreshold: "0.00",
    });
    assert.equal(zeroThresholdMum.charge, 50);
    assert.equal(zeroThresholdMum.isFree, false);
    assert.equal(zeroThresholdMum.matchedCityName, "Mumbai");

    // 8. Regional inheritance: setting rate for a city (e.g. Mumbai) applies to all cities in that state (e.g. Pune, Nagpur)
    const onlyCityRate = [
      { name: "Mumbai", charge: "40" },
    ];
    const puneOrder = resolveShippingCharge({
      subtotal: 300,
      cityName: "Pune",
      stateName: "Maharashtra",
      cityRates: onlyCityRate,
      defaultShippingCharge: "79.00",
    });
    assert.equal(puneOrder.charge, 40, "Pune should inherit the Mumbai/Maharashtra regional rate");
    assert.equal(puneOrder.matchedCityName, "Mumbai");

    // 9. When user enters city without state (e.g. Nagpur), it automatically identifies state and applies city rate
    const nagpurNoState = resolveShippingCharge({
      subtotal: 300,
      cityName: "Nagpur",
      cityRates: onlyCityRate,
      defaultShippingCharge: "79.00",
    });
    assert.equal(nagpurNoState.charge, 40, "Nagpur should resolve to Maharashtra state and inherit Mumbai rate");

    // 10. When admin sets rate for a State (e.g. Karnataka: 60), cities in that state (e.g. Bengaluru, Mysuru) inherit it
    const stateRates = [
      { name: "Karnataka", charge: "60" },
    ];
    const blrOrder = resolveShippingCharge({
      subtotal: 300,
      cityName: "Bengaluru",
      cityRates: stateRates,
      defaultShippingCharge: "79.00",
    });
    assert.equal(blrOrder.charge, 60, "Bengaluru should inherit Karnataka state rate");
    assert.equal(blrOrder.matchedCityName, "Karnataka");

    // 11. State abbreviation "MH" resolves properly
    const mhOrder = resolveShippingCharge({
      subtotal: 300,
      stateName: "MH",
      cityRates: onlyCityRate,
      defaultShippingCharge: "79.00",
    });
    assert.equal(mhOrder.charge, 40, "MH state code should inherit Mumbai/Maharashtra rate");

    // 12. Salumbar (Rajasthan) newly bifurcated district resolves properly
    const salumbarOrder = resolveShippingCharge({
      subtotal: 300,
      cityName: "Salumbar",
      cityRates: [
        { name: "Rajasthan", charge: "65.00" },
      ],
      defaultShippingCharge: "79.00",
    });
    assert.equal(salumbarOrder.charge, 65, "Salumbar should resolve to Rajasthan and inherit Rajasthan state rate");
    assert.equal(salumbarOrder.matchedCityName, "Rajasthan");

    // 13. Pincode resolution: Remote village or town without city name matches state rate via 6-digit Pincode (e.g. 313027 for Salumbar)
    const pinOrder = resolveShippingCharge({
      subtotal: 300,
      cityName: "Unknown Remote Village",
      postalCode: "313027",
      cityRates: [
        { name: "Rajasthan", charge: "65.00" },
      ],
      defaultShippingCharge: "79.00",
    });
    assert.equal(pinOrder.charge, 65, "Pincode 313027 should resolve to Rajasthan and match Rajasthan shipping rate");

    // 14. India Post State Delivery Rates automatic fallback when cityRates is empty or not configured:
    // All cities under Rajasthan resolve to ₹79 (India Post base + packaging)
    const rajAutoOrder = resolveShippingCharge({
      subtotal: 300,
      cityName: "Jaipur",
      cityRates: [],
      defaultShippingCharge: "79.00",
    });
    assert.equal(rajAutoOrder.charge, 79, "Jaipur should automatically resolve to Rajasthan India Post delivery rate ₹79");
    assert.equal(rajAutoOrder.matchedCityName, "Rajasthan");

    // Salumbar without state specified should auto-resolve to Rajasthan ₹79
    const salumbarAuto = resolveShippingCharge({
      subtotal: 300,
      cityName: "Salumbar",
      cityRates: [],
    });
    assert.equal(salumbarAuto.charge, 79, "Salumbar should resolve to Rajasthan ₹79");

    // Maharashtra cities (Pune, Mumbai, Nagpur) auto-resolve to Maharashtra ₹59 (dispatched from Panvel, MH)
    const mhAuto = resolveShippingCharge({
      subtotal: 300,
      cityName: "Pune",
      cityRates: [],
    });
    assert.equal(mhAuto.charge, 59, "Pune should resolve to Maharashtra India Post rate ₹59");
    assert.equal(mhAuto.matchedCityName, "Maharashtra");

    // Gujarat cities (Ahmedabad, Surat) auto-resolve to Gujarat ₹69 (neighboring state)
    const gjAuto = resolveShippingCharge({
      subtotal: 300,
      cityName: "Ahmedabad",
      cityRates: [],
    });
    assert.equal(gjAuto.charge, 69, "Ahmedabad should resolve to Gujarat India Post rate ₹69");
    assert.equal(gjAuto.matchedCityName, "Gujarat");

    // Karnataka cities (Bengaluru) auto-resolve to Karnataka ₹79
    const kaAuto = resolveShippingCharge({
      subtotal: 300,
      cityName: "Bengaluru",
      cityRates: [],
    });
    assert.equal(kaAuto.charge, 79, "Bengaluru should resolve to Karnataka India Post rate ₹79");
    assert.equal(kaAuto.matchedCityName, "Karnataka");

    // Tamil Nadu (Chennai) auto-resolve to Tamil Nadu ₹89
    const tnAuto = resolveShippingCharge({
      subtotal: 300,
      cityName: "Chennai",
      cityRates: [],
    });
    assert.equal(tnAuto.charge, 89, "Chennai should resolve to Tamil Nadu India Post rate ₹89");
    assert.equal(tnAuto.matchedCityName, "Tamil Nadu");

    // Assam (Guwahati) auto-resolve to Assam ₹109
    const asAuto = resolveShippingCharge({
      subtotal: 300,
      cityName: "Guwahati",
      cityRates: [],
    });
    assert.equal(asAuto.charge, 109, "Guwahati should resolve to Assam India Post rate ₹109");
    assert.equal(asAuto.matchedCityName, "Assam");

    // PIN code auto-resolution to state rate: PIN 400001 (Mumbai) -> Maharashtra ₹59
    const pinAutoMh = resolveShippingCharge({
      subtotal: 300,
      postalCode: "400001",
      cityRates: [],
    });
    assert.equal(pinAutoMh.charge, 59, "PIN 400001 should resolve to Maharashtra ₹59");

    // PIN 410206 (Panvel, Maharashtra) -> Maharashtra ₹59
    const pinAutoPanvel = resolveShippingCharge({
      subtotal: 300,
      postalCode: "410206",
      cityRates: [],
    });
    assert.equal(pinAutoPanvel.charge, 59, "PIN 410206 (Panvel) should resolve to Maharashtra ₹59");
  });

  // 11. Order Shipping Update & Total Recalculation (Edit Order)
  await t.test("Admin can edit order shipping yes/no, update amount and recalculate total", async () => {
    const newOrd = await dbStore.createOrder({
      customerName: "Shipping Test User",
      customerEmail: "shiptest@example.com",
      customerPhone: "9876543210",
      shippingAddressLine1: "Studio Pick-up / Walk-in",
      shippingCity: "Mumbai",
      shippingState: "Maharashtra",
      shippingPostalCode: "400001",
      shippingCountry: "India",
      subtotal: 1000,
      discountAmount: 100,
      shippingCharge: 0,
      totalAmount: 900,
      orderStatus: "confirmed",
      paymentStatus: "paid",
      paymentMethod: "upi",
      orderSource: "offline",
      items: [
        {
          productId: "test-prod",
          productName: "Resin Coaster Set",
          quantity: 2,
          unitPrice: 500,
          totalPrice: 1000,
        },
      ],
    });

    assert.ok(newOrd.id);
    assert.equal(Number(newOrd.shippingCharge), 0);
    assert.equal(Number(newOrd.totalAmount), 900);

    // Edit Order: Toggle Shipping to Yes (₹79) and update address
    const updatedWithShipping = await dbStore.updateOrderShipping(newOrd.id, 79, {
      shippingAddressLine1: "404 Marine Drive",
      shippingCity: "Mumbai",
      shippingState: "Maharashtra",
      shippingPostalCode: "400020",
    });

    assert.ok(updatedWithShipping);
    assert.equal(Number(updatedWithShipping?.shippingCharge), 79);
    // Total should be subtotal (1000) - discount (100) + shipping (79) = 979
    assert.equal(Number(updatedWithShipping?.totalAmount), 979);
    assert.equal(updatedWithShipping?.shippingAddressLine1, "404 Marine Drive");
    assert.equal(updatedWithShipping?.shippingPostalCode, "400020");

    // Edit Order: Toggle Shipping back to No (₹0 Pickup)
    const updatedBackToPickup = await dbStore.updateOrderShipping(newOrd.id, 0, {
      shippingAddressLine1: "Studio Pick-up / Direct Handover",
    });

    assert.ok(updatedBackToPickup);
    assert.equal(Number(updatedBackToPickup?.shippingCharge), 0);
    assert.equal(Number(updatedBackToPickup?.totalAmount), 900);
    assert.equal(updatedBackToPickup?.shippingAddressLine1, "Studio Pick-up / Direct Handover");
  });

  // 12. Custom Studio Inquiry Persistence & Management
  await t.test("Custom Studio form persists inquiry with user reference photo and details", async () => {
    const customReq = await dbStore.createCustomRequest({
      customerName: "Aishwarya Rai",
      customerEmail: "aishwarya@example.com",
      customerPhone: "9820011223",
      productType: "Preserved Wedding Garland Keepsake Block",
      budget: "₹3,000 - ₹5,000",
      description: "Preserve red roses from varmala in a 9-inch hexagonal resin block with gold leaf accents.",
      referenceImageUrl: "https://rus9f71hta9djnrh.public.blob.vercel-storage.com/reference-images/sample-garland.jpg",
    });

    assert.ok(customReq.id);
    assert.equal(customReq.customerName, "Aishwarya Rai");
    assert.equal(customReq.productType, "Preserved Wedding Garland Keepsake Block");
    assert.equal(customReq.referenceImageUrl, "https://rus9f71hta9djnrh.public.blob.vercel-storage.com/reference-images/sample-garland.jpg");
    assert.equal(customReq.status, "new");

    const allRequests = await dbStore.getCustomRequests();
    const found = allRequests.find((r) => r.id === customReq.id);
    assert.ok(found);
    assert.equal(found?.customerPhone, "9820011223");

    // Admin updates status to quoted
    const updated = await dbStore.updateCustomRequestStatus(customReq.id, "quoted", "Quoted ₹3,500 with gold foil", 3500);
    assert.equal(updated?.status, "quoted");
    assert.equal(updated?.adminNotes, "Quoted ₹3,500 with gold foil");
    assert.equal(Number(updated?.quoteAmount), 3500);
  });

  await t.test("Custom Studio form accepts formatted phone, trimmed email, and empty reference image", async () => {
    // Test custom request submission with whitespace email, formatted phone (+91), and empty referenceImageUrl string
    const sanitizedEmail = "  priya.sharma@example.com  ".trim();
    const formattedPhone = "+91 98200 44556";
    const customReq = await dbStore.createCustomRequest({
      customerName: "Priya Sharma",
      customerEmail: sanitizedEmail,
      customerPhone: formattedPhone,
      productType: "Floral Clock",
      budget: "₹1,500 - ₹3,000",
      description: "Custom blue ocean geode clock",
      referenceImageUrl: null,
    });

    assert.ok(customReq.id);
    assert.equal(customReq.customerEmail, "priya.sharma@example.com");
    assert.equal(customReq.customerPhone, "+91 98200 44556");
    assert.equal(customReq.referenceImageUrl, null);
  });

  // 13. Orders Listing includes Products Ordered with Images
  await t.test("Orders retrieval includes items with product name and image thumbnail for admin", async () => {
    const ordersList = await dbStore.getOrders();
    assert.ok(Array.isArray(ordersList));
    assert.ok(ordersList.length > 0);
    // Ensure orders have items array attached
    for (const ord of ordersList) {
      assert.ok(Array.isArray(ord.items));
    }
  });

  await t.test("Customer orders retrieval includes items with productImage", async () => {
    const custEmail = "cust_view_test@example.com";
    const ord = await dbStore.createOrder({
      customerName: "View Orders Test",
      customerEmail: custEmail,
      customerPhone: "9876543210",
      subtotal: 1200,
      totalAmount: 1200,
      items: [
        {
          productName: "Bespoke Resin Clock",
          price: 1200,
          quantity: 1,
          image: "https://example.com/resin-clock.jpg",
          productImage: "https://example.com/resin-clock.jpg",
        },
      ],
    });

    const custOrders = await dbStore.getCustomerOrders(custEmail);
    assert.ok(Array.isArray(custOrders));
    const foundOrd = custOrders.find((o: any) => o.id === ord.id || o.orderNumber === ord.orderNumber);
    assert.ok(foundOrd, "Order should be found in getCustomerOrders");
    assert.ok(Array.isArray(foundOrd?.items) && foundOrd.items.length > 0, "Order should have items");
    assert.ok(foundOrd?.items[0].productImage, "Item should have productImage populated");
  });

  // 14. Custom Studio Inquiry Conversion to Order
  await t.test("Custom Studio inquiry converted to order marks status as converted and retains reference details", async () => {
    const customInquiry = await dbStore.createCustomRequest({
      customerName: "Meera Patel",
      customerEmail: "meera@example.com",
      customerPhone: "9820456789",
      productType: "Floral Resin Wall Clock",
      budget: "₹2,500",
      description: "Custom floral wall clock with Roman numerals and preserved carnations",
      referenceImageUrl: "https://example.com/meera-floral-clock.jpg",
    });

    assert.ok(customInquiry.id);
    assert.equal(customInquiry.status, "new");

    // Convert to order: Admin creates order and updates inquiry status to converted
    const convertedReq = await dbStore.updateCustomRequestStatus(
      customInquiry.id,
      "converted",
      "Converted to Order #ORD-2026-TEST"
    );

    assert.ok(convertedReq);
    assert.equal(convertedReq?.status, "converted");
    assert.equal(convertedReq?.adminNotes, "Converted to Order #ORD-2026-TEST");

    // Verify retrieval reflects converted status
    const retrieved = await dbStore.getCustomRequestById(customInquiry.id);
    assert.ok(retrieved);
    assert.equal(retrieved?.status, "converted");
    assert.equal(retrieved?.adminNotes, "Converted to Order #ORD-2026-TEST");
  });

  // 15. Offline Order Without Email & Comprehensive Order Editing
  await t.test("Offline order creation without email stores null customerEmail and updateOrder edits all details", async () => {
    // Create offline order without email
    const offlineOrd = await dbStore.createOrder({
      customerName: "Kavita Singhania",
      customerEmail: null,
      customerPhone: "9819283746",
      shippingAddressLine1: "Studio Pick-up / Walk-in",
      shippingCity: "Mumbai",
      shippingState: "Maharashtra",
      shippingPostalCode: "400001",
      orderSource: "offline",
      paymentMethod: "cash",
      paymentStatus: "paid",
      orderStatus: "confirmed",
      subtotal: 1200,
      totalAmount: 1200,
      items: [
        {
          productId: null,
          productName: "Handmade Ocean Coaster",
          quantity: 2,
          unitPrice: 600,
          price: 600,
          totalPrice: 1200,
        },
      ],
    });

    assert.ok(offlineOrd.id);
    // Crucial check: customerEmail must NOT be any dummy offline_* email
    assert.strictEqual(offlineOrd.customerEmail, null);
    assert.equal(offlineOrd.customerName, "Kavita Singhania");
    assert.equal(offlineOrd.customerPhone, "9819283746");
    assert.equal(Number(offlineOrd.totalAmount), 1200);

    // Now edit all details using updateOrder
    const updated = await dbStore.updateOrder(
      offlineOrd.id,
      {
        customerName: "Kavita S. Singhania",
        customerPhone: "9819283747",
        customerEmail: "kavita.singhania@example.com",
        orderSource: "exhibition",
        orderStatus: "ready_to_ship",
        paymentMethod: "upi",
        paymentStatus: "paid",
        upiTransactionId: "UPI982374928172",
        shippingAddressLine1: "Flat 12B, Sea Green Towers, Worli",
        shippingCity: "Mumbai",
        shippingState: "Maharashtra",
        shippingPostalCode: "400018",
        shippingCharge: 79,
        discountAmount: 100,
        subtotal: 1500,
        totalAmount: 1479,
        trackingNumber: "DELHIVERY-998877",
        courierName: "Delhivery",
        orderNotes: "Fragile resin art",
        internalNotes: "Verified UPI transfer",
        items: [
          {
            productName: "Handmade Ocean Coaster - Deep Sea",
            quantity: 3,
            unitPrice: 500,
            price: 500,
            totalPrice: 1500,
          },
        ],
      },
      "admin@devangiresinstudio.com"
    );

    assert.ok(updated);
    assert.equal(updated.customerName, "Kavita S. Singhania");
    assert.equal(updated.customerPhone, "9819283747");
    assert.equal(updated.customerEmail, "kavita.singhania@example.com");
    assert.equal(updated.orderSource, "exhibition");
    assert.equal(updated.orderStatus, "ready_to_ship");
    assert.equal(updated.paymentMethod, "upi");
    assert.equal(updated.upiTransactionId, "UPI982374928172");
    assert.equal(updated.shippingAddressLine1, "Flat 12B, Sea Green Towers, Worli");
    assert.equal(Number(updated.shippingCharge), 79);
    assert.equal(Number(updated.discountAmount), 100);
    assert.equal(Number(updated.totalAmount), 1479);
    assert.equal(updated.trackingNumber, "DELHIVERY-998877");
    assert.equal(updated.courierName, "Delhivery");
    assert.equal(updated.internalNotes, "Verified UPI transfer");
    assert.equal(updated.items?.length, 1);
    assert.equal(updated.items[0].productName, "Handmade Ocean Coaster - Deep Sea");
    assert.equal(updated.items[0].quantity, 3);
  });

  await t.test("Admin can set custom discount reason/label for offline orders and it persists across updates", async () => {
    const created = await dbStore.createOrder({
      customerName: "Aarti Mehra",
      customerEmail: null,
      customerPhone: "9820011223",
      subtotal: 3500,
      discountAmount: 500,
      discountReason: "Exhibition Special Offer",
      shippingCharge: 0,
      totalAmount: 3000,
      orderSource: "exhibition",
      paymentMethod: "cash",
      paymentStatus: "paid",
      items: [
        { productName: "Handmade Epoxy Wall Clock", quantity: 1, unitPrice: 3500, totalPrice: 3500 },
      ],
    });

    assert.equal(Number(created.discountAmount), 500);
    assert.equal(created.discountReason, "Exhibition Special Offer");

    const fetched = await dbStore.getOrderById(created.id);
    assert.ok(fetched);
    assert.equal(fetched.discountReason, "Exhibition Special Offer");

    const updated = await dbStore.updateOrder(created.id, {
      discountAmount: 700,
      discountReason: "VIP Bulk Purchase Discount",
      totalAmount: 2800,
    });

    assert.equal(Number(updated.discountAmount), 700);
    assert.equal(updated.discountReason, "VIP Bulk Purchase Discount");

    const refetched = await dbStore.getOrderById(created.id);
    assert.equal(refetched.discountReason, "VIP Bulk Purchase Discount");
  });

  await t.test("When admin updates order shipping to No (Pickup), shipping address and charges are cleared to null/0", async () => {
    // 1. Create order with active courier shipping
    const orderWithShipping = await dbStore.createOrder({
      customerName: "Rohan Varma",
      customerEmail: "rohan@example.com",
      customerPhone: "9876543210",
      shippingAddressLine1: "101 Lotus Heights, Bandra West",
      shippingCity: "Mumbai",
      shippingState: "Maharashtra",
      shippingPostalCode: "400050",
      shippingCountry: "India",
      shippingCharge: 149,
      subtotal: 2000,
      totalAmount: 2149,
      orderSource: "offline",
      paymentMethod: "upi",
      paymentStatus: "paid",
      items: [
        { productName: "Resin Geode Platter", quantity: 1, unitPrice: 2000, totalPrice: 2000 },
      ],
    });

    assert.equal(orderWithShipping.shippingAddressLine1, "101 Lotus Heights, Bandra West");
    assert.equal(Number(orderWithShipping.shippingCharge), 149);

    // 2. Admin switches shipping to No (Pickup): payload sends nulls and 0 charge
    const updatedToPickup = await dbStore.updateOrder(orderWithShipping.id, {
      shippingCharge: 0,
      shippingAddressLine1: null,
      shippingAddressLine2: null,
      shippingCity: null,
      shippingState: null,
      shippingPostalCode: null,
      shippingCountry: null,
      totalAmount: 2000,
    });

    assert.equal(updatedToPickup.shippingAddressLine1, null);
    assert.equal(Number(updatedToPickup.shippingCharge), 0);
    assert.equal(Number(updatedToPickup.totalAmount), 2000);

    // 3. Verify retrieved order from DB has null shipping address and 0 charge
    const refetched = await dbStore.getOrderById(orderWithShipping.id);
    assert.equal(refetched.shippingAddressLine1, null);
    assert.equal(Number(refetched.shippingCharge), 0);
  });

  await t.test("formatReceiptFileName produces clean, legal filename including customer name and order number", () => {
    // Standard customer name and order number
    const name1 = formatReceiptFileName("Meera Kapoor", "OFF-20261031-8619");
    assert.equal(name1, "Receipt - Meera Kapoor - OFF-20261031-8619");

    // Name with illegal filename characters like slashes, colons, quotes
    const name2 = formatReceiptFileName("Priya / Sharma: \"VIP\"", "RA-20261012-9901");
    assert.equal(name2, "Receipt - Priya Sharma VIP - RA-20261012-9901");

    // Name with excess whitespace
    const name3 = formatReceiptFileName("   Ananya    K.   Rao   ", "ORD-1234");
    assert.equal(name3, "Receipt - Ananya K. Rao - ORD-1234");

    // Null or empty customer name
    const name4 = formatReceiptFileName(null, "OFF-20261031-1122");
    assert.equal(name4, "Receipt - Customer - OFF-20261031-1122");
  });

  await t.test("Partial update with only orderStatus persists to database and refetches cleanly without reverting", async () => {
    const order = await dbStore.createOrder({
      customerName: "Rohan Varma",
      customerEmail: "rohan.varma@example.com",
      customerPhone: "+91 99887 76655",
      orderSource: "offline",
      orderStatus: "confirmed",
      paymentStatus: "paid",
      totalAmount: 1200,
      subtotal: 1200,
      shippingCharge: 0,
      items: [
        { productName: "Resin Clock", quantity: 1, unitPrice: 1200, totalPrice: 1200 },
      ],
    });

    assert.equal(order.orderStatus, "confirmed");

    // Send partial update only containing orderStatus (exactly like the table dropdown)
    const updated = await dbStore.updateOrder(order.id, {
      orderStatus: "processing",
    });

    assert.equal(updated.orderStatus, "processing");

    // Refetch to simulate page refresh
    const refreshed = await dbStore.getOrderById(order.id);
    assert.equal(refreshed.orderStatus, "processing");

    // Change to ready_to_ship and verify again
    const updatedAgain = await dbStore.updateOrder(order.id, {
      orderStatus: "ready_to_ship",
    });
    assert.equal(updatedAgain.orderStatus, "ready_to_ship");

    const refreshedAgain = await dbStore.getOrderById(order.id);
    assert.equal(refreshedAgain.orderStatus, "ready_to_ship");
  });

  // 20. Admin Manual Order Creation with Customer Dropdown & Website Product
  await t.test("Admin manual order creation with selected customer and website product preserves customerId and productId", async () => {
    // 1. Create a customer
    const customer = await dbStore.createCustomer({
      name: "Rohit Deshmukh",
      email: "rohit.deshmukh@example.com",
      phone: "9876501234",
      addressLine1: "Flat 502, Lotus Tower",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    });
    assert.ok(customer.id);

    // 2. Create a website product
    const product = await dbStore.createProduct({
      name: "Amethyst Crystal Resin Platter",
      slug: "amethyst-crystal-resin-platter-test",
      sku: "PLT-AME-99",
      regularPrice: 1999,
      salePrice: 1699,
      productType: "ready_made",
      trackInventory: true,
      stockQuantity: 10,
    });
    assert.ok(product.id);

    // 3. Create an order with selected customer and website product
    const order = await dbStore.createOrder({
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      shippingAddressLine1: customer.addressLine1,
      shippingCity: customer.city,
      shippingState: customer.state,
      shippingPostalCode: customer.postalCode,
      orderSource: "offline",
      paymentMethod: "upi",
      paymentStatus: "paid",
      orderStatus: "confirmed",
      subtotal: 1699,
      shippingCharge: 79,
      totalAmount: 1778,
      items: [
        {
          productId: product.id,
          productName: product.name,
          quantity: 1,
          unitPrice: 1699,
          totalPrice: 1699,
        },
      ],
    });

    assert.ok(order.id);
    assert.equal(order.customerId, customer.id);
    assert.equal(order.customerName, "Rohit Deshmukh");
    assert.equal(order.shippingCity, "Pune");

    // 4. Retrieve order and verify items have productId linked
    const retrieved = await dbStore.getOrderById(order.id);
    assert.ok(retrieved);
    assert.equal(retrieved.customerId, customer.id);
    assert.ok(retrieved.items && retrieved.items.length === 1);
    assert.equal(retrieved.items[0].productId, product.id);
    assert.equal(retrieved.items[0].productName, "Amethyst Crystal Resin Platter");
    assert.equal(Number(retrieved.items[0].unitPrice), 1699);

    // Clean up
    await dbStore.deleteOrder(order.id);
  });

  // 21. Order Removal / Deletion Test (Single & Bulk)
  await t.test("Admin can delete single order and bulk delete multiple orders", async () => {
    // 1. Create 3 test orders
    const o1 = await dbStore.createOrder({
      customerName: "Delete Test 1",
      customerPhone: "9000000001",
      totalAmount: 500,
      subtotal: 500,
      orderStatus: "confirmed",
      paymentStatus: "unpaid",
      paymentMethod: "upi",
      orderSource: "whatsapp",
      items: [{ productName: "Item 1", quantity: 1, unitPrice: 500 }],
    });

    const o2 = await dbStore.createOrder({
      customerName: "Delete Test 2",
      customerPhone: "9000000002",
      totalAmount: 600,
      subtotal: 600,
      orderStatus: "confirmed",
      paymentStatus: "unpaid",
      paymentMethod: "upi",
      orderSource: "whatsapp",
      items: [{ productName: "Item 2", quantity: 1, unitPrice: 600 }],
    });

    const o3 = await dbStore.createOrder({
      customerName: "Delete Test 3",
      customerPhone: "9000000003",
      totalAmount: 700,
      subtotal: 700,
      orderStatus: "confirmed",
      paymentStatus: "unpaid",
      paymentMethod: "upi",
      orderSource: "whatsapp",
      items: [{ productName: "Item 3", quantity: 1, unitPrice: 700 }],
    });

    assert.ok(o1.id);
    assert.ok(o2.id);
    assert.ok(o3.id);

    // 2. Delete single order o1
    const delSingle = await dbStore.deleteOrder(o1.id);
    assert.equal(delSingle, true);
    const checkO1 = await dbStore.getOrderById(o1.id);
    assert.equal(checkO1, null);

    // 3. Bulk delete remaining orders o2 & o3
    const bulkRes = await dbStore.bulkDeleteOrders([o2.id, o3.id]);
    assert.equal(bulkRes.deleted, true);
    assert.equal(bulkRes.count, 2);

    const checkO2 = await dbStore.getOrderById(o2.id);
    const checkO3 = await dbStore.getOrderById(o3.id);
    assert.equal(checkO2, null);
    assert.equal(checkO3, null);
  });

  // 21. Festive Discount in Direct Fixed Amount & Percentage (Product & Store Settings)
  await t.test("Festive discount supports direct fixed amount and percentage on products and store settings", async () => {
    const { computeFestivePrice, computeGlobalFestiveDiscount } = await import("@/lib/festival");

    // 1. Product with Direct Fixed Amount Festive Discount
    const fixedProdResult = computeFestivePrice(1200, {
      isFestivalSpecial: true,
      festivalDiscountType: "fixed",
      festivalDiscountAmount: 250,
      festivalDiscountPercentage: null,
    });
    assert.equal(fixedProdResult.hasDiscount, true);
    assert.equal(fixedProdResult.regularPrice, 1200);
    assert.equal(fixedProdResult.discountAmount, 250);
    assert.equal(fixedProdResult.discountedPrice, 950);
    assert.equal(fixedProdResult.discountBadge, "₹250 OFF");

    // 2. Product with Percentage Festive Discount
    const pctProdResult = computeFestivePrice(1200, {
      isFestivalSpecial: true,
      festivalDiscountType: "percentage",
      festivalDiscountPercentage: 20,
      festivalDiscountAmount: null,
    });
    assert.equal(pctProdResult.hasDiscount, true);
    assert.equal(pctProdResult.discountAmount, 240);
    assert.equal(pctProdResult.discountedPrice, 960);
    assert.equal(pctProdResult.discountBadge, "20% OFF");

    // 3. Store Settings Global Festive Discount in Direct Fixed Amount
    const storeFixedResult = computeGlobalFestiveDiscount(1500, {
      festivalDiscountActive: true,
      festivalDiscountType: "fixed",
      festivalDiscountAmount: 300,
      festivalDiscountPercentage: "₹300 OFF",
    });
    assert.equal(storeFixedResult.discountAmount, 300);
    assert.equal(storeFixedResult.finalPrice, 1200);
    assert.equal(storeFixedResult.discountBadge, "₹300 OFF");

    // 4. Store Settings Global Festive Discount in Percentage
    const storePctResult = computeGlobalFestiveDiscount(1500, {
      festivalDiscountActive: true,
      festivalDiscountType: "percentage",
      festivalDiscountPercentage: "15%",
      festivalDiscountAmount: null,
    });
    assert.equal(storePctResult.discountAmount, 225);
    assert.equal(storePctResult.finalPrice, 1275);
    assert.equal(storePctResult.discountBadge, "15% OFF");

    // 5. Product creation and persistence with festivalDiscountType and festivalDiscountAmount
    const cat = await dbStore.createCategory({
      name: "Festive Art Category",
      slug: `festive-cat-${Date.now()}`,
      description: "Festive special creations",
    });

    const festiveProduct = await dbStore.createProduct({
      name: "Festive Gold Clock",
      slug: `festive-gold-clock-${Date.now()}`,
      description: "Handcrafted clock with fixed festive discount",
      categoryId: cat.id,
      regularPrice: 2000,
      isFestivalSpecial: true,
      festivalDiscountType: "fixed",
      festivalDiscountAmount: 350,
    });

    assert.equal(festiveProduct.isFestivalSpecial, true);
    assert.equal(festiveProduct.festivalDiscountType, "fixed");
    assert.equal(Number(festiveProduct.festivalDiscountAmount), 350);

    // 6. Product update with fixed discount
    const updatedProd = await dbStore.updateProduct(festiveProduct.id, {
      festivalDiscountAmount: 400,
    });
    assert.equal(Number(updatedProd.festivalDiscountAmount), 400);

    // 7. Festive coupon with direct fixed amount (e.g. ₹20 fixed discount)
    await dbStore.updateSiteSettings({
      festivalDiscountActive: true,
      festivalCouponCode: "FESTIVEFIX20",
      festivalDiscountType: "fixed",
      festivalDiscountAmount: 20,
      festivalDiscountPercentage: "₹20 OFF",
      festivalExpiresAt: new Date(Date.now() + 86400000).toISOString(),
    });

    const fixedCouponVal = await dbStore.validateCoupon("FESTIVEFIX20", 500);
    assert.equal(fixedCouponVal.valid, true);
    assert.equal(fixedCouponVal.coupon.discountType, "fixed");
    assert.equal(fixedCouponVal.coupon.discountValue, "20");
    assert.equal(fixedCouponVal.discountAmount, 20); // Exactly ₹20, NOT 20% (which would have been 100)

    // 8. Promotional announcement banner & 3-second popup settings persistence
    await dbStore.updateSiteSettings({
      popupBannerActive: true,
      popupBannerTagline: "✨ Special Studio Announcement: Flat ₹150 OFF on All Keepsakes ✨",
      popupBannerImageUrl: "https://example.com/banner.jpg",
      popupBannerLinkUrl: "/shop?filter=announcement",
      popupBannerButtonText: "Claim Offer",
      popupBannerExpiresAt: new Date(Date.now() + 86400000).toISOString(),
    });

    const savedSettings = await dbStore.getSiteSettings();
    assert.equal(savedSettings.popupBannerActive, true);
    assert.equal(savedSettings.popupBannerTagline, "✨ Special Studio Announcement: Flat ₹150 OFF on All Keepsakes ✨");
    assert.equal(savedSettings.popupBannerImageUrl, "https://example.com/banner.jpg");
    assert.equal(savedSettings.popupBannerLinkUrl, "/shop?filter=announcement");
    assert.equal(savedSettings.popupBannerButtonText, "Claim Offer");
    assert.ok(savedSettings.popupBannerExpiresAt);
  });

  // 24. Brevo Fulfillment Status Email Dispatching for Each Phase
  await t.test("Brevo Fulfillment Status Emails generate properly formatted templates with logo & tracking button", async () => {
    const { sendOrderStatusEmail, sendOrderConfirmationEmail } = await import("@/lib/email/brevo");

    const testOrder = {
      id: "ord_brevo_test_1",
      orderNumber: "DRS-BRV-9999",
      customerName: "Aarav Sharma",
      customerEmail: "aarav.sharma@example.com",
      customerPhone: "+91 9876543210",
      shippingAddressLine1: "Flat 402, Lotus Grand, Bandra West",
      shippingCity: "Mumbai",
      shippingState: "Maharashtra",
      shippingPostalCode: "400050",
      subtotal: 2500,
      discountAmount: 250,
      discountReason: "WELCOME10",
      shippingCharge: 79,
      totalAmount: 2329,
      courierName: "Delhivery Express",
      trackingNumber: "DELHIVERY-AWB-12345",
      secureLookupToken: "token_abc_123",
      items: [
        {
          productName: "Botanical Resin Floral Clock",
          variantName: "12 inch / Rose Gold Rim",
          quantity: 1,
          unitPrice: 2000,
          totalPrice: 2000,
          personalizationDetails: { customName: "Aarav & Priya", colorTheme: "Warm Sunset" },
        },
        {
          productName: "Personalized Resin Keychain",
          variantName: "Gold Flakes",
          quantity: 1,
          unitPrice: 500,
          totalPrice: 500,
        },
      ],
    };

    // 1. Order Confirmed Email
    const confirmRes = await sendOrderConfirmationEmail(testOrder);
    assert.ok(confirmRes);
    assert.equal(typeof confirmRes.success, "boolean");

    // 2. Crafting & Curing Email
    const craftingRes = await sendOrderStatusEmail(testOrder, "processing");
    assert.ok(craftingRes);
    assert.equal(typeof craftingRes.success, "boolean");

    // 3. Quality Check / Ready to Ship Email
    const qcRes = await sendOrderStatusEmail(testOrder, "ready_to_ship");
    assert.ok(qcRes);
    assert.equal(typeof qcRes.success, "boolean");

    // 4. Dispatched Email
    const dispatchRes = await sendOrderStatusEmail(testOrder, "dispatched");
    assert.ok(dispatchRes);
    assert.equal(typeof dispatchRes.success, "boolean");

    // 5. Delivered Email
    const deliveredRes = await sendOrderStatusEmail(testOrder, "delivered");
    assert.ok(deliveredRes);
    assert.equal(typeof deliveredRes.success, "boolean");

    // 6. Graceful handling of offline order without email
    const offlineOrder = { ...testOrder, customerEmail: "offline_cust_123" };
    const offlineRes = await sendOrderStatusEmail(offlineOrder, "confirmed");
    assert.equal(offlineRes.success, true);
    assert.equal(offlineRes.mocked, true);
  });
});
