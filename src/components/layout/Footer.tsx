"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Script from "next/script";
import {
  Heart,
  Mail,
  Phone,
  MessageCircle,
  Instagram,
  Lock,
  Sparkles,
  QrCode,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";

const REACH_VIRTUAL_WIDTH = 400;

export function Footer() {
  const [settings, setSettings] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [customer, setCustomer] = useState<any>(null);
  const reachOuterRef = useRef<HTMLDivElement>(null);
  const reachInnerRef = useRef<HTMLDivElement>(null);
  const [reachScale, setReachScale] = useState(0.6);
  const [reachHeight, setReachHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const outer = reachOuterRef.current;
    const inner = reachInnerRef.current;
    if (!outer || !inner) return;

    const updateLayout = () => {
      const availableWidth = outer.clientWidth;
      if (availableWidth <= 0) return;
      const nextScale = Math.min(0.62, availableWidth / REACH_VIRTUAL_WIDTH);
      setReachScale(nextScale);
      const innerHeight = inner.offsetHeight;
      if (innerHeight > 0) {
        setReachHeight(Math.ceil(innerHeight * nextScale));
      }
    };

    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // 1. Fetch site settings
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data && !data.error) setSettings(data);
      })
      .catch(() => {});

    // 2. Fetch live actual categories
    fetch("/api/categories")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setCategories(data);
        }
      })
      .catch(() => {});

    // 3. Fetch customer login session
    fetch("/api/customer/me")
      .then((res) => res.json())
      .then((data) => {
        if (data?.authenticated && data?.customer) {
          setCustomer(data.customer);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <footer className="bg-[#230E16] text-[#FAF4EE] pt-16 pb-12 border-t border-[#3A1C26]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.45fr_0.9fr_0.95fr_1.3fr_1.4fr] gap-10 lg:gap-6 pb-12 border-b border-[#3A1C26]">
          
          {/* Brand Info with Logo */}
          <div className="md:col-span-2 lg:col-span-1 space-y-4">
            <Link href="/" className="flex items-center space-x-3 group">
              <img
                src="/images/logo/resin_logo.png"
                alt="Devangi Resin Studio"
                className="w-14 h-14 object-contain drop-shadow-md group-hover:scale-105 transition-transform"
              />
              <div>
                <span className="font-serif text-2xl tracking-wide font-bold text-[#FAF4EE] block leading-tight">
                  {settings?.storeName || "Devangi Resin Studio"}
                </span>
                <span className="block text-[9px] uppercase tracking-[0.25em] text-[#D4AF37] font-sans font-medium mt-0.5">
                  {settings?.storeTagline || "Handcrafted Resin Creations by Devangi"}
                </span>
              </div>
            </Link>
            <p className="text-sm text-[#D1BFC6] leading-relaxed max-w-sm">
              {settings?.storeDescription ||
                "We handcraft bespoke epoxy resin art, botanical floral jewellery, personalized nameplates, and crystal geode homeware in India. Each piece is hand-poured with love, intention, and non-yellowing archival UV-stable resin."}
            </p>
            <div className="flex items-center space-x-3 pt-2">
              <a
                href={settings?.instagramUrl || "https://www.instagram.com/devangi_resin_studio?cplk=dGV0MmUydXN2azcy"}
                target="_blank"
                rel="noreferrer"
                className="w-9 h-9 rounded-full bg-[#3A1823] flex items-center justify-center text-[#FAF4EE] hover:text-[#D4AF37] hover:bg-[#4E2230] transition-colors shadow-xs"
                aria-label="Instagram"
              >
                <Instagram className="w-4 h-4" />
              </a>
              <a
                href={`https://wa.me/${(settings?.whatsappNumber || "919876543210").replace(/[^0-9]/g, "")}?text=Hi%20${encodeURIComponent(settings?.storeName || "Devangi Resin Studio")},%20I%20have%20an%20inquiry%20about%20a%20custom%20order!`}
                target="_blank"
                rel="noreferrer"
                className="w-9 h-9 rounded-full bg-[#25D366]/20 text-[#25D366] flex items-center justify-center hover:bg-[#25D366] hover:text-white transition-colors shadow-xs"
                aria-label="WhatsApp Chat"
              >
                <MessageCircle className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Actual Live Collections / Categories */}
          <div className="space-y-3">
            <h3 className="text-xs uppercase tracking-widest font-bold text-[#D4AF37] flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-[#D4AF37]" />
              <span>Collections</span>
            </h3>
            <ul className="space-y-2 text-sm text-[#D1BFC6]">
              {categories.length > 0 ? (
                categories.slice(0, 6).map((cat) => (
                  <li key={cat.id || cat.slug}>
                    <Link
                      href={`/shop?category=${cat.slug}`}
                      className="hover:text-white hover:translate-x-1 transition-all inline-block"
                    >
                      {cat.name}
                    </Link>
                  </li>
                ))
              ) : (
                <>
                  <li>
                    <Link href="/shop" className="hover:text-white transition-colors">
                      Shop All Boutique
                    </Link>
                  </li>
                  <li>
                    <Link href="/shop?category=resin-coasters" className="hover:text-white transition-colors">
                      Geode & Ocean Coasters
                    </Link>
                  </li>
                  <li>
                    <Link href="/shop?category=resin-keychains" className="hover:text-white transition-colors">
                      Floral Keychains
                    </Link>
                  </li>
                  <li>
                    <Link href="/shop?category=resin-jewellery" className="hover:text-white transition-colors">
                      Botanical Jewellery
                    </Link>
                  </li>
                  <li>
                    <Link href="/shop?category=resin-nameplates" className="hover:text-white transition-colors">
                      Entrance Nameplates
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Customer Care */}
          <div className="space-y-3">
            <h3 className="text-xs uppercase tracking-widest font-bold text-[#D4AF37]">
              Customer Care
            </h3>
            <ul className="space-y-2 text-sm text-[#D1BFC6]">
              {customer ? (
                <>
                  <li>
                    <Link href="/account" className="hover:text-white transition-colors flex items-center space-x-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                      <span>My Account ({customer.name})</span>
                    </Link>
                  </li>
                  <li>
                    <Link href="/account" className="hover:text-white transition-colors">
                      My Orders & Status
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link href="/track-order" className="hover:text-white transition-colors">
                      Track Your Order
                    </Link>
                  </li>
                  <li>
                    <Link href="/account/login" className="hover:text-white transition-colors">
                      Sign In / Register
                    </Link>
                  </li>
                </>
              )}
              <li>
                <Link href="/custom-orders" className="hover:text-white transition-colors">
                  Bespoke Custom Orders
                </Link>
              </li>
              <li>
                <Link href="/policies/shipping" className="hover:text-white transition-colors">
                  Shipping & Dispatch
                </Link>
              </li>
              <li>
                <Link href="/policies/returns" className="hover:text-white transition-colors">
                  Returns & Exchange Policy
                </Link>
              </li>
              <li>
                <Link href="/policies/care" className="hover:text-white transition-colors">
                  Resin Care Guide
                </Link>
              </li>
              <li>
                <Link href="/policies/privacy" className="hover:text-white transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/policies/payment" className="hover:text-white transition-colors flex items-center space-x-1.5 text-[#FFDF78]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-pulse" />
                  <span>UPI Payment & Safety</span>
                </Link>
              </li>
              <li>
                <Link href="/policies/terms" className="hover:text-white transition-colors">
                  Terms & Conditions
                </Link>
              </li>
            </ul>
          </div>

          {/* Studio Inquiries */}
          <div className="space-y-4">
            <h3 className="text-xs uppercase tracking-widest font-bold text-[#D4AF37]">
              Studio Inquiries
            </h3>
            <p className="text-xs text-[#D1BFC6] leading-relaxed">
              Have questions about bespoke custom orders, resin preservation, or bridal keepsakes? Reach out to our studio directly.
            </p>

            <div className="pt-1 text-xs text-[#D1BFC6] space-y-2">
              <p className="flex items-center space-x-2">
                <Mail className="w-3.5 h-3.5 text-[#D4AF37] flex-shrink-0" />
                <span>{settings?.contactEmail || "hello@devangiresinstudio.com"}</span>
              </p>
              <p className="flex items-center space-x-2">
                <Phone className="w-3.5 h-3.5 text-[#D4AF37] flex-shrink-0" />
                <span>{settings?.contactPhone || "+91 98765 43210"}</span>
              </p>
            </div>
          </div>

          {/* Hostinger Reach Form */}
          <div className="w-full max-w-[245px]">
            <div
              ref={reachOuterRef}
              className="w-full overflow-hidden rounded-lg"
              style={reachHeight ? { height: `${reachHeight}px` } : undefined}
            >
              <div
                ref={reachInnerRef}
                data-reach-form="0a56ffdb-41ef-4ac3-8b97-d3d3845e5a45"
                style={{
                  width: `${REACH_VIRTUAL_WIDTH}px`,
                  transform: `scale(${reachScale})`,
                  transformOrigin: "top left",
                }}
              />
            </div>
            <Script
              id="hostinger-reach-embed"
              src="https://cdn-reach.hostinger.com/js/embed.js"
              strategy="afterInteractive"
              onReady={() => {
                const reachEmbed = (
                  window as Window & { __reachEmbed?: { init?: () => void } }
                ).__reachEmbed;
                reachEmbed?.init?.();
              }}
            />
          </div>
        </div>

        {/* Dynamic UPI QR Payment & Security Banner */}
        <div className="my-10 p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-[#2C121D] via-[#381624] to-[#2C121D] border border-[#D4AF37]/40 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-gradient-to-bl from-[#D4AF37]/10 to-transparent pointer-events-none rounded-bl-full" />
          
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center space-x-2 px-3.5 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#FFDF78] text-[11px] font-bold tracking-wider uppercase">
                <QrCode className="w-3.5 h-3.5 text-[#FFDF78]" />
                <span>100% Safe Dynamic UPI QR Payments</span>
              </div>
              <h3 className="font-serif text-lg sm:text-xl font-bold text-[#FAF4EE] flex items-center gap-2">
                <span>Direct, Instant &amp; Zero-Error Checkout</span>
              </h3>
              <p className="text-xs sm:text-sm text-[#D1BFC6] leading-relaxed">
                Every purchase generates a unique, tamper-proof UPI QR code pre-filled with your exact payable amount. No manual typing, zero calculation errors, and zero third-party wallet delays. Direct bank-to-bank settlement to verified artisan payee <strong className="text-[#FAF4EE] font-medium">{settings?.accountHolderName || "Devangi Banshilal Barai"}</strong> ({settings?.upiId || "devangi0403@okaxis"}).
              </p>
              
              {/* Trust Badges */}
              <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#FFDF78]">
                <span className="inline-flex items-center space-x-1.5 bg-[#230E16]/90 px-3 py-1 rounded-lg border border-[#4E2230]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#25D366]" />
                  <span>Pre-Filled Exact Amount</span>
                </span>
                <span className="inline-flex items-center space-x-1.5 bg-[#230E16]/90 px-3 py-1 rounded-lg border border-[#4E2230]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>5-Minute Protected Session</span>
                </span>
                <span className="inline-flex items-center space-x-1.5 bg-[#230E16]/90 px-3 py-1 rounded-lg border border-[#4E2230]">
                  <Lock className="w-3.5 h-3.5 text-[#FFDF78]" />
                  <span>Zero PIN or Banking Data Stored</span>
                </span>
              </div>
            </div>

            {/* Right Side: Supported UPI Apps & Policy Link */}
            <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end justify-between gap-4 flex-shrink-0">
              <div className="space-y-1.5 lg:text-right">
                <span className="text-[10px] uppercase font-bold tracking-widest text-[#D4AF37] block">
                  Accepted On All UPI Applications
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-md bg-[#FAF4EE] text-[#230E16] text-[11px] font-bold shadow-xs">
                    GPay
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-[#5f259f] text-white text-[11px] font-bold shadow-xs">
                    PhonePe
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-[#002e6e] text-white text-[11px] font-bold shadow-xs">
                    Paytm
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-[#00796b] text-white text-[11px] font-bold shadow-xs">
                    BHIM
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-[#3A1823] text-[#FFDF78] border border-[#D4AF37]/50 text-[11px] font-bold shadow-xs">
                    Any Bank UPI
                  </span>
                </div>
              </div>

              <Link
                href="/policies/payment"
                className="inline-flex items-center space-x-1.5 text-xs font-semibold text-[#FFDF78] hover:text-white underline underline-offset-4 decoration-[#D4AF37] transition-colors"
              >
                <span>Read Full UPI Payment &amp; Safety Policy</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Trust & Copyright */}
        <div className="pt-8 border-t border-[#4E2230] flex flex-col md:flex-row items-center justify-between text-xs text-[#D1BFC6] gap-4">
          <p className="flex flex-wrap items-center justify-center gap-1.5 font-medium tracking-wide">
            <span>© 2026 {settings?.storeName || "Devangi Resin Studio"}. All Rights Reserved.</span>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px]">
            <span className="flex items-center space-x-1 text-[#25D366]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Direct Verified Payee</span>
            </span>
            <span className="text-[#4E2230]">•</span>
            <span className="flex items-center space-x-1 text-[#FFDF78]">
              <Lock className="w-3.5 h-3.5" />
              <span>256-Bit SSL Encrypted</span>
            </span>
            <span className="text-[#4E2230]">•</span>
            <span className="flex items-center space-x-1 text-[#FAF4EE]">
              <QrCode className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Dynamic UPI Scanner</span>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
