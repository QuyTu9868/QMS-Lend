"use client";
import { Market } from "@/components/Market";
import { REAL } from "@/lib/chain";

export default function Page() {
  return <Market market={REAL} />;
}
