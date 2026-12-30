"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCart } from "@/lib/store/cart";
import { resolveShippingCharge } from "@/lib/shipping";
import { clarityEvent, claritySet, clarityIdentify } from "@/lib/analytics/clarity";
import { buildUpiPaymentUri, generateUpiQrCodeDataUrl } from "@/lib/upi";
import { normalizeImageForUpload } from "@/lib/client-image";
import {
  Lock,
  ArrowRight,
  ShieldCheck,
  Tag,
  CheckCircle2,
  AlertCircle,
  ShoppingBag,
  Copy,
  Check,
  QrCode,
  Smartphone,
  UserCheck,
  UserPlus,
  ExternalLink,
  Info,
  X,
  UploadCloud,
  Camera,
  Sparkles,
  Loader2,
  Image as ImageIcon,
} from "lucide-react";

export default function CheckoutPage() {
  const router = useRouter();
  const { items, subtotal, appliedCoupon, setAppliedCoupon, couponError, setCouponError, clearCart } = useCart();

  // Authentication State
  const [authChecked, setAuthChecked] = useState(false);
  const [customer, setCustomer] = useState<any>(null);
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Quick Auth Form States
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [registerData, setRegisterData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    addressLine1: "",
    secBlock: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    country: "India",
  });

  const [settings, setSettings] = useState<{
    upiId?: string;
    accountHolderName?: string;
    upiQrCodeUrl?: string;
    contactPhone?: string;
    whatsappNumber?: string;
    defaultShippingCharge?: string;
    freeShippingThreshold?: string;
  }>({
    upiId: "devangi0403@okaxis",
    accountHolderName: "Devangi Resin Studio",
    upiQrCodeUrl: "",
    contactPhone: "+91 9967313355",
    whatsappNumber: "+91 9967313355",
    defaultShippingCharge: "79.00",
    freeShippingThreshold: "999.00",
  });

  const [formData, setFormData] = useState({
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    shippingAddressLine1: "",
    shippingSecBlock: "",
    shippingAddressLine2: "",
    shippingCity: "",
    shippingState: "",
    shippingPostalCode: "",
    orderNotes: "",
  });

  const [upiTransactionId, setUpiTransactionId] = useState("");
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [orderSuccessMessage, setOrderSuccessMessage] = useState("");

  // Payment Screenshot Upload States
  const [paymentScreenshotUrl, setPaymentScreenshotUrl] = useState<string | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [isUploadingScreenshot, setIsUploadingScreenshot] = useState(false);

  // Google Logged-In Profile Completion States
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [saveProfileSuccess, setSaveProfileSuccess] = useState(false);

  // Fetch settings & Customer Session
  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data && !data.error) {
          setSettings(data);
          const savedCity = typeof window !== "undefined" ? localStorage.getItem("user_delivery_city") : "";
          if (savedCity) {
            setFormData((prev) => ({ ...prev, shippingCity: prev.shippingCity || savedCity }));
          } else if (Array.isArray(data.cityShippingRates) && data.cityShippingRates.length > 0) {
            setFormData((prev) => ({ ...prev, shippingCity: prev.shippingCity || data.cityShippingRates[0].name }));
          }
        }
      })
      .catch((err) => console.error("Error loading settings:", err));

    fetch("/api/customer/me")
      .then((res) => res.json())
      .then((data) => {
        setAuthChecked(true);
        if (data.authenticated && data.customer) {
          setCustomer(data.customer);
          // Autofill checkout details from customer profile
          setFormData({
            customerName: data.customer.name || "",
            customerEmail: data.customer.email || "",
            customerPhone: data.customer.phone || "",
            shippingAddressLine1: data.customer.addressLine1 || "",
            shippingSecBlock: "",
            shippingAddressLine2: data.customer.addressLine2 || "",
            shippingCity: data.customer.city || "",
            shippingState: data.customer.state || "",
            shippingPostalCode: data.customer.postalCode || "",
            orderNotes: "",
          });
        } else if (typeof window !== "undefined") {
          const savedCity = localStorage.getItem("user_delivery_city");
          if (savedCity) {
            setFormData((prev) => ({
              ...prev,
              shippingCity: prev.shippingCity || savedCity,
            }));
          }
        }
      })
      .catch((err) => {
        console.error("Customer session check:", err);
        setAuthChecked(true);
      });
  }, []);

  const cityRates: Array<{ id?: string; name: string; charge: number | string }> =
    Array.isArray((settings as any).cityShippingRates) ? (settings as any).cityShippingRates : [];

  const shippingInfo = resolveShippingCharge({
    subtotal,
    cityName: formData.shippingCity,
    stateName: formData.shippingState,
    postalCode: formData.shippingPostalCode,
    cityRates,
    defaultShippingCharge: settings.defaultShippingCharge,
    freeShippingThreshold: settings.freeShippingThreshold,
  });

  const shippingCharge = subtotal === 0 ? 0 : shippingInfo.charge;
  const matchedCityRateName = shippingInfo.matchedCityName;
  const discount = appliedCoupon ? Number(appliedCoupon.discountAmount) : 0;
  // Strictly no round off - preserve exact decimals
  const finalTotal = Math.max(1, subtotal - discount + shippingCharge);
  const totalItemsSavings = items.reduce((acc, it) => {
    if (it.originalPrice && it.originalPrice > it.price) {
      return acc + (it.originalPrice - it.price) * it.quantity;
    }
    return acc;
  }, 0);

  const activeUpiId = settings.upiId || "devangibarai0403@okhdfcbank";
  const activePayeeName = settings.accountHolderName || "Devangi Banshilal Barai";
  const activePhone = (settings.contactPhone || settings.whatsappNumber || "9967313355").replace(/[^0-9]/g, "").slice(-10);

  // Dynamic UPI payment URI and Programmatic QR code generation with exact pre-filled amount
  const [dynamicQrUrl, setDynamicQrUrl] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    const uri = buildUpiPaymentUri({
      upiId: activeUpiId,
      accountHolderName: activePayeeName,
      amount: finalTotal,
      orderReference: "Web Checkout Payment",
    });
    generateUpiQrCodeDataUrl(uri)
      .then((url) => {
        if (!cancelled) setDynamicQrUrl(url);
      })
      .catch((err) => {
        console.error("Failed to generate checkout dynamic QR:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [activeUpiId, activePayeeName, finalTotal]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
    if (name === "shippingCity" && value.trim()) {
      try {
        localStorage.setItem("user_delivery_city", value.trim());
        window.dispatchEvent(new Event("user-city-changed"));
      } catch {}
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(activeUpiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2500);
  };

  const copyPhoneToClipboard = () => {
    navigator.clipboard.writeText(activePhone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2500);
  };

  const copyAmountToClipboard = () => {
    navigator.clipboard.writeText(finalTotal.toFixed(2));
    setCopiedAmount(true);
    setTimeout(() => setCopiedAmount(false), 2500);
  };

  // Upload Payment Screenshot
  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    const isHeic =
      rawFile.type === "image/heic" ||
      rawFile.type === "image/heif" ||
      rawFile.type === "image/heic-sequence" ||
      rawFile.type === "image/heif-sequence" ||
      rawFile.name.toLowerCase().endsWith(".heic") ||
      rawFile.name.toLowerCase().endsWith(".heif");

    if (!rawFile.type.startsWith("image/") && !isHeic && rawFile.type !== "application/octet-stream" && rawFile.type !== "") {
      setErrorMessage("Please select a valid image file (JPEG, PNG, WebP, HEIC).");
      return;
    }

    if (rawFile.size > 15 * 1024 * 1024) {
      setErrorMessage("Screenshot image exceeds 15MB limit. Please upload a smaller image.");
      return;
    }

    setIsUploadingScreenshot(true);

    try {
      const file = await normalizeImageForUpload(rawFile);
      try {
        const previewUrl = URL.createObjectURL(file);
        setScreenshotPreview(previewUrl);
      } catch {}

      const data = new FormData();
      data.append("file", file);

      const res = await fetch("/api/upload/payment-receipt", {
        method: "POST",
        body: data,
      });

      const json = await res.json();
      if (!res.ok || !json.url) {
        setErrorMessage(json.error || "Failed to upload screenshot. Please try again.");
        setIsUploadingScreenshot(false);
        return;
      }

      setPaymentScreenshotUrl(json.url);
      setScreenshotPreview(json.url);
    } catch (err) {
      console.error("Screenshot upload err:", err);
      setErrorMessage("Failed to upload screenshot. Please try again.");
    } finally {
      setIsUploadingScreenshot(false);
    }
  };

  // 1-Click Save Profile Details for Google / Registered Users
  const handleSaveProfile = async () => {
    setIsSavingProfile(true);
    try {
      const fullAddress1 = formData.shippingSecBlock.trim()
        ? `${formData.shippingAddressLine1.trim()}, ${formData.shippingSecBlock.trim()}`
        : formData.shippingAddressLine1.trim();

      const res = await fetch("/api/customer/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: formData.customerPhone,
          addressLine1: fullAddress1,
          addressLine2: formData.shippingAddressLine2,
          city: formData.shippingCity,
          state: formData.shippingState,
          postalCode: formData.shippingPostalCode,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.customer) setCustomer(data.customer);
        setSaveProfileSuccess(true);
        setTimeout(() => setSaveProfileSuccess(false), 3500);
      }
    } catch (err) {
      console.error("Save profile error:", err);
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Quick In-Checkout Login
  const handleQuickLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    try {
      const res = await fetch("/api/customer/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Login failed. Please check your credentials.");
        setAuthLoading(false);
        return;
      }

      // Re-fetch profile to autofill
      const meRes = await fetch("/api/customer/me");
      const meData = await meRes.json();
      if (meData.authenticated && meData.customer) {
        setCustomer(meData.customer);
        setFormData((prev) => ({
          ...prev,
          customerName: meData.customer.name || prev.customerName,
          customerEmail: meData.customer.email || prev.customerEmail,
          customerPhone: meData.customer.phone || prev.customerPhone,
          shippingAddressLine1: meData.customer.addressLine1 || prev.shippingAddressLine1,
          shippingAddressLine2: meData.customer.addressLine2 || prev.shippingAddressLine2,
          shippingCity: meData.customer.city || prev.shippingCity,
          shippingState: meData.customer.state || prev.shippingState,
          shippingPostalCode: meData.customer.postalCode || prev.shippingPostalCode,
        }));
      }
    } catch {
      setAuthError("Network error occurred during login.");
    } finally {
      setAuthLoading(false);
    }
  };

  // Quick In-Checkout Register
  const handleQuickRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    try {
      const payload = {
        ...registerData,
        addressLine1: registerData.secBlock.trim()
          ? `${registerData.addressLine1.trim()}, ${registerData.secBlock.trim()}`
          : registerData.addressLine1.trim(),
      };
      const res = await fetch("/api/customer/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Registration failed. Please check your details.");
        setAuthLoading(false);
        return;
      }

      setCustomer(data.customer);
      setFormData({
        customerName: data.customer.name || "",
        customerEmail: data.customer.email || "",
        customerPhone: data.customer.phone || "",
        shippingAddressLine1: data.customer.addressLine1 || "",
        shippingSecBlock: "",
        shippingAddressLine2: data.customer.addressLine2 || "",
        shippingCity: data.customer.city || "",
        shippingState: data.customer.state || "",
        shippingPostalCode: data.customer.postalCode || "",
        orderNotes: "",
      });
    } catch {
      setAuthError("Network error occurred during registration.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    setCouponError("");
    setCouponLoading(true);

    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: couponInput.trim(),
          cartAmount: subtotal,
          customerEmail: (formData.customerEmail || customer?.email || "").trim() || undefined,
          items: items.map((it) => ({
            productId: it.productId,
            price: it.price,
            quantity: it.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedCoupon({
          code: data.coupon.code,
          discountAmount: Number(data.discountAmount),
          minCartAmount: Number(data.coupon?.minCartAmount || 0),
        });
        setCouponInput("");
      } else {
        setCouponError(data.message || "Invalid coupon code.");
      }
    } catch {
      setCouponError("Could not validate coupon.");
    } finally {
      setCouponLoading(false);
    }
  };

  const validateAppliedCouponForEmail = async (email: string) => {
    if (!appliedCoupon?.code || !email || !email.includes("@")) return;
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: appliedCoupon.code,
          cartAmount: subtotal,
          customerEmail: email.trim(),
          items: items.map((it) => ({
            productId: it.productId,
            price: it.price,
            quantity: it.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!data.valid) {
        setAppliedCoupon(null);
        setCouponError(data.message || "Coupon usage limit reached for this email address.");
      }
    } catch { }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    if (!customer) {
      setErrorMessage("Please sign in or register to complete your order.");
      return;
    }

    if (items.length === 0) {
      setErrorMessage("Your cart is empty. Please add items before checking out.");
      return;
    }

    if (!upiTransactionId.trim() || upiTransactionId.trim().length < 4) {
      setErrorMessage("Please enter your 12-digit UPI Reference / UTR Number after completing payment in your UPI app.");
      return;
    }

    setIsSubmitting(true);

    try {
      const fullShippingAddress1 = formData.shippingSecBlock.trim()
        ? `${formData.shippingAddressLine1.trim()}, ${formData.shippingSecBlock.trim()}`
        : formData.shippingAddressLine1.trim();

      const payload = {
        ...formData,
        shippingAddressLine1: fullShippingAddress1,
        customerId: customer.id,
        couponCode: appliedCoupon?.code || undefined,
        upiTransactionId: upiTransactionId.trim(),
        paymentScreenshotUrl: paymentScreenshotUrl || undefined,
        items: items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId || null,
          quantity: i.quantity,
          personalizationDetails: i.personalizationDetails || null,
          referenceImageUrl: i.referenceImageUrl || null,
          giftWrapped: i.giftWrapped || false,
        })),
      };

      const res = await fetch("/api/checkout/create-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || "Failed to submit order. Please verify your details.");
        setIsSubmitting(false);
        return;
      }

      // Order created successfully!
      clarityEvent("order_completed");
      claritySet("last_order_number", data.orderNumber);
      claritySet("last_order_amount", finalTotal);

      setOrderSuccessMessage(
        "Thank you for shopping! Your payment is getting validated. After confirmation, your order will start processing."
      );
      clearCart();

      // Smoothly navigate to order confirmation
      setTimeout(() => {
        router.push(`/orders/${data.orderNumber}`);
      }, 1500);
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred during checkout.");
      setIsSubmitting(false);
    }
  };

  if (items.length === 0 && !orderSuccessMessage) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-[#B8972E] mx-auto border border-[#E8E0D5]">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h1 className="font-serif text-2xl font-bold text-[#2C332D]">Your Cart is Empty</h1>
        <p className="text-xs text-[#736C66]">Please select your favorite pieces from our shop before checkout.</p>
        <Link
          href="/shop"
          className="inline-block mt-2 px-6 py-2.5 bg-[#2C332D] text-white text-xs font-semibold rounded-full hover:bg-[#3D473E]"
        >
          Return to Shop
        </Link>
      </div>
    );
  }

  // Mandatory Login Gate if user is not authenticated
  if (authChecked && !customer) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 bg-[#FAF4EC] rounded-full flex items-center justify-center text-[#B8972E] mx-auto border border-[#E8E0D5]">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2C332D]">
            Sign in to Complete Your Purchase
          </h1>
          <p className="text-xs text-[#736C66] max-w-md mx-auto">
            You must be logged in to purchase handcrafted items. This allows you to track custom creation, courier delivery, and cancel within 1 hour if needed.
          </p>
        </div>

        {authError && (
          <div className="p-3 bg-[#FDF2F2] border border-[#FADBD8] rounded-xl text-xs text-[#DF4C4C] flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{authError}</span>
          </div>
        )}

        {/* 1-Click Google Sign-In */}
        <div className="bg-white p-6 rounded-3xl border border-[#E8E0D5] shadow-sm space-y-5">
          <button
            type="button"
            onClick={() => {
              window.location.href = `/api/auth/google?redirect=/checkout`;
            }}
            className="w-full py-3 px-4 bg-white border border-[#D5CEC5] hover:bg-[#FAF8F5] text-[#2C332D] text-xs font-semibold rounded-xl flex items-center justify-center space-x-3 shadow-xs transition-colors"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span className="text-sm">Continue with Google</span>
          </button>

          <div className="relative flex items-center justify-center">
            <div className="border-t border-[#E8E0D5] w-full" />
            <span className="bg-white px-3 text-[11px] uppercase tracking-wider text-[#A0988F] absolute">
              or continue with email
            </span>
          </div>

          {/* Toggle between Login and Register */}
          <div className="flex bg-[#FAF8F5] p-1 rounded-xl border border-[#E8E0D5]">
            <button
              type="button"
              onClick={() => setAuthTab("login")}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                authTab === "login"
                  ? "bg-[#2C332D] text-white shadow-xs"
                  : "text-[#736C66] hover:text-[#2C332D]"
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Already Registered? Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => setAuthTab("register")}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                authTab === "register"
                  ? "bg-[#2C332D] text-white shadow-xs"
                  : "text-[#736C66] hover:text-[#2C332D]"
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>New Customer? Register</span>
            </button>
          </div>

          {/* Login Tab */}
          {authTab === "login" ? (
            <form onSubmit={handleQuickLogin} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Password *
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 bg-[#2C332D] text-white text-xs font-semibold rounded-xl flex items-center justify-center space-x-1.5 hover:bg-[#3D473E] transition-all disabled:opacity-50 mt-1"
              >
                <span>{authLoading ? "Signing in..." : "Sign In & Proceed to Checkout"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            /* Register Tab */
            <form onSubmit={handleQuickRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={registerData.name}
                    onChange={(e) => setRegisterData({ ...registerData, name: e.target.value })}
                    placeholder="e.g. Priya Sharma"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={registerData.phone}
                    onChange={(e) => setRegisterData({ ...registerData, phone: e.target.value })}
                    placeholder="e.g. 9820154321"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={registerData.email}
                    onChange={(e) => setRegisterData({ ...registerData, email: e.target.value })}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    Password (min 6 chars) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={registerData.password}
                    onChange={(e) => setRegisterData({ ...registerData, password: e.target.value })}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Flat / House / Building No. *
                </label>
                <input
                  type="text"
                  required
                  value={registerData.addressLine1}
                  onChange={(e) => setRegisterData({ ...registerData, addressLine1: e.target.value })}
                  placeholder="e.g. Flat 402, Green Meadows"
                  className="w-full px-3 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    Sec / Block No. (Optional)
                  </label>
                  <input
                    type="text"
                    value={registerData.secBlock}
                    onChange={(e) => setRegisterData({ ...registerData, secBlock: e.target.value })}
                    placeholder="e.g. Sector 14, Block B"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    Street / Landmark (Optional)
                  </label>
                  <input
                    type="text"
                    value={registerData.addressLine2}
                    onChange={(e) => setRegisterData({ ...registerData, addressLine2: e.target.value })}
                    placeholder="e.g. Near Metro Station"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    value={registerData.city}
                    onChange={(e) => setRegisterData({ ...registerData, city: e.target.value })}
                    placeholder="Mumbai"
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    State *
                  </label>
                  <input
                    type="text"
                    required
                    value={registerData.state}
                    onChange={(e) => setRegisterData({ ...registerData, state: e.target.value })}
                    placeholder="Maharashtra"
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                    PIN Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={registerData.postalCode}
                    onChange={(e) => setRegisterData({ ...registerData, postalCode: e.target.value })}
                    placeholder="400001"
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 bg-[#2C332D] text-white text-xs font-semibold rounded-xl flex items-center justify-center space-x-1.5 hover:bg-[#3D473E] transition-all disabled:opacity-50 mt-1"
              >
                <span>{authLoading ? "Creating account..." : "Register & Continue to Checkout"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#2C332D]">
          Complete Your Order
        </h1>
        <p className="text-xs text-[#736C66] mt-1 flex items-center space-x-1.5">
          <Lock className="w-3.5 h-3.5 text-[#B8972E]" />
          <span>Logged in as <strong>{customer?.name} ({customer?.email})</strong> • Direct UPI Payment</span>
        </p>
      </div>

      {orderSuccessMessage && (
        <div className="p-5 rounded-2xl bg-[#E8EFE8] border border-[#C5D8C5] text-xs sm:text-sm text-[#2E7D32] flex items-center space-x-3 shadow-sm">
          <CheckCircle2 className="w-6 h-6 flex-shrink-0" />
          <div>
            <p className="font-bold">{orderSuccessMessage}</p>
            <p className="text-xs text-[#2E7D32] mt-0.5">Redirecting to order confirmation page...</p>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-xl bg-[#FDF2F2] border border-[#FADBD8] text-xs text-[#DF4C4C] flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* ---------------- Left Column: Customer & Shipping ---------------- */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Customer Contact */}
          <div className="bg-white p-6 rounded-2xl border border-[#E8E0D5] shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[#F4EBE6] pb-3">
              <h2 className="font-serif text-base font-bold text-[#2C332D]">
                1. Contact Information
              </h2>
              <span className="text-[11px] text-[#2E7D32] bg-[#E8EFE8] px-2.5 py-0.5 rounded-full font-medium">
                Verified Account
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  name="customerName"
                  placeholder="e.g. Priya Sharma"
                  value={formData.customerName}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Mobile Number (for delivery updates) *
                </label>
                <input
                  type="tel"
                  required
                  name="customerPhone"
                  placeholder="e.g. 9820154321"
                  value={formData.customerPhone}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                Email Address (for order receipts & tracking) *
              </label>
              <input
                type="email"
                required
                name="customerEmail"
                placeholder="e.g. priya@example.com"
                value={formData.customerEmail}
                onChange={handleInputChange}
                onBlur={() => validateAppliedCouponForEmail(formData.customerEmail)}
                className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>
          </div>

          {/* Prompt for Google Logged-In User with Missing Details */}
          {customer && (!customer.phone || !customer.addressLine1 || !customer.city || !customer.state || !customer.postalCode) && (
            <div className="bg-[#FAF4EC] p-5 rounded-2xl border border-[#E8E0D5] space-y-3 shadow-xs">
              <div className="flex items-start space-x-3.5">
                {customer.avatarUrl ? (
                  <img
                    src={customer.avatarUrl}
                    alt={customer.name}
                    className="w-11 h-11 rounded-full border border-[#D4AF37] object-cover flex-shrink-0 shadow-xs"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-[#2C332D] text-[#D4AF37] flex items-center justify-center font-bold text-sm flex-shrink-0">
                    {customer.name?.charAt(0)?.toUpperCase() || "U"}
                  </div>
                )}
                <div className="flex-1">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-[#2C332D]">
                      Welcome, {customer.name}!
                    </span>
                    <span className="text-[10px] font-semibold text-[#B8972E] bg-white px-2 py-0.5 rounded-full border border-[#E8E0D5]">
                      Google Account
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#736C66] mt-1 leading-relaxed">
                    Your Google profile doesn&rsquo;t include a contact number and shipping address. Please fill in your delivery details below and tap <strong>&ldquo;Save to Profile&rdquo;</strong> to store them permanently for real-time delivery updates.
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E8E0D5] flex items-center justify-between">
                <span className="text-[10.5px] text-[#8C7A72]">
                  {saveProfileSuccess ? "✓ Profile updated successfully!" : "Saves phone & address to your account"}
                </span>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={isSavingProfile || !formData.customerPhone || !formData.shippingAddressLine1}
                  className="px-3.5 py-1.5 bg-[#2C332D] hover:bg-[#3D473E] text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : saveProfileSuccess ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#A3E635]" />
                      <span>Saved to Profile!</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Save to My Profile</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Shipping Address (Auto-fetched & fully editable) */}
          <div className="bg-white p-6 rounded-2xl border border-[#E8E0D5] shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[#F4EBE6] pb-3">
              <h2 className="font-serif text-base font-bold text-[#2C332D]">
                2. Shipping & Delivery Address
              </h2>
              <span className="text-[11px] text-[#736C66]">
                Auto-fetched • Editable
              </span>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                House / Flat / Building No. *
              </label>
              <input
                type="text"
                required
                name="shippingAddressLine1"
                placeholder="e.g. Flat 402, Green Meadows"
                value={formData.shippingAddressLine1}
                onChange={handleInputChange}
                className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Sec / Block No. (Optional)
                </label>
                <input
                  type="text"
                  name="shippingSecBlock"
                  placeholder="e.g. Sector 14, Block B / Phase 2"
                  value={formData.shippingSecBlock}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Street / Landmark / Locality (Optional)
                </label>
                <input
                  type="text"
                  name="shippingAddressLine2"
                  placeholder="e.g. Near Metro Station, Indiranagar"
                  value={formData.shippingAddressLine2}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  City *
                </label>
                <input
                  type="text"
                  required
                  name="shippingCity"
                  placeholder="e.g. Bengaluru"
                  value={formData.shippingCity}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />

              </div>

              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  State *
                </label>
                <input
                  type="text"
                  required
                  name="shippingState"
                  placeholder="e.g. Karnataka"
                  value={formData.shippingState}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                  Pincode (6 digits) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  name="shippingPostalCode"
                  placeholder="e.g. 560038"
                  value={formData.shippingPostalCode}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#2C332D] block mb-1">
                Order Notes / Delivery Instructions (Optional)
              </label>
              <textarea
                name="orderNotes"
                rows={2}
                placeholder="e.g. Please ring bell twice or leave with security."
                value={formData.orderNotes}
                onChange={handleInputChange}
                className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>
          </div>
        </div>

        {/* ---------------- Right Column: Order Summary & UPI Payment ---------------- */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-[#E8E0D5] shadow-sm space-y-6">
            <h2 className="font-serif text-base font-bold text-[#2C332D] border-b border-[#F4EBE6] pb-3">
              Order Summary ({items.length} items)
            </h2>

            {/* Itemized Snapshot */}
            <div className="max-h-56 overflow-y-auto divide-y divide-[#F4EBE6] pr-1 space-y-3">
              {items.map((item) => (
                <div key={item.id} className="pt-3 first:pt-0 flex space-x-3 items-center">
                  <div className="w-14 h-14 rounded-lg overflow-hidden bg-[#FAF8F5] border border-[#E8E0D5] flex-shrink-0">
                    <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-semibold text-[#2C332D] line-clamp-1">{item.name}</p>
                    {item.variantName && <p className="text-[11px] text-[#736C66]">{item.variantName}</p>}
                    {item.personalizationDetails?.customName && (
                      <span className="text-[10px] text-[#B8972E] block">
                        Custom: "{item.personalizationDetails.customName}"
                      </span>
                    )}
                    {item.isFestivalSpecial && (
                      <span className="inline-flex items-center space-x-1 text-[10px] bg-[#FFF0F4] text-[#800020] border border-[#D4AF37]/40 px-2 py-0.5 rounded font-bold mt-0.5">
                        <Sparkles className="w-2.5 h-2.5 text-[#D4AF37]" />
                        <span>
                          {item.festivalDiscountType === "fixed" && item.festivalDiscountAmount
                            ? `₹${Number(item.festivalDiscountAmount)} Festive Deal`
                            : item.festivalDiscountPercentage
                            ? `${String(item.festivalDiscountPercentage).replace(/%/g, "")}% Festive Deal`
                            : item.festivalDiscountAmount
                            ? `₹${Number(item.festivalDiscountAmount)} Festive Deal`
                            : "Festive Deal"}
                        </span>
                      </span>
                    )}
                    <p className="text-[11px] text-[#736C66] mt-0.5">
                      Qty: {item.quantity} × ₹{Number(item.price).toFixed(2)}
                      {item.originalPrice && item.originalPrice > item.price && (
                        <span className="line-through text-[#A69E96] ml-1.5 font-medium">
                          ₹{Number(item.originalPrice).toFixed(2)}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-bold text-[#2C332D]">
                      ₹{(item.price * item.quantity).toFixed(2)}
                    </div>
                    {item.originalPrice && item.originalPrice > item.price && (
                      <div className="text-[10px] text-[#2E7D32] font-semibold">
                        Saved ₹{((item.originalPrice - item.price) * item.quantity).toFixed(2)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Coupon Code Input */}
            {appliedCoupon ? (
              <div className="bg-[#E8EFE8] text-[#2E7D32] text-xs p-3 rounded-xl border border-[#C5D8C5] flex items-center justify-between font-medium">
                <div className="flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Coupon <strong>{appliedCoupon.code}</strong> applied (-₹{Number(appliedCoupon.discountAmount).toFixed(2)})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAppliedCoupon(null)}
                  className="text-xs underline hover:text-[#DF4C4C]"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex space-x-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-[#8C7A72] absolute left-3 top-3" />
                    <input
                      type="text"
                      placeholder="Coupon Code"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      className="w-full pl-8 pr-3 py-2 text-xs uppercase bg-[#FAF8F5] border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={couponLoading}
                    className="px-4 py-2 text-xs font-semibold bg-[#FAF8F5] border border-[#E8E0D5] text-[#2C332D] rounded-xl hover:bg-[#F4EBE6]"
                  >
                    {couponLoading ? "..." : "Apply"}
                  </button>
                </div>
                {couponError && (
                  <div className="flex items-start justify-between gap-2 text-[11px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2">
                    <div className="flex items-start space-x-1.5">
                      <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-[#DC2626]" />
                      <span>{couponError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCouponError("")}
                      className="text-[#991B1B] hover:text-[#7F1D1D] flex-shrink-0"
                      aria-label="Dismiss coupon message"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Price Breakdown (Strictly no rounding) */}
            <div className="space-y-2 text-xs text-[#736C66] border-t border-[#F4EBE6] pt-4">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-semibold text-[#2C332D]">₹{subtotal.toFixed(2)}</span>
              </div>
              {totalItemsSavings > 0 && (
                <div className="flex justify-between text-[#2E7D32] font-semibold">
                  <span>Product Savings</span>
                  <span>-₹{totalItemsSavings.toFixed(2)}</span>
                </div>
              )}
              {appliedCoupon && appliedCoupon.code.toUpperCase().includes("FESTIVE") ? (
                <div className="flex justify-between text-[#800020] font-semibold bg-[#FFF0F4] px-2.5 py-1.5 rounded-lg border border-[#D4AF37]/30">
                  <span className="flex items-center space-x-1">
                    <Sparkles className="w-3 h-3 text-[#D4AF37]" />
                    <span>Festive Deal Savings ({appliedCoupon.code})</span>
                  </span>
                  <span>
                    -₹{discount.toFixed(2)}
                  </span>
                </div>
              ) : appliedCoupon ? (
                <div className="flex justify-between text-[#2E7D32] font-semibold">
                  <span>Coupon Discount ({appliedCoupon.code})</span>
                  <span>-₹{discount.toFixed(2)}</span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span>Insured Shipping</span>
                <span className="font-semibold text-[#2C332D]">
                  {shippingInfo.isFree ? (
                    <span className="text-[#2E7D32]">FREE</span>
                  ) : (
                    <span>
                      ₹{shippingCharge.toFixed(2)}
                      {matchedCityRateName && (
                        <span className="text-[10px] text-[#B84A67] font-semibold ml-1">
                          ({matchedCityRateName})
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#2C332D] border-t border-[#E8E0D5] pt-3">
                <span>Total Payable</span>
                <span className="text-[#B8972E] text-lg font-bold">₹{finalTotal.toFixed(2)}</span>
              </div>
            </div>

            {/* ---------------- Manual UPI Payment & Screenshot Verification Box ---------------- */}
            <div className="bg-[#FAF8F5] p-5 sm:p-6 rounded-2xl border border-[#E8E0D5] space-y-5">
              <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#2C332D] flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[#B8972E]" />
                    <span>Pay via UPI &amp; Upload Screenshot</span>
                  </span>
                  <p className="text-[11px] text-[#736C66] mt-0.5">
                    Fast &amp; secure manual transfer with AI screenshot verification
                  </p>
                </div>
                <span className="text-[10px] font-semibold text-[#2E7D32] bg-[#E8EFE8] px-2.5 py-1 rounded-full border border-[#C5D8C5]">
                  Zero Convenience Fee
                </span>
              </div>

              {/* Step-by-Step Instructions Guide */}
              <div className="bg-[#FAF4EC] border border-[#F0E6DF] rounded-xl p-3.5 text-xs text-[#2C332D] space-y-2">
                <p className="font-bold flex items-center gap-1.5 text-[#8C6D23]">
                  <CheckCircle2 className="w-4 h-4 text-[#B8972E] shrink-0" />
                  <span>How to complete your payment:</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#554C46] pt-1">
                  <div className="flex items-start gap-2 bg-white/70 p-2 rounded-lg border border-[#E8E0D5]/60">
                    <span className="font-bold text-[#2C332D] bg-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] shrink-0 border border-[#E8E0D5]">1</span>
                    <p>
                      <strong>Copy Details / Scan QR:</strong> Copy Mobile <strong>{activePhone}</strong>, UPI ID, or scan the QR below.
                    </p>
                  </div>
                  <div className="flex items-start gap-2 bg-white/70 p-2 rounded-lg border border-[#E8E0D5]/60">
                    <span className="font-bold text-[#2C332D] bg-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] shrink-0 border border-[#E8E0D5]">2</span>
                    <p>
                      <strong>Pay Exact Amount:</strong> Open <strong>PhonePe, Google Pay, or Paytm</strong> and transfer <strong>₹{finalTotal.toFixed(2)}</strong>.
                    </p>
                  </div>
                  <div className="flex items-start gap-2 bg-white/70 p-2 rounded-lg border border-[#E8E0D5]/60">
                    <span className="font-bold text-[#2C332D] bg-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] shrink-0 border border-[#E8E0D5]">3</span>
                    <p>
                      <strong>Take a Screenshot:</strong> Capture the payment success screen showing the 12-digit UTR/Ref ID.
                    </p>
                  </div>
                  <div className="flex items-start gap-2 bg-white/70 p-2 rounded-lg border border-[#E8E0D5]/60">
                    <span className="font-bold text-[#2C332D] bg-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] shrink-0 border border-[#E8E0D5]">4</span>
                    <p>
                      <strong>Upload Below:</strong> Our system will automatically read your UTR from the image!
                    </p>
                  </div>
                </div>
              </div>

              {/* Exact Amount Card with Copy Button */}
              <div className="bg-white p-3.5 rounded-xl border border-[#E8E0D5] flex items-center justify-between shadow-xs">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-[#8C7A72] block font-bold">
                    Amount to Enter in UPI App:
                  </span>
                  <span className="text-xl font-bold text-[#B8972E]">₹{finalTotal.toFixed(2)}</span>
                </div>
                <button
                  type="button"
                  onClick={copyAmountToClipboard}
                  className="py-1.5 px-3 bg-[#FAF8F5] hover:bg-[#F4EBE6] text-[#2C332D] rounded-lg border border-[#E8E0D5] text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                >
                  {copiedAmount ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#2E7D32]" />
                      <span className="text-[#2E7D32]">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#8C7A72]" />
                      <span>Copy Amount</span>
                    </>
                  )}
                </button>
              </div>

              {/* Payee Details (Mobile Number & UPI ID) */}
              <div className="space-y-2">
                {/* 1. Mobile Number */}
                <div className="flex items-center space-x-2 bg-white px-3.5 py-2.5 rounded-xl border border-[#E8E0D5] shadow-xs">
                  <div className="flex-1 min-w-0">
                    <span className="text-[10px] text-[#8C7A72] uppercase font-bold tracking-wider block">
                      Pay to Mobile Number (PhonePe / Google Pay / Paytm):
                    </span>
                    <span className="font-mono text-sm font-bold text-[#2C332D] block">
                      {activePhone}
                    </span>
                    <span className="text-[10.5px] text-[#736C66] block truncate">
                      {activePayeeName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={copyPhoneToClipboard}
                    className="py-2 px-3 bg-[#2C332D] hover:bg-[#3D473E] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 shrink-0 cursor-pointer shadow-xs"
                  >
                    {copiedPhone ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#A3E635]" />
                        <span className="text-[#A3E635]">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>Copy Phone</span>
                      </>
                    )}
                  </button>
                </div>

                {/* 2. UPI ID */}
                <div className="flex items-center space-x-2 bg-white px-3.5 py-2.5 rounded-xl border border-[#E8E0D5] shadow-xs">
                  <div className="flex-1 min-w-0">
                    <span className="text-[10px] text-[#8C7A72] uppercase font-bold tracking-wider block">
                      Or Pay to UPI ID / VPA:
                    </span>
                    <span className="font-mono text-xs font-bold text-[#2C332D] truncate block select-all">
                      {activeUpiId}
                    </span>
                    <span className="text-[10.5px] text-[#736C66] block truncate">
                      {activePayeeName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={copyToClipboard}
                    className="py-1.5 px-3 bg-[#FAF8F5] hover:bg-[#F4EBE6] text-[#2C332D] rounded-lg border border-[#E8E0D5] text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 shrink-0 cursor-pointer"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#2E7D32]" />
                        <span className="text-[#2E7D32]">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#8C7A72]" />
                        <span>Copy UPI ID</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* QR Code Scan Option */}
              <div className="flex flex-col items-center justify-center p-3 bg-white rounded-xl border border-[#E8E0D5] shadow-xs">
                <div className="w-40 h-40 bg-white p-2 rounded-lg border border-[#F0E6DF] flex items-center justify-center">
                  {dynamicQrUrl ? (
                    <img
                      src={dynamicQrUrl}
                      alt="Scan Dynamic UPI QR Code to Pay"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center space-y-1">
                      <div className="w-6 h-6 border-2 border-[#D4AF37] border-t-transparent rounded-full animate-spin" />
                      <span className="text-[10px] text-[#8C7A72]">Generating QR...</span>
                    </div>
                  )}
                </div>
                <p className="text-[11px] font-semibold text-[#2C332D] mt-2 text-center">
                  Pay to: <span className="text-[#B8972E]">{activePayeeName}</span>
                </p>
                <p className="text-[10px] text-[#8C7A72] text-center">
                  Pre-filled amount: <strong className="text-[#2C332D]">₹{finalTotal.toFixed(2)}</strong> (Automatic on scan)
                </p>
              </div>

              {/* ---------------- Screenshot Upload Area ---------------- */}
              <div className="pt-3 border-t border-[#E8E0D5] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#2C332D] flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-[#B8972E]" />
                    <span>Upload Payment Screenshot</span>
                  </label>
                  <span className="text-[10px] font-semibold text-[#B8972E] bg-white px-2 py-0.5 rounded-full border border-[#E8E0D5]">
                    Recommended
                  </span>
                </div>

                {screenshotPreview || isUploadingScreenshot ? (
                  <div className="bg-white p-3.5 rounded-xl border border-[#E8E0D5] space-y-3">
                    <div className="flex items-center space-x-3">
                      <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#FAF8F5] border border-[#E8E0D5] shrink-0 flex items-center justify-center">
                        {screenshotPreview ? (
                          <img
                            src={screenshotPreview}
                            alt="Payment Receipt Preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Loader2 className="w-5 h-5 animate-spin text-[#B8972E]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-[#2C332D] truncate">
                          Payment Screenshot Attached
                        </p>
                        {isUploadingScreenshot ? (
                          <div className="flex items-center space-x-1.5 text-xs text-[#B8972E] font-medium mt-1">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Uploading screenshot...</span>
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#2E7D32] font-semibold mt-0.5 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            <span>Attached &amp; ready for verification</span>
                          </p>
                        )}
                      </div>
                      <label className="text-xs font-semibold text-[#B8972E] hover:underline cursor-pointer shrink-0">
                        Change
                        <input
                          type="file"
                          accept="image/*,.heic,.heif,image/heic,image/heif"
                          className="hidden"
                          onChange={handleScreenshotUpload}
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-[#D5CEC5] hover:border-[#B8972E] bg-white p-5 rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors group">
                    <UploadCloud className="w-8 h-8 text-[#8C7A72] group-hover:text-[#B8972E] transition-colors mb-1.5" />
                    <span className="text-xs font-bold text-[#2C332D]">
                      Tap to Upload Payment Screenshot
                    </span>
                    <span className="text-[10.5px] text-[#8C7A72] mt-0.5">
                      PhonePe, Google Pay, or Paytm receipt (JPEG, PNG, WebP, HEIC - Max 15MB)
                    </span>
                    <input
                      type="file"
                      accept="image/*,.heic,.heif,image/heic,image/heif"
                      className="hidden"
                      onChange={handleScreenshotUpload}
                    />
                  </label>
                )}
              </div>

              {/* 12-Digit UPI Reference / UTR Input */}
              <div className="pt-2 border-t border-[#E8E0D5]">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-[#2C332D] block">
                    12-Digit UPI Ref / UTR Number <span className="text-[#DF4C4C]">*</span>
                  </label>
                </div>
                <input
                  id="upiTransactionId"
                  type="text"
                  required
                  placeholder="e.g. 428901234567"
                  value={upiTransactionId}
                  onChange={(e) => setUpiTransactionId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-[#E8E0D5] rounded-xl focus:outline-none focus:ring-1 focus:ring-[#D4AF37] text-[#2C332D]"
                />
                <p className="text-[10px] text-[#8C7A72] mt-1 leading-relaxed">
                  Look for <strong>&ldquo;UPI Ref No&rdquo;</strong> (PhonePe/Paytm) or <strong>&ldquo;UPI transaction ID&rdquo;</strong> (Google Pay) in your payment receipt.
                </p>
              </div>
            </div>

            {/* Place Order Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 bg-[#2C332D] text-white rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center space-x-2 hover:bg-[#3D473E] shadow-md transition-all disabled:opacity-60 group cursor-pointer"
            >
              <span>{isSubmitting ? "Submitting Order..." : `Confirm Payment & Place Order (₹${finalTotal.toFixed(2)})`}</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>

            <div className="text-center text-[11px] text-[#8C7A72] space-y-1">
              <p className="flex items-center justify-center space-x-1 text-[#2E7D32]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>1-Hour Free Cancellation • Handcrafted Quality Guarantee</span>
              </p>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
