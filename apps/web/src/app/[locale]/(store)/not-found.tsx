"use client";

import Link from "next/link";
import { useStore } from "@/lib/store-context";

export default function NotFound() {
  const { m, href } = useStore();
  return (
    <div className="wrap empty-state min-h-[50svh] content-center text-center">
      <h1 className="display t-1">{m.notFound.title}</h1>
      <p className="lede mt-4">{m.notFound.body}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href={href("/shop")} className="btn btn-primary">
          {m.common.shopNow}
        </Link>
        <Link href={href("/")} className="btn btn-quiet">
          {m.notFound.home}
        </Link>
      </div>
    </div>
  );
}
