import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth";
import { dbStore } from "@/lib/db";
import { deleteBlobObject } from "@/lib/blob";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminAuth();
    const { id } = await params;

    // Look up media item to target deletion on the Blob Store
    const allMedia = await dbStore.getMediaItems();
    const item = allMedia.find((m: any) => m.id === id);
    if (item?.url) {
      await deleteBlobObject(item.url);
    }

    await dbStore.deleteMediaItem(id);
    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    if (err.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
