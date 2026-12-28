"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/lib/store/cart";
import { ShoppingBag, Sparkles, Check } from "lucide-react";
import { computeFestivePrice } from "@/lib/festival";

export interface ProductCardProps {
  product: {
    id: string;
    name: string;
    slug: string;
    regularPrice: string | number;
    salePrice?: string | number | null;
    productType?: string;
    isBestseller?: boolean;
    isFeatured?: boolean;
    isFestivalSpecial?: boolean;
    festivalDiscountType?: "percentage" | "fixed" | string | null;
    festivalDiscountPercentage?: number | string | null;
    festivalDiscountAmount?: number | string | null;
    stockQuantity?: number;
    trackInventory?: boolean;
    images?: Array<{ imageUrl: string; altText?: string; isPrimary?: boolean }>;
    category?: { name: string; slug: string };
    categories?: Array<{ id?: string; name: string; slug: string }>;
  };
  aspectRatio?: "portrait" | "square";
  priority?: boolean;
}

export function ProductCard({ product, aspectRatio = "square", priority = false }: ProductCardProps) {
  const { addItem } = useCart();
  const [added, setAdded] = React.useState(false);
  const regular = Number(product.regularPrice) || 0;
  const isFestive = Boolean(product.isFestivalSpecial);

  const {
    discountedPrice: currentPrice,
    discountBadge,
    hasDiscount,
  } = computeFestivePrice(product.regularPrice, {
    isFestivalSpecial: product.isFestivalSpecial,
    festivalDiscountType: product.festivalDiscountType,
    festivalDiscountPercentage: product.festivalDiscountPercentage,
    festivalDiscountAmount: product.festivalDiscountAmount,
    salePrice: product.salePrice,
  });

  const primaryImage =
    product.images?.find((img) => img.isPrimary)?.imageUrl ||
    product.images?.[0]?.imageUrl ||
    "/images/logo/resin_logo.png";

  const hasSecondary = Boolean(
    product.images &&
    product.images.length > 1 &&
    product.images[1]?.imageUrl &&
    product.images[1].imageUrl !== primaryImage
  );
  const secondaryImage = hasSecondary ? product.images![1].imageUrl : null;

  const isOutOfStock =
    Boolean(product.trackInventory) &&
    product.stockQuantity !== undefined &&
    product.stockQuantity <= 0;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isOutOfStock) return;

    addItem({
      id: `${product.id}_standard`,
      productId: product.id,
      name: product.name,
      slug: product.slug,
      price: currentPrice,
      originalPrice: hasDiscount ? regular : undefined,
      isFestivalSpecial: isFestive,
      festivalDiscountType: product.festivalDiscountType || "percentage",
      festivalDiscountPercentage: product.festivalDiscountPercentage || null,
      festivalDiscountAmount: product.festivalDiscountAmount || null,
      image: primaryImage,
      quantity: 1,
    });

    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  return (
    <div
      className={`group flex flex-col transition-all duration-300 relative rounded-2xl sm:rounded-3xl overflow-hidden ${
        isFestive
          ? "bg-gradient-to-b from-[#FFFDF9] via-[#FFF9FA] to-[#FFF0F4] border-2 border-[#D4AF37] shadow-lg shadow-[#D4AF37]/15 ring-1 sm:ring-2 ring-[#D4AF37]/40 hover:border-[#C59B27] hover:ring-[#D4AF37]/70 hover:shadow-2xl hover:-translate-y-1 p-1.5 sm:p-2.5"
          : "bg-white border border-[#EFE3E7] hover:border-[#D4AF37] hover:shadow-xl hover:-translate-y-1 rounded-2xl overflow-hidden"
      }`}
    >
      {/* Decorative Festive Top Ribbon Glow */}
      {isFestive && (
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#6A162B] via-[#D4AF37] to-[#6A162B] z-20 rounded-t-2xl sm:rounded-t-3xl" />
      )}

      {/* Image Container with generous luxury proportions */}
      <Link
        href={`/shop/${product.slug}`}
        className={`relative ${
          aspectRatio === "portrait" ? "aspect-[4/5]" : "aspect-square"
        } overflow-hidden block ${
          isFestive
            ? "rounded-xl sm:rounded-2xl bg-white shadow-xs border border-[#E8C568]/40"
            : "bg-[#FCFAF8]"
        }`}
      >
        {/* Primary Image */}
        {primaryImage.startsWith("data:") ? (
          <img
            src={primaryImage}
            alt={product.name}
            className={`product-card-image w-full h-full object-cover transition-all duration-700 ease-out group-hover:scale-105 ${
              secondaryImage ? "group-hover:opacity-0" : ""
            }`}
            loading={priority ? "eager" : "lazy"}
          />
        ) : (
          <Image
            src={primaryImage}
            alt={product.name}
            fill
            priority={priority}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className={`product-card-image object-cover transition-all duration-700 ease-out group-hover:scale-105 ${
              secondaryImage ? "group-hover:opacity-0" : ""
            }`}
          />
        )}

        {/* Secondary Hover Image (rendered only when distinct from primary) */}
        {secondaryImage && (
          secondaryImage.startsWith("data:") ? (
            <img
              src={secondaryImage}
              alt={product.name}
              className="product-card-image w-full h-full object-cover absolute inset-0 opacity-0 group-hover:opacity-100 transition-all duration-700 ease-out group-hover:scale-105"
              loading="lazy"
            />
          ) : (
            <Image
              src={secondaryImage}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              loading="lazy"
              className="product-card-image object-cover absolute inset-0 opacity-0 group-hover:opacity-100 transition-all duration-700 ease-out group-hover:scale-105"
            />
          )
        )}

        {/* Badges */}
        <div className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 flex flex-col items-start gap-1 z-10 max-w-[92%] pointer-events-none">
          {/* Festive Special Highlight Badge */}
          {isFestive ? (
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-[#6A162B] via-[#8F223D] to-[#6A162B] text-[#FFDF78] border border-[#FFDF78]/70 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full shadow-md flex items-center space-x-1 whitespace-nowrap">
              <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#FFDF78] flex-shrink-0" />
              <span>{discountBadge ? `${discountBadge} FESTIVE` : "Festive Special"}</span>
            </span>
          ) : hasDiscount ? (
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider bg-[#C04E6C] text-white px-2 sm:px-2.5 py-0.5 rounded-full shadow-sm">
              {discountBadge || "SALE"}
            </span>
          ) : null}

          {product.isBestseller && !isFestive && (
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider bg-[#3A1823] text-[#D4AF37] px-2 py-0.5 rounded-full shadow-sm flex items-center space-x-1">
              <Sparkles className="w-2.5 h-2.5" />
              <span>Bestseller</span>
            </span>
          )}

          {product.productType === "customised" && (
            <span className="text-[9px] sm:text-[10px] font-semibold tracking-wider bg-white/90 text-[#3A1823] px-1.5 sm:px-2 py-0.5 rounded-full backdrop-blur-sm shadow-sm border border-[#EFE3E7]">
              Personalised
            </span>
          )}
        </div>

        {/* Out of Stock Overlay */}
        {isOutOfStock && (
          <div className="absolute inset-0 bg-white/70 backdrop-blur-[2px] flex items-center justify-center z-20">
            <span className="text-xs font-bold text-[#8C6E79] uppercase tracking-wider bg-white px-3 py-1 rounded-full border border-[#EFE3E7]">
              Out of Stock
            </span>
          </div>
        )}

        {/* Quick Add overlay button */}
        {!isOutOfStock && (
          <button
            onClick={handleQuickAdd}
            className={`absolute bottom-2 right-2 sm:bottom-2.5 sm:right-2.5 rounded-full shadow-md flex items-center justify-center opacity-100 sm:opacity-0 group-hover:opacity-100 transform translate-y-0 sm:translate-y-2 group-hover:translate-y-0 transition-all duration-300 z-10 active:scale-95 ${
              isFestive
                ? "bg-gradient-to-r from-[#6A162B] to-[#8F223D] text-[#FFDF78] hover:bg-[#D4AF37] hover:text-[#2E0B16] border border-[#FFDF78]/60 w-8 h-8 sm:w-10 sm:h-10"
                : "bg-white/95 text-[#3A1823] hover:bg-[#3A1823] hover:text-white w-8 h-8 sm:w-9 sm:h-9"
            }`}
            title="Quick Add to Cart"
            aria-label="Add to Cart"
          >
            {added ? (
              <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2E7D32]" />
            ) : (
              <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>
        )}
      </Link>

      {/* Details */}
      <div
        className={`flex-1 flex flex-col justify-between ${
          isFestive
            ? "p-2.5 sm:p-4 space-y-1.5 sm:space-y-2.5 bg-white/85 rounded-xl sm:rounded-2xl mt-1.5 sm:mt-2 border border-[#E8C568]/30 shadow-xs"
            : "p-2.5 sm:p-4 space-y-1.5 sm:space-y-2"
        }`}
      >
        <div className="min-w-0">
          {((product.categories && product.categories.length > 0) || product.category) && (
            <span
              className={`text-[9px] sm:text-[10px] uppercase font-bold tracking-wider truncate block mb-0.5 ${
                isFestive ? "text-[#8C1D38]" : "text-[#8C6E79]"
              }`}
            >
              {product.categories && product.categories.length > 0
                ? product.categories.map((c) => c.name).join(" • ")
                : product.category?.name}
            </span>
          )}
          <Link
            href={`/shop/${product.slug}`}
            className={`font-serif font-semibold line-clamp-1 transition-colors block text-xs sm:text-base ${
              isFestive
                ? "text-[#2D121C] hover:text-[#8C1D38]"
                : "text-[#3A1823] hover:text-[#B84A67]"
            }`}
            title={product.name}
          >
            {product.name}
          </Link>
        </div>

        {/* Pricing & Festival Savings */}
        <div
          className={`flex items-baseline justify-between pt-1.5 sm:pt-2 border-t gap-1 min-w-0 ${
            isFestive ? "border-[#E8C568]/40" : "border-[#FAF0F3]"
          }`}
        >
          <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5 min-w-0">
            <span
              className={`font-black tracking-tight ${
                isFestive
                  ? "text-sm sm:text-lg text-[#6A162B]"
                  : "text-xs sm:text-sm font-bold text-[#3A1823]"
              }`}
            >
              ₹{currentPrice.toFixed(2)}
            </span>
            {hasDiscount && (
              <span
                className={`text-[10px] sm:text-xs line-through ${
                  isFestive ? "text-[#8C6E79]" : "text-[#AFA0A6]"
                }`}
              >
                ₹{regular.toFixed(2)}
              </span>
            )}
          </div>

          {isFestive && (
            <span className="hidden md:inline-flex items-center space-x-1 text-[9px] font-black text-[#800020] bg-[#FFF0F4] border border-[#D4AF37]/50 px-2 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap flex-shrink-0">
              <Sparkles className="w-2.5 h-2.5 text-[#D4AF37]" />
              <span>{discountBadge || "Festive"}</span>
            </span>
          )}
        </div>

        {/* Add to Cart Button */}
        <button
          type="button"
          onClick={handleQuickAdd}
          disabled={isOutOfStock}
          className={`w-full mt-2 py-2 sm:py-2.5 px-3 rounded-xl font-bold text-[11px] sm:text-xs uppercase tracking-wider transition-all flex items-center justify-center space-x-1.5 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shadow-xs ${
            isOutOfStock
              ? "bg-[#FAF8F5] text-[#AFA0A6] border border-[#E8E0D5]"
              : added
              ? "bg-[#E8EFE8] text-[#2E7D32] border border-[#C5D8C5]"
              : isFestive
              ? "bg-gradient-to-r from-[#6A162B] to-[#8F223D] hover:from-[#541222] hover:to-[#731B31] text-[#FFDF78] border border-[#FFDF78]/40 hover:shadow-md"
              : "bg-[#2C332D] hover:bg-[#3D473E] text-white hover:shadow-md"
          }`}
          aria-label={isOutOfStock ? "Out of Stock" : added ? "Added to Cart" : `Add ${product.name} to Cart`}
        >
          {added ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#2E7D32]" />
              <span>Added to Cart!</span>
            </>
          ) : isOutOfStock ? (
            <span>Out of Stock</span>
          ) : (
            <>
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Add to Cart</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
