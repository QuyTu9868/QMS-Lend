"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectButton } from "@rainbow-me/rainbowkit";

const LINKS = [["/", "Vault"], ["/demo", "Demo market"], ["/dashboard", "Dashboard"], ["/docs", "Oracle docs"]];

export function Nav() {
  const path = usePathname();
  return (
    <header className="nav">
      <strong>QMS Lend</strong>
      <nav>
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <ConnectButton chainStatus="name" showBalance={false} accountStatus="address" />
    </header>
  );
}
