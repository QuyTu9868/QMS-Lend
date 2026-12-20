"use client";
import { Market } from "@/components/Market";
import { DEMO } from "@/lib/chain";

export default function Page() {
  return <Market market={DEMO} />;
}
