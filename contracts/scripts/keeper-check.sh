# Chay keeper tren ban fork: mo vault sat nguong, cho gia giam, keeper phai thanh ly va ban QMS.
set -e
cd "$(dirname "$0")/.."
RPC=http://127.0.0.1:8546
anvil --fork-url https://rpc.testnet.qms.finance --port 8546 --block-time 1 --silent &
ANVIL=$!
trap 'kill $ANVIL' EXIT
sleep 6
get() { node -p "require('./deployments/qmsTestnet.json').$1"; }
VAULT=$(get vault); ORACLE=$(get oracle); ME=$(get deployer)
KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 # khoa mau cua anvil, khong co gia tri
OTHER=$(cast wallet address $KEY)
ROUTER=0x59Ca63b6C1e0B42377edB27d93AA9c1a211f1cb1
PATHQ='[0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34,0xDd4D61DF875cc613E1372c78827a5F4C2741bf11]'
warp() { cast rpc evm_increaseTime $1 --rpc-url $RPC >/dev/null; cast rpc evm_mine --rpc-url $RPC >/dev/null; }
cast rpc anvil_setBalance $ME 0xd3c21bcecceda1000000 --rpc-url $RPC >/dev/null
cast rpc anvil_setBalance $OTHER 0xd3c21bcecceda1000000 --rpc-url $RPC >/dev/null
cast rpc anvil_impersonateAccount $ME --rpc-url $RPC >/dev/null
warp 1800
cast send $VAULT 'depositAndMint(uint256)' 100ether --value 1000ether --from $ME --unlocked --rpc-url $RPC >/dev/null
cast send $VAULT 'depositAndMint(uint256)' 100ether --value 305ether --private-key $KEY --rpc-url $RPC >/dev/null
# ban 50.000 QMS de gia giam ~15%
cast send $ROUTER 'swapExactETHForTokens(uint256,address[],address,uint256)' 0 "$PATHQ" $OTHER 9999999999 --value 50000ether --private-key $KEY --rpc-url $RPC >/dev/null
warp 1800
cast send $ORACLE 'update()' --private-key $KEY --rpc-url $RPC >/dev/null
warp 1800
# keeper ky bang khoa rieng cua anvil: chuyen qUSD va doi deployer sang vi mau
cast send $VAULT 'transfer(address,uint256)' $OTHER 100ether --from $ME --unlocked --rpc-url $RPC >/dev/null
PRIVATE_KEY=$KEY QMS_RPC_URL=$RPC ONCE=1 npx hardhat run scripts/keeper.js --network qmsTestnet | tee keeper-check.log
grep -q "liquidated" keeper-check.log && grep -q "sold on QWAP" keeper-check.log && echo "KEEPER OK"
rm keeper-check.log
