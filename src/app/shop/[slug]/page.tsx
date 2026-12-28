import React from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { dbStore } from "@/lib/db";
import { ProductDetailView } from "@/components/product/ProductDetailView";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await dbStore.getProductBySlug(slug);

  if (!product) {
    return { title: "Product Not Found | Devangi Resin Studio" };
  }

  const price = Number(product.salePrice || product.regularPrice);
  const primaryImage = product.images?.[0]?.imageUrl || "";

  return {
    title: `${product.name} | Devangi Resin Studio`,
    description: product.shortDescription || product.description.slice(0, 160),
    openGraph: {
      title: product.name,
      description: product.shortDescription || product.description.slice(0, 160),
      images: primaryImage ? [{ url: primaryImage }] : [],
    },
  };
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await dbStore.getProductBySlug(slug);

  if (!product || product.status === "archived") {
    notFound();
  }

  // Fetch related products sharing any category with the active product
  const targetCategoryIds: string[] = Array.isArray(product.categoryIds) && product.categoryIds.length > 0
    ? product.categoryIds
    : product.categoryId
      ? [product.categoryId]
      : product.category?.id
        ? [product.category.id]
        : [];
  const targetCategorySlugs: string[] = Array.isArray(product.categories) && product.categories.length > 0
    ? product.categories.map((c: any) => c.slug).filter(Boolean)
    : product.category?.slug
      ? [product.category.slug]
      : [];

  let relatedProducts: any[] = [];
  if (targetCategoryIds.length > 0 || targetCategorySlugs.length > 0) {
    const relatedRes = await dbStore.getProducts({
      status: "published",
      limit: 100,
    });

    relatedProducts = (relatedRes.products || [])
      .filter((p: any) => {
        if (p.id === product.id) return false;
        const pCatIds: string[] = Array.isArray(p.categoryIds) && p.categoryIds.length > 0
          ? p.categoryIds
          : p.categoryId
            ? [p.categoryId]
            : p.category?.id
              ? [p.category.id]
              : [];
        if (targetCategoryIds.some((cid) => pCatIds.includes(cid))) {
          return true;
        }
        const pCatSlugs: string[] = Array.isArray(p.categories) && p.categories.length > 0
          ? p.categories.map((c: any) => c.slug).filter(Boolean)
          : p.category?.slug
            ? [p.category.slug]
            : [];
        return targetCategorySlugs.some((slug) => pCatSlugs.includes(slug));
      })
      .slice(0, 4);
  }
  const settings = await dbStore.getSiteSettings();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <ProductDetailView product={product} relatedProducts={relatedProducts} settings={settings} />
    </div>
  );
}
