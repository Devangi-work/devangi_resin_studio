"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { clarityIdentify, claritySet, clarityEvent } from "@/lib/analytics/clarity";

export interface CartItem {
  id: string; // unique composite key for item + variant + personalization
  productId: string;
  name: string;
  slug: string;
  price: number;
  originalPrice?: number;
  isFestivalSpecial?: boolean;
  festivalDiscountType?: "percentage" | "fixed" | string | null;
  festivalDiscountPercentage?: number | string | null;
  festivalDiscountAmount?: number | string | null;
  image: string;
  quantity: number;
  variantId?: string | null;
  variantName?: string | null;
  personalizationDetails?: {
    customName?: string;
    initials?: string;
    color?: string;
    design?: string;
    notes?: string;
  } | null;
  referenceImageUrl?: string | null;
  giftWrapped?: boolean;
  giftWrapCharge?: number;
}

interface CartContextType {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, delta: number) => void;
  clearCart: () => void;
  subtotal: number;
  totalItems: number;
  appliedCoupon: { code: string; discountAmount: number; minCartAmount?: number } | null;
  setAppliedCoupon: (coupon: { code: string; discountAmount: number; minCartAmount?: number } | null) => void;
  couponError: string;
  setCouponError: (error: string) => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number; minCartAmount?: number } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [customerEmail, setCustomerEmail] = useState<string | undefined>(undefined);
  const [storageKey, setStorageKey] = useState<string>("resin_cart_guest");

  // Synchronize cart with active customer account
  const syncUserCart = async () => {
    try {
      const res = await fetch("/api/customer/me");
      const data = await res.json();
      const isAuthenticated = Boolean(data?.authenticated && data?.customer?.id);
      const key = isAuthenticated ? `resin_cart_${data.customer.id}` : "resin_cart_guest";
      setStorageKey(key);

      // Track customer identity and segments in Microsoft Clarity
      if (isAuthenticated && data?.customer) {
        setCustomerEmail(data.customer.email || undefined);
        clarityIdentify(data.customer.id, data.customer.fullName || data.customer.name);
        claritySet("user_type", "customer");
        if (data.customer.city) claritySet("customer_city", data.customer.city);
        if (data.customer.state) claritySet("customer_state", data.customer.state);
      } else {
        setCustomerEmail(undefined);
        claritySet("user_type", "guest");
      }
      const stored = localStorage.getItem(key);
      let userItems: CartItem[] = stored ? JSON.parse(stored) : [];

      // If just logged in and had guest items, merge guest cart into user cart
      if (isAuthenticated) {
        const guestStored = localStorage.getItem("resin_cart_guest");
        if (guestStored) {
          try {
            const guestItems: CartItem[] = JSON.parse(guestStored);
            if (Array.isArray(guestItems) && guestItems.length > 0) {
              for (const gItem of guestItems) {
                const existingIdx = userItems.findIndex((u) => u.id === gItem.id);
                if (existingIdx !== -1) {
                  userItems[existingIdx].quantity += gItem.quantity;
                } else {
                  userItems.push(gItem);
                }
              }
              localStorage.removeItem("resin_cart_guest");
              localStorage.setItem(key, JSON.stringify(userItems));
            }
          } catch {}
        }
      }

      setItems(userItems);
    } catch (e) {
      console.error("Failed to sync cart key:", e);
      try {
        const stored = localStorage.getItem("resin_cart_guest");
        if (stored) setItems(JSON.parse(stored));
      } catch {}
    } finally {
      setIsLoaded(true);
    }
  };

  useEffect(() => {
    syncUserCart();
    window.addEventListener("customer-auth-changed", syncUserCart);
    return () => window.removeEventListener("customer-auth-changed", syncUserCart);
  }, []);

  // Save cart to active account's localStorage key
  useEffect(() => {
    if (isLoaded) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(items));
      } catch (e) {
        console.error("Failed to save cart to storage:", e);
      }
    }
  }, [items, isLoaded, storageKey]);

  const addItem = (newItem: CartItem) => {
    setCouponError("");
    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.id === newItem.id);
      if (existingIdx !== -1) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          ...newItem,
          quantity: updated[existingIdx].quantity + newItem.quantity,
        };
        return updated;
      }
      return [...prev, newItem];
    });
    setIsCartOpen(true);

    // Send high-intent event to Microsoft Clarity to enable e-commerce funnel filtering
    clarityEvent("add_to_cart");
    claritySet("last_added_product", newItem.name);
    claritySet("last_added_price", newItem.price);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const updateQuantity = (id: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const clearCart = () => {
    setItems([]);
    setAppliedCoupon(null);
    setCouponError("");
    try {
      localStorage.removeItem(storageKey);
      localStorage.removeItem("resin_cart");
      localStorage.removeItem("resin_cart_guest");
    } catch {}
  };

  const subtotal = items.reduce((sum, item) => {
    let itemTotal = item.price * item.quantity;
    if (item.giftWrapped && item.giftWrapCharge) {
      itemTotal += item.giftWrapCharge * item.quantity;
    }
    return sum + itemTotal;
  }, 0);

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);

  const itemsSignature = items
    .map((it) => `${it.id}:${it.productId}:${it.price}:${it.quantity}:${it.giftWrapped ? 1 : 0}`)
    .join("|");
  const lastValidatedKeyRef = useRef<string>("");

  // Automatically re-validate an applied coupon whenever cart items, subtotal, or user change
  useEffect(() => {
    if (!isLoaded) return;

    const currentEmail = (customerEmail || "").trim();

    if (!appliedCoupon?.code) {
      lastValidatedKeyRef.current = "";
      return;
    }

    if (items.length === 0 || subtotal <= 0) {
      lastValidatedKeyRef.current = "";
      setAppliedCoupon(null);
      return;
    }

    // Immediate synchronous minimum cart total check
    const minRequired = Number(appliedCoupon.minCartAmount || 0);
    if (minRequired > 0 && subtotal < minRequired) {
      const minDisplay = Number.isInteger(minRequired) ? String(minRequired) : minRequired.toFixed(2);
      const code = appliedCoupon.code;
      lastValidatedKeyRef.current = "";
      setAppliedCoupon(null);
      setCouponError(`Coupon "${code}" requires a minimum total cart amount of ₹${minDisplay}.`);
      return;
    }

    const validationKey = `${appliedCoupon.code}|${subtotal}|${itemsSignature}|${currentEmail}`;
    if (lastValidatedKeyRef.current === validationKey) {
      return;
    }

    let cancelled = false;
    const couponCode = appliedCoupon.code;

    fetch("/api/coupons/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: couponCode,
        cartAmount: subtotal,
        customerEmail: currentEmail || undefined,
        items: items.map((it) => ({
          productId: it.productId,
          price: it.price,
          quantity: it.quantity,
        })),
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        lastValidatedKeyRef.current = validationKey;

        if (data?.valid) {
          const nextDiscount = Number(data.discountAmount || 0);
          const nextMin = Number(data.coupon?.minCartAmount || 0);
          setCouponError("");
          setAppliedCoupon((prev) => {
            if (!prev || prev.code !== data.coupon?.code) return prev;
            if (
              Math.abs(prev.discountAmount - nextDiscount) > 0.009 ||
              Number(prev.minCartAmount || 0) !== nextMin
            ) {
              return {
                code: data.coupon.code,
                discountAmount: nextDiscount,
                minCartAmount: nextMin,
              };
            }
            return prev;
          });
        } else {
          lastValidatedKeyRef.current = "";
          setAppliedCoupon(null);
          setCouponError(
            data?.message ||
              `Coupon "${couponCode}" was removed because your cart no longer meets the coupon requirements.`
          );
        }
      })
      .catch(() => {
        // Leave lastValidatedKeyRef untouched so next render can retry if needed
      });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, subtotal, itemsSignature, appliedCoupon?.code, appliedCoupon?.minCartAmount, customerEmail]);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        subtotal,
        totalItems,
        appliedCoupon,
        setAppliedCoupon,
        couponError,
        setCouponError,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
