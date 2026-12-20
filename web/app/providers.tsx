"use client";
import "@rainbow-me/rainbowkit/styles.css";
import { RainbowKitProvider, getDefaultConfig, lightTheme } from "@rainbow-me/rainbowkit";
import { injectedWallet, metaMaskWallet, rabbyWallet } from "@rainbow-me/rainbowkit/wallets";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { qmsTestnet } from "@/lib/chain";

const config = getDefaultConfig({
  appName: "QMS Lend",
  projectId: "qms-lend", // browser wallets only, no WalletConnect relay
  chains: [qmsTestnet],
  wallets: [{ groupName: "Browser wallets", wallets: [metaMaskWallet, rabbyWallet, injectedWallet] }],
  ssr: true,
});
const queryClient = new QueryClient();
const theme = lightTheme({ accentColor: "#1d4ed8", accentColorForeground: "#ffffff", borderRadius: "medium", fontStack: "system" });

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={theme} initialChain={qmsTestnet}>
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
